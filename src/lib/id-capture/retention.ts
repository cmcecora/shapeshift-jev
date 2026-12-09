/**
 * SEC-02 (Phase 20) — scheduled retention sweep.
 *
 * SECURITY GUARDRAIL: this module emits zero log output. Never add a logger.
 *
 * THIS IS THE MOST DANGEROUS CODE IN THE MILESTONE. It permanently deletes
 * photographs of government IDs and insurance cards, and it runs against a
 * database and blob store this project currently shares across dev, preview and
 * production — per-PR database isolation exists in CI but every line that would
 * USE it is commented out. A developer running this locally with .env.local
 * loaded would delete PRODUCTION images. Everything below is shaped by that.
 *
 * FIVE INDEPENDENT GUARDS, none of which is sufficient alone:
 *
 *   G1  Refuses to mutate unless VERCEL_ENV === "production", overridable only
 *       by an explicit ID_CAPTURE_SWEEP_ALLOW_NONPROD=1. Fails closed.
 *   G2  Dry-run is the DEFAULT. Mutating requires an explicit opt-in, so
 *       "let me just see what it would do" is always safe.
 *   G3  The route accepts exactly one credential (Bearer CRON_SECRET) and has no
 *       admin-key fallback. A job that deletes PII gets one key.
 *   G4  An absolute age floor: nothing created within the last hour is touched,
 *       whatever its status. A tripwire against clock skew or a bad backfill.
 *   G5  A hard batch cap. Even a catastrophic predicate bug destroys at most one
 *       batch per run rather than the table.
 *
 * DELETION ORDER IS BLOB FIRST, DB SECOND. This is not a preference and must not
 * be "tidied" into a transaction. The document row holds the ONLY pointer to the
 * blob: delete the row first and then fail the blob delete, and a sensitive image
 * is orphaned in the store with nothing left that knows its name. Blob first, and
 * a failed DB write simply leaves the row for the next tick — `del()` is a no-op
 * for an already-missing blob, so the retry is harmless.
 *
 * IDEMPOTENCY WITHOUT A SCHEMA CHANGE. The work queue is "terminal sessions that
 * still have document rows". Purging deletes those rows, so a session leaves the
 * queue by construction — no `purged_at` column, and therefore no migration
 * against a shared production database. A session that never uploaded has no
 * rows and is never selected, which is exactly the ambiguity a boolean column
 * would have had to resolve.
 */
import { and, eq, inArray, lt, notInArray } from "drizzle-orm";

import { getBlobUploadToken } from "./upload";

/** G5 — hard cap per invocation. */
const BATCH_LIMIT = 100;

/** G4 — nothing this young is touched, whatever its status. */
const MIN_AGE_MS = 60 * 60 * 1000;

/**
 * Grace between a session going terminal and its images being deleted.
 *
 * Deliberately not zero: extraction re-reads the blobs by pathname and a retry
 * endpoint exists, so deleting the instant extraction finishes would silently
 * convert a retryable failure into a dead end. Deliberately not longer: these
 * are government ID and insurance card images, the most sensitive payload in the
 * product, and once the extracted fields are persisted they have no remaining
 * consumer — the phone's mirror shows the DATA, never the bytes.
 */
const TERMINAL_GRACE_MS = 60 * 60 * 1000;

/** Statuses that mean the session is finished, one way or another. */
const TERMINAL_STATUSES = ["confirmed", "abandoned_for_manual", "expired"];

export type RetentionSweepResult = {
  dryRun: boolean;
  /** Sessions whose TTL elapsed and were marked expired (Clock A). */
  expired: number;
  /** Sessions whose images were purged (Clock B). */
  sessionsPurged: number;
  blobsDeleted: number;
  /**
   * Rows whose `blobPathname` was null and were deleted by URL instead. Counted
   * rather than skipped so the leak is observable if it ever grows.
   */
  blobsByUrlFallback: number;
  errors: string[];
};

