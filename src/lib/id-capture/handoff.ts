/**
 * QR handoff-token lifecycle (Phase 16 — D-01, D-02, D-03, D-07).
 *
 * Implements the single-use, 15-minute, cryptographically random credential
 * that lets a phone claim a desktop capture session (QR-01/QR-02/QR-03).
 * This is a SEPARATE credential from the Phase 15 HMAC session token
 * (`token.ts` / `session.ts`) — unsigned random bytes stored in three new
 * `id_capture_sessions` columns (`handoff_token`, `handoff_expires_at`,
 * `handoff_consumed_at`), never a reuse of `sessionToken` (D-01).
 *
 * EXPIRY PROVENANCE (mirrors session.ts:8-11's rule — signing with a freshly
 * computed expiry instead of the row's own persisted value is a bug):
 * `issueHandoff` returns the `expiresAt` value the database's own
 * `RETURNING` clause resolved with, never one computed inline from
 * `Date.now()`. This module never signs anything, but the same provenance
 * rule binds on any value read back from a write.
 *
 * REDEMPTION IS NEVER A SAFE HTTP METHOD (see 16-04-PLAN.md
 * <redeem_semantics>). `redeemHandoff` consumes a single-use credential and
 * must only ever be invoked from a non-safe method (POST) triggered by an
 * explicit user action. If a caller ever wires `redeemHandoff` behind a bare
 * GET, a carrier/handset link-unfurl preview, a third-party "safe QR"
 * scanner app, or a browser prefetch will burn the token before the
 * recipient taps anything — the credential dies silently before the user
 * ever sees it. A `GET` route must call `peekHandoffState` only, which
 * consumes nothing. Do not "optimize" this back onto GET.
 *
 * SECURITY GUARDRAIL: this module emits zero log output, matching
 * session.ts/otp.ts/token.ts's discipline. Never add a logging call here
 * that surfaces the handoff token or the assembled capture URL — either one
 * is a complete bearer credential.
 */
import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";

import type {
  ConfirmedPatientFields,
  HandoffIssueResult,
  HandoffRedeemResult,
  HandoffState,
} from "./types";

// D-07: 15 minutes — the midpoint of QR-01's "~10-20 min" window. Matches
// session.ts's SESSION_TTL_MS convention (_MS suffix, arithmetic unfolded).
const HANDOFF_TTL_MS = 15 * 60 * 1000;

// 256-bit token, base64url-encoded (43 chars, no padding, URL-safe charset).
// A charset+length pre-check keeps garbage off the database cheaply (see
// 16-04-PLAN.md's threat register, T-16-BRUTE) — deliberately not just a
// length check.
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

const HANDOFF_STATE_MESSAGES: Record<Exclude<HandoffState, "READY">, string> = {
  EXPIRED: "This code has expired.",
  TOKEN_CONSUMED: "This code has already been used.",
  ALREADY_CANCELLED: "This session was cancelled.",
  INVALID: "This link isn't valid.",
};

/**
 * Mints (or regenerates) the handoff token for a session. Server-derived
 * eligibility only — never inferred from client-claimed UI state (D-03 /
 * Phase 15 D-05). Refuses regeneration once a token has been consumed
 * unless `opts.force` is passed (D-03); overwriting `handoffToken` on
 * success is itself the invalidation of any prior token, so there is no
 * separate cleanup step.
 */
export async function issueHandoff(
  sessionId: number,
  opts?: { force?: boolean },
): Promise<HandoffIssueResult> {
  const [{ db }, schema] = await Promise.all([
    import("@/db"),
    import("@/db/schema"),
  ]);

  const [row] = await db
    .select()
    .from(schema.idCaptureSessions)
    .where(eq(schema.idCaptureSessions.id, sessionId))
    .limit(1);

  // D-03 / Phase 15 D-05: eligibility is server-derived, never inferred
  // from client-claimed UI state.
  if (!row || !row.otpVerifiedAt || row.status !== "awaiting_upload") {
    return {
      ok: false,
      code: "NOT_ELIGIBLE",
      message: "This session isn't ready for a handoff code.",
    };
  }

  // D-03: refuse to mint a second token while a device may be mid-upload,
  // unless the caller explicitly overrides. Never wire `force` to a bare
  // UI affordance — see 16-UI-SPEC.md's ALREADY_CONSUMED (N-11) note.
  if (row.handoffConsumedAt != null && !opts?.force) {
    return {
      ok: false,
      code: "ALREADY_CONSUMED",
      message: "Your phone already scanned this code.",
    };
  }

  const newToken = randomBytes(32).toString("base64url"); // 256 bits, 43 URL-safe chars, no encoding step needed

  const [updated] = await db
    .update(schema.idCaptureSessions)
    .set({
      handoffToken: newToken,
      handoffExpiresAt: new Date(Date.now() + HANDOFF_TTL_MS),
      handoffConsumedAt: null,
      updatedAt: new Date(),
    })
    .where(eq(schema.idCaptureSessions.id, sessionId))
    .returning({ expiresAt: schema.idCaptureSessions.handoffExpiresAt });

  // Return the RETURNING value, never the local expiry variable — the
  // expiry-provenance invariant this file's header describes. The column is
  // nullable in the schema, but this statement just set it, so the
  // non-null assertion holds for the row this UPDATE actually touched.
  return { ok: true, token: newToken, expiresAt: updated.expiresAt! };
}

