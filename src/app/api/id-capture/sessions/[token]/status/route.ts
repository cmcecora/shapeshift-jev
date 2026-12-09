import { NextResponse } from "next/server";

import {
  STATUS_POLLS_PER_MINUTE,
  checkInProcessLimit,
} from "@/lib/id-capture/rate-limit";
import { verifyCaptureToken } from "@/lib/id-capture/token";
import { getSessionUploadStatus } from "@/lib/id-capture/upload";

export const runtime = "nodejs";

type StatusRouteContext = {
  params: Promise<{ token: string }>;
};

export async function GET(request: Request, context: StatusRouteContext) {
  const { token } = await context.params;

  let payload;
  try {
    payload = verifyCaptureToken(token);
  } catch {
    // verifyCaptureToken throws only when ID_CAPTURE_SESSION_SECRET is
    // missing/short (fail-closed config gate in token.ts's getSecret) --
    // matches the otp/verify route's identical catch. Distinct from the
    // 401 below: this is a server misconfiguration, not an invalid/expired
    // token.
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

  // SEC-01. Placed after the token check (so the key is a verified sessionId,
  // not client input) and BEFORE getSessionUploadStatus — which is the whole
  // point: that call runs three indexed queries, so the limiter has to be
  // cheaper than the work it prevents.
  //
  // In-process on purpose. This endpoint is already gated by an HMAC token, so
  // the threat is a runaway client burning database compute rather than mass
  // abuse, and a DB write per poll would add ~24 writes/min/session on top of
  // those reads — turning the documented side-effect-free Safe-GET below into a
  // write path. Honest framing: a best-effort damper, not a distributed
  // guarantee.
  const limit = checkInProcessLimit(
    `status:${payload.sessionId}`,
    STATUS_POLLS_PER_MINUTE,
    60,
  );
  if (!limit.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "RATE_LIMITED",
          message: "Too many requests. Try again shortly.",
        },
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(limit.retryAfter),
          "Cache-Control": "no-store",
        },
      },
    );
  }

  // Safe-GET (16-CONTEXT D-01 / capture page L65-68): no body parse, no
  // token consumption, no side effects -- both devices poll this endpoint
  // (D-13/D-14) and every read must be free.
  const result = await getSessionUploadStatus(payload.sessionId);

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: { code: result.code, message: result.message } },
      { status: 500 },
    );
  }

  // P-09: poll data (and the PHI-derived extraction block) must never be
  // cached. Defensive — route handlers that use `request` are uncached by
  // default, but the header makes the contract explicit.
  return NextResponse.json(
    { ok: true, data: result.data },
    { headers: { "Cache-Control": "no-store" } },
  );
}
