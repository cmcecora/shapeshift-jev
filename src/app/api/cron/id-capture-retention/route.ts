import { NextResponse } from "next/server";

import { runIdCaptureRetentionSweep } from "@/lib/id-capture/retention";

export const runtime = "nodejs";

/**
 * SEC-02 — the scheduled retention sweep endpoint.
 *
 * SECURITY GUARDRAIL: this route emits zero log output. Never add a logger.
 *
 * PLACEMENT IS LOAD-BEARING. This lives under /api/cron/ and must never move
 * under /api/admin/. The admin proxy matches /api/admin/:path* and has no bearer
 * branch, so it has silently 401'd another scheduled job since May — and silence
 * is the worst possible failure here: retention would look configured while
 * never once running, and nobody would notice until an audit asked.
 *
 * G3 — exactly ONE credential. The sibling thin-content cron accepts an
 * x-admin-key fallback; that is deliberately NOT copied. A job that permanently
 * deletes photographs of government IDs gets one key and no alternatives.
 *
 * G2 — dry-run is the default. `?apply=1` is required to mutate, so an operator
 * checking what the sweep would do cannot accidentally perform it. vercel.json
 * schedules the applying URL.
 */
function isAuthorized(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");

  return Boolean(cronSecret && auth === `Bearer ${cronSecret}`);
}

export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json(
      { ok: false, error: { code: "UNAUTHORIZED", message: "Unauthorized" } },
      { status: 401 },
    );
  }

  const apply = new URL(request.url).searchParams.get("apply") === "1";

  try {
    const result = await runIdCaptureRetentionSweep({ dryRun: !apply });
    // Counts only — never a session id, a phone number, a blob pathname or any
    // extracted value. This response goes into a cron log.
    return NextResponse.json(
      { ok: true, ...result },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "CRON_FAILED",
          // Class name only: a message could quote a blob pathname, which
          // embeds a session id.
          message: error instanceof Error ? error.name : "UnknownError",
        },
      },
      { status: 500 },
    );
  }
}