/**
 * Consumes a handoff token. Exactly one statement: an atomic conditional
 * UPDATE guarded on `handoff_consumed_at IS NULL` and
 * `handoff_expires_at > now()` (D-02). Never SELECT-then-UPDATE — two
 * concurrent scans would both pass a check-then-write, which is the TOCTOU
 * hole D-02 exists to close. `now()` is evaluated by Postgres, not the Node
 * process clock, because Neon gives no clock-sync guarantee between the two
 * (see the two `now()` comparisons in this file).
 *
 * MUST be called only from a non-safe HTTP method — see this file's header.
 */
export async function redeemHandoff(
  token: string,
): Promise<HandoffRedeemResult> {
  if (!token || !TOKEN_PATTERN.test(token)) {
    return {
      ok: false,
      code: "INVALID",
      message: HANDOFF_STATE_MESSAGES.INVALID,
    };
  }

  const [{ db }, schema] = await Promise.all([
    import("@/db"),
    import("@/db/schema"),
  ]);

  const [redeemed] = await db
    .update(schema.idCaptureSessions)
    .set({ handoffConsumedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(schema.idCaptureSessions.handoffToken, token),
        isNull(schema.idCaptureSessions.handoffConsumedAt),
        gt(schema.idCaptureSessions.handoffExpiresAt, sql`now()`),
        eq(schema.idCaptureSessions.status, "awaiting_upload"),
      ),
    )
    .returning({
      id: schema.idCaptureSessions.id,
      expiresAt: schema.idCaptureSessions.expiresAt,
    });

  if (!redeemed) {
    // Zero rows: already-consumed, expired, cancelled, rotated away, or
    // never real. peekHandoffState is copy-only (D-02) — call it for the
    // state code, never as a second write path.
    const state = await peekHandoffState(token);
    if (state === "READY") {
      // Structurally shouldn't happen: the atomic UPDATE's WHERE clause
      // above requires exactly the conditions that make peekHandoffState
      // return READY for the same token. If it ever does, report INVALID
      // rather than implying a success this call did not achieve.
      return {
        ok: false,
        code: "INVALID",
        message: HANDOFF_STATE_MESSAGES.INVALID,
      };
    }
    return { ok: false, code: state, message: HANDOFF_STATE_MESSAGES[state] };
  }

  return {
    ok: true,
    sessionId: redeemed.id,
    sessionExpiresAt: redeemed.expiresAt,
  };
}

/**
 * Copy-only read for the mobile terminal-state compositions (16-UI-SPEC.md).
 * Never consumes a token — safe to call from a GET. The SELECT projects
 * only `status` and two derived booleans, never `id`, `phone`,
 * `sessionToken`, or `handoffToken` — session details are structurally
 * unreachable through this path even if a future edit widens the return
 * type. Same database clock as redeemHandoff (`now()`, not `Date.now()`).
 */
export async function peekHandoffState(token: string): Promise<HandoffState> {
  if (!token || !TOKEN_PATTERN.test(token)) {
    return "INVALID";
  }

  const [{ db }, schema] = await Promise.all([
    import("@/db"),
    import("@/db/schema"),
  ]);

  const [row] = await db
    .select({
      status: schema.idCaptureSessions.status,
      consumed: sql<boolean>`${schema.idCaptureSessions.handoffConsumedAt} IS NOT NULL`,
      live: sql<boolean>`${schema.idCaptureSessions.handoffExpiresAt} IS NOT NULL AND ${schema.idCaptureSessions.handoffExpiresAt} > now()`,
    })
    .from(schema.idCaptureSessions)
    .where(eq(schema.idCaptureSessions.handoffToken, token))
    .limit(1);

  if (!row) return "INVALID";
  // TOKEN_CONSUMED outranks EXPIRED: a consumed-then-expired token is
  // almost always the user's own second scan, and that copy is the more
  // useful one.
  if (row.status === "abandoned_for_manual") return "ALREADY_CANCELLED";
  if (row.consumed) return "TOKEN_CONSUMED";
  if (!row.live) return "EXPIRED";
  if (row.status === "awaiting_upload") return "READY";
  return "INVALID";
}