export async function runIdCaptureRetentionSweep(
  opts: { dryRun?: boolean } = {},
): Promise<RetentionSweepResult> {
  // G2 — dry-run unless explicitly told otherwise.
  const dryRun = opts.dryRun !== false;

  const result: RetentionSweepResult = {
    dryRun,
    expired: 0,
    sessionsPurged: 0,
    blobsDeleted: 0,
    blobsByUrlFallback: 0,
    errors: [],
  };

  // G1 — refuse to MUTATE outside production. A dry run is allowed anywhere,
  // because counting is safe and being able to inspect is the point of G2.
  if (!dryRun && !isSweepMutationAllowed()) {
    result.errors.push(
      "refused: mutation requires VERCEL_ENV=production or ID_CAPTURE_SWEEP_ALLOW_NONPROD=1",
    );
    return { ...result, dryRun: true };
  }

  const [{ db }, schema] = await Promise.all([
    import("@/db"),
    import("@/db/schema"),
  ]);

  const now = Date.now();
  const ageFloor = new Date(now - MIN_AGE_MS);

  // ---- Clock A: persist expiry -------------------------------------------
  // The 24h TTL has always been computed inline at read time and never written
  // down. This is the first and only producer of status "expired" — a value
  // already consumed as terminal by the sync narrative and the polling hook, but
  // never once seen from a real row.
  try {
    const stale = await db
      .select({ id: schema.idCaptureSessions.id })
      .from(schema.idCaptureSessions)
      .where(
        and(
          lt(schema.idCaptureSessions.expiresAt, new Date(now)),
          lt(schema.idCaptureSessions.createdAt, ageFloor),
          notInArray(schema.idCaptureSessions.status, TERMINAL_STATUSES),
        ),
      )
      .limit(BATCH_LIMIT);

    result.expired = stale.length;

    if (!dryRun && stale.length > 0) {
      await db
        .update(schema.idCaptureSessions)
        .set({ status: "expired", updatedAt: new Date() })
        .where(
          and(
            inArray(
              schema.idCaptureSessions.id,
              stale.map((row) => row.id),
            ),
            // Re-assert the guard in the WHERE: a session that reached a
            // terminal state between the select and this update is left alone.
            notInArray(schema.idCaptureSessions.status, TERMINAL_STATUSES),
          ),
        );
    }
  } catch (error) {
    result.errors.push(`clock-a: ${errorLabel(error)}`);
  }

  // ---- Clock B: purge images ---------------------------------------------
  try {
    const graceCutoff = new Date(now - TERMINAL_GRACE_MS);

    // Terminal, past the grace window, past the absolute age floor, and still
    // holding document rows. That last clause IS the idempotency latch.
    const purgeable = await db
      .selectDistinct({ sessionId: schema.idCaptureDocuments.sessionId })
      .from(schema.idCaptureDocuments)
      .innerJoin(
        schema.idCaptureSessions,
        eq(schema.idCaptureDocuments.sessionId, schema.idCaptureSessions.id),
      )
      .where(
        and(
          inArray(schema.idCaptureSessions.status, TERMINAL_STATUSES),
          lt(schema.idCaptureSessions.updatedAt, graceCutoff),
          lt(schema.idCaptureSessions.createdAt, ageFloor),
        ),
      )
      .limit(BATCH_LIMIT);

    for (const { sessionId } of purgeable) {
      // Per session, so one poisoned blob cannot abort the batch.
      try {
        const docs = await db
          .select({
            blobUrl: schema.idCaptureDocuments.blobUrl,
            blobPathname: schema.idCaptureDocuments.blobPathname,
          })
          .from(schema.idCaptureDocuments)
          .where(eq(schema.idCaptureDocuments.sessionId, sessionId));

        if (docs.length === 0) continue;

        const targets = docs.map((doc) => {
          if (doc.blobPathname) return doc.blobPathname;
          result.blobsByUrlFallback += 1;
          return doc.blobUrl;
        });

        if (!dryRun) {
          // BLOB FIRST. See the module header — reversing this orphans PII.
          const { del } = await import("@vercel/blob");
          await del(targets, { token: getBlobUploadToken() });
          await db
            .delete(schema.idCaptureDocuments)
            .where(eq(schema.idCaptureDocuments.sessionId, sessionId));
        }

        result.blobsDeleted += targets.length;
        result.sessionsPurged += 1;
      } catch (error) {
        result.errors.push(`purge:${sessionId}: ${errorLabel(error)}`);
      }
    }
  } catch (error) {
    result.errors.push(`clock-b: ${errorLabel(error)}`);
  }

  return result;
}

/** G1, exported so the route and its tests share one definition. */
export function isSweepMutationAllowed(): boolean {
  if (process.env.ID_CAPTURE_SWEEP_ALLOW_NONPROD === "1") return true;
  return process.env.VERCEL_ENV === "production";
}

/**
 * Error text for the result envelope. Deliberately narrow: a message may quote a
 * blob pathname, which embeds a session id, so only the error's class name is
 * kept. The whole point of this module is to remove identifying data, not to
 * write it into a cron log.
 */
function errorLabel(error: unknown): string {
  return error instanceof Error ? error.name : "UnknownError";
}

/** Exported for the route's response shaping and for tests. */
export const SWEEP_BATCH_LIMIT = BATCH_LIMIT;
export const SWEEP_MIN_AGE_MS = MIN_AGE_MS;
export const SWEEP_TERMINAL_GRACE_MS = TERMINAL_GRACE_MS;
export const SWEEP_TERMINAL_STATUSES = TERMINAL_STATUSES;
