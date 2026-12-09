/**
 * SEC-01 (Phase 20) — rate limiting for the capture endpoints.
 *
 * SECURITY GUARDRAIL: this module emits zero log output. Never add a logger.
 * Its keys are phone numbers and session identifiers.
 *
 * DELIBERATE INVERSION — THIS LIMITER FAILS **OPEN**.
 *
 * Every other guard in this subsystem fails closed: a missing secret returns 500
 * rather than proceeding. This one does the opposite, and the asymmetry is the
 * point. If the counting query throws, the request is ALLOWED. A limiter outage
 * that 500s every session-create would be a worse incident than the abuse it
 * exists to prevent — it would take the product down to stop a hypothetical.
 * Availability wins here because the thing being protected is a rate, not a
 * secret.
 *
 * TWO MECHANISMS, CHOSEN PER THREAT — not for uniformity.
 *
 *   Session create is UNAUTHENTICATED and spends real money: each call inserts a
 *   row and sends a billable Twilio SMS. That is the classic SMS-pumping /
 *   toll-fraud target, so it gets a DURABLE count that survives process
 *   recycling — and gets it for free, because the sessions table already indexes
 *   `phone` and `created_at`, and the row is inserted with the phone BEFORE the
 *   SMS is sent. No new table, no migration.
 *
 *   Upload-token and status are already gated by an HMAC capture token. An
 *   attacker cannot reach them without a valid token for a session they already
 *   own, so the realistic threat is not mass abuse but a buggy or runaway client
 *   burning database compute. That is adequately met by an in-process counter,
 *   and a runaway client's requests concentrate on a small number of warm
 *   instances anyway — which is exactly the failure mode it needs to catch.
 *
 *   Be honest about what the in-process tier is: a best-effort damper, NOT a
 *   distributed guarantee. It is acceptable for these two endpoints ONLY because
 *   the HMAC token is the real security boundary. It would not be acceptable for
 *   session create, which is why that one uses the database.
 *
 * WHAT IS NOT HERE. A per-IP tier for session create would catch an attacker
 * cycling phone numbers, which the per-phone limit alone does not. It needs a
 * durable counter table, and therefore a migration — against a database this
 * project currently shares across dev, preview and production. That is recorded
 * as a follow-up rather than smuggled in beside a feature change. The per-phone
 * control removes the direct spend risk, which is the larger share of it.
 */
import { and, eq, gte, sql } from "drizzle-orm";

export type RateLimitResult = { ok: true } | { ok: false; retryAfter: number };

const ALLOW: RateLimitResult = { ok: true };

/** Session-create budget per phone number. A real user needs one, maybe two. */
export const PHONE_SESSIONS_PER_HOUR = 5;

/**
 * Status-poll budget per session, per minute.
 *
 * Derived, not picked. Mobile polls on a fixed 2.5s interval (24/min) and the
 * desktop ladder settles at 2.4-4/min, so a correct pair of clients sits near
 * 36/min, with a worst-case window around 45 once jitter, visibility re-ticks
 * and fixed-window boundary effects are allowed for. 120 is ~2.7x that.
 *
 * Do NOT lower this below ~60 without re-deriving it: at that point normal
 * upload bursts, which reset the desktop ladder to its fastest rung while mobile
 * is polling flat out, start producing false 429s.
 */
export const STATUS_POLLS_PER_MINUTE = 120;

/** Upload-token budget per session, per minute. The happy path needs exactly 3. */
export const UPLOAD_TOKENS_PER_MINUTE = 20;

/**
 * Doctors-order verify budget per session, per minute (Phase 21, ORD-02).
 * The happy path needs exactly 1 call — a single document, single verify
 * attempt. This budget allows headroom for a client retry after a transient
 * network failure without meaningfully changing the caller's actual paid-call
 * volume, mirroring UPLOAD_TOKENS_PER_MINUTE's "happy path needs exactly
 * 3... 20/min leaves ample room" reasoning style.
 */
export const ORDER_VERIFY_PER_MINUTE = 10;

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

/**
 * Fixed-window, in-process counter. Per-instance by construction — see the
 * module header for why that is the right trade for token-gated endpoints.
 */
export function checkInProcessLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): RateLimitResult {
  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    // Opportunistic sweep so an idle process cannot accumulate buckets forever.
    if (buckets.size > 10_000) {
      for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
    }
    return ALLOW;
  }

  if (existing.count >= limit) {
    return {
      ok: false,
      retryAfter: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return ALLOW;
}

/** Test seam — the counter is module state, so suites must be able to reset it. */
export function __resetInProcessLimits() {
  buckets.clear();
}

/**
 * Durable per-phone budget for session create, counted over rows that already
 * exist. Must be called with the NORMALIZED E.164 value, never the raw input:
 * the row stores E.164, so keying on what the client typed would let an attacker
 * evade the limit purely by varying dashes, parentheses or a leading +1.
 *
 * Fails OPEN — see the module header.
 */
export async function checkPhoneSessionLimit(
  e164Phone: string,
  limit: number = PHONE_SESSIONS_PER_HOUR,
): Promise<RateLimitResult> {
  try {
    const [{ db }, schema] = await Promise.all([
      import("@/db"),
      import("@/db/schema"),
    ]);

    const since = new Date(Date.now() - 60 * 60 * 1000);
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.idCaptureSessions)
      .where(
        and(
          eq(schema.idCaptureSessions.phone, e164Phone),
          gte(schema.idCaptureSessions.createdAt, since),
        ),
      );

    const used = Number(rows[0]?.count ?? 0);
    if (used < limit) return ALLOW;

    return { ok: false, retryAfter: 60 * 60 };
  } catch {
    return ALLOW;
  }
}