/**
 * Server-side cancellation for skip-to-manual (QR-02). Deliberately does
 * NOT null `handoffToken` — a correction to 16-RESEARCH.md's Pattern 5,
 * which predates the UI spec. Nulling the token would make an outstanding
 * QR resolve to INVALID instead of ALREADY_CANCELLED, deleting one of the
 * five user-approved mobile compositions (16-UI-SPEC.md:238). Revocation is
 * fully preserved and belt-and-braces: redeemHandoff's WHERE requires
 * `handoff_expires_at > now()` (NULL fails the comparison) AND
 * `status = "awaiting_upload"` (now "abandoned_for_manual"), so the
 * retained token is inert against two independent guards while staying
 * resolvable for terminal-state copy. Do not "clean up" this leftover
 * token later — doing so silently breaks a terminal state.
 */
export async function cancelSessionForManual(
  sessionId: number,
): Promise<{ ok: true }> {
  const [{ db }, schema] = await Promise.all([
    import("@/db"),
    import("@/db/schema"),
  ]);

  // 19-03 (SYNC-03, D-10): the cancel is now a guarded conditional UPDATE.
  // Only awaiting_upload/processing/review sessions flip to
  // abandoned_for_manual — confirmed/expired sessions are terminal and are
  // never touched (0 rows affected = no-op, Pitfall 1). The status guard
  // sits in the WHERE, never in a select-then-write (D-02 discipline).
  await db
    .update(schema.idCaptureSessions)
    .set({
      status: "abandoned_for_manual",
      handoffExpiresAt: null,
      handoffConsumedAt: null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.idCaptureSessions.id, sessionId),
        inArray(schema.idCaptureSessions.status, [
          "awaiting_upload",
          "processing",
          "review",
        ]),
      ),
    );

  return { ok: true };
}

/**
 * Guarded extraction-complete flip (19-03, SYNC-01 / P-02, D-09). Advances a
 * session to review ONLY from awaiting_upload or processing — the two states
 * that can precede review. A session that has moved on (abandoned, expired,
 * confirmed, or already review) is untouched: 0 rows affected is a no-op, so
 * an extraction that completes after the user abandoned/expired/confirmed can
 * never flip the session (Pitfall 2). NEVER make this unconditional.
 */
/**
 * REVW-04 — persist the human-approved patient record and close the session.
 *
 * Guarded conditional UPDATE, copying markExtractionComplete below: the status
 * guard lives in the WHERE, never in a preceding SELECT. Zero rows affected is a
 * silent, idempotent no-op, which is what makes a double-submit harmless and a
 * late confirm on an abandoned or expired session impossible — the client cannot
 * resurrect a session the server has already moved on from.
 *
 * `WHERE status = 'review'` specifically: the review panel only renders when the
 * session reached review, so that is guaranteed at every legitimate call site.
 * Never relax it to unconditional.
 *
 * Writing "confirmed" also closes the session everywhere else for free — every
 * existing gate (re-extraction, upload-token issue, document acks, the cancel
 * and extraction-complete transitions, the client's terminal-status set) already
 * treats it as terminal. This is the first code to ever write it.
 *
 * Returns `{ already: true }` when nothing was updated, so the caller can tell a
 * duplicate submit from a fresh one without a second query.
 */
export async function confirmSession(
  sessionId: number,
  fields: ConfirmedPatientFields,
): Promise<{ already: boolean }> {
  const [{ db }, schema] = await Promise.all([
    import("@/db"),
    import("@/db/schema"),
  ]);

  const now = new Date();
  const rows = await db
    .update(schema.idCaptureSessions)
    .set({
      status: "confirmed",
      confirmedFields: fields,
      confirmedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(schema.idCaptureSessions.id, sessionId),
        eq(schema.idCaptureSessions.status, "review"),
      ),
    )
    .returning({ id: schema.idCaptureSessions.id });

  return { already: rows.length === 0 };
}

export async function markExtractionComplete(sessionId: number): Promise<void> {
  const [{ db }, schema] = await Promise.all([
    import("@/db"),
    import("@/db/schema"),
  ]);

  await db
    .update(schema.idCaptureSessions)
    .set({ status: "review", updatedAt: new Date() })
    .where(
      and(
        eq(schema.idCaptureSessions.id, sessionId),
        inArray(schema.idCaptureSessions.status, [
          "awaiting_upload",
          "processing",
        ]),
      ),
    );
}
