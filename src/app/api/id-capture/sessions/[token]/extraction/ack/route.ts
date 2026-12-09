import { NextResponse } from "next/server";

import { acknowledgeExtraction } from "@/lib/id-capture/extraction";
import { verifyCaptureToken } from "@/lib/id-capture/token";

export const runtime = "nodejs";

// Mirrors the extract route's budget: the ack itself is a single UPDATE, but
// it shares the function budget with the detached kickoff it unblocks.
export const maxDuration = 60;

type AckRouteContext = {
  params: Promise<{ token: string }>;
};

/**
 * Extraction consumption-ack (19-03, D-07 / P-03, T-19-03-02). The wizard
 * marks the extraction result consumed — exactly once, idempotently. NO body
 * parsing and NO jobId from the client (P-03): the ack targets the session's
 * own latest complete job, and the service WHERE pins sessionId from the
 * verified token, so a token for session A can never ack session B's job.
 */
export async function POST(request: Request, context: AckRouteContext) {
  const { token } = await context.params;

  let payload;
  try {
    payload = verifyCaptureToken(token);
  } catch {
    // Misconfigured secret (fail-closed config gate) — server error, not an
    // invalid token. Same catch as the shipped ack route.
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL",
          message: "Something went wrong. Try again.",
        },
      },
      { status: 500 },
    );
  }

  if (!payload) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Session expired or invalid. Please start over.",
        },
      },
      { status: 401 },
    );
  }

  let result;
  try {
    result = await acknowledgeExtraction(payload.sessionId);
  } catch {
    // Service throw (DB outage): map to the {ok:false} INTERNAL envelope
    // instead of a framework 500 (WR-04 convention).
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL",
          message: "Something went wrong. Try again.",
        },
      },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true, data: { already: result.already } });
}
