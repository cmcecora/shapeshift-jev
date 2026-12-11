import { NextResponse } from "next/server";

import {
  UPLOAD_TOKENS_PER_MINUTE,
  checkInProcessLimit,
} from "@/lib/id-capture/rate-limit";
import { verifyCaptureToken } from "@/lib/id-capture/token";
import { issueUploadToken } from "@/lib/id-capture/upload";
import { ALL_UPLOAD_SLOTS } from "@/lib/id-capture/upload-constants";
import type { DocumentSlot } from "@/lib/id-capture/types";

export const runtime = "nodejs";

type UploadTokenRouteContext = {
  params: Promise<{ token: string }>;
};

export async function POST(request: Request, context: UploadTokenRouteContext) {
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

  // SEC-01, inserted as a phase between verify and parse so the four-phase
  // order below still reads verify -> limit -> parse -> act. Keyed on the
  // verified sessionId. The happy path needs exactly three of these (one per
  // document slot) and the client already dedupes re-picks of the same file, so
  // 20/min leaves ample room for genuine retries while capping a runaway.
  const limit = checkInProcessLimit(
    `upload-token:${payload.sessionId}`,
    UPLOAD_TOKENS_PER_MINUTE,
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
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  // Body parsed only AFTER token verification (T-17-09 four-phase order).
  const body = await request.json().catch(() => null);

  // Allowlist check (T-17-03, widened Phase 21 ORD-01): dl_back and any
  // other non-slot value is refused here before the service is touched.
  // ALL_UPLOAD_SLOTS is the 3 required slots plus the optional
  // doctor_script slot.
  const docType = body?.docType;
  if (
    typeof docType !== "string" ||
    !(ALL_UPLOAD_SLOTS as readonly string[]).includes(docType)
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: { code: "VALIDATION_ERROR", message: "docType is required." },
      },
      { status: 422 },
    );
  }

  // D-04: token validity = the session's own expiry from the token payload
  // (the SDK's now+1h default never applies — issueUploadToken pins it).
  const result = await issueUploadToken(
    payload.sessionId,
    new Date(payload.expiresAt),
    docType as DocumentSlot,
  );

  if (!result.ok) {
    // NOT_ELIGIBLE (terminal session) is a client-state conflict, never a
    // generic 500 "Try again" — the ack route's 409 precedent (T-17-10).
    // The code travels in the envelope so the client can distinguish it.
    const status =
      result.code === "NOT_ELIGIBLE"
        ? 409
        : result.code === "INVALID_DOC_TYPE"
          ? 422
          : 500;

    return NextResponse.json(
      { ok: false, error: { code: result.code, message: result.message } },
      { status },
    );
  }

  return NextResponse.json({
    ok: true,
    data: { clientToken: result.clientToken, pathname: result.pathname },
  });
}
