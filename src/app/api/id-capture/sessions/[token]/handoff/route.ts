import { NextResponse } from "next/server";

import { issueHandoff } from "@/lib/id-capture/handoff";
import { buildCaptureUrl, renderQrSvgDataUri } from "@/lib/id-capture/qr";
import { isSmsLinkEnabled, sendHandoffSms } from "@/lib/id-capture/sms-link";
import { verifyCaptureToken } from "@/lib/id-capture/token";

export const runtime = "nodejs";

type HandoffRouteContext = {
  params: Promise<{ token: string }>;
};

export async function POST(request: Request, context: HandoffRouteContext) {
  const { token } = await context.params;

  let payload;
  try {
    payload = verifyCaptureToken(token);
  } catch {
    // verifyCaptureToken throws only when ID_CAPTURE_SESSION_SECRET is
    // missing/short (fail-closed config gate in token.ts's getSecret) --
    // matches the otp/resend and otp/verify routes' identical catch.
    // Distinct from the 401 below: this is a server misconfiguration, not
    // an invalid/expired token.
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

  // SYNC-04 rehydration (D-21/P-05): the client's rehydrate mount path may
  // re-issue a QR for an already-consumed handoff by passing { force: true }.
  // Read the body defensively -- the shipped route never reads it, so a
  // malformed or absent body must behave exactly like a no-force request
  // (T-19-06-04). The flag is a literal boolean pass-through: it is truthy
  // ONLY when the client's rehydrate path sends it, never derived or coerced
  // server-side, and the ALREADY_CONSUMED gate in issueHandoff (handoff.ts
  // :95-98) remains the server-side authority.
  let body: { force?: unknown } | null = null;
  try {
    body = (await request.json()) as { force?: unknown } | null;
  } catch {
    body = null;
  }

  const result = await issueHandoff(payload.sessionId, {
    force: body?.force === true,
  });

  if (!result.ok) {
    // Both codes are client-state conflicts, not server faults, but they
    // are terminal for opposite reasons (16-UI-SPEC.md N-11): NOT_ELIGIBLE
    // means the capture path is over; ALREADY_CONSUMED means it is working
    // and a phone is already connected. Neither may fall through to the
    // generic 500 "Try again" copy below, which would promise a retry that
    // cannot succeed.
    const status =
      result.code === "NOT_ELIGIBLE" || result.code === "ALREADY_CONSUMED"
        ? 409
        : 500;
    const message =
      result.code === "NOT_ELIGIBLE"
        ? "This session has ended. Start over to try again, or enter your information manually."
        : result.code === "ALREADY_CONSUMED"
          ? "Your phone already scanned this code. Keep going there — you don't need a new one."
          : "Something went wrong. Try again.";

    return NextResponse.json(
      { ok: false, error: { code: result.code, message } },
      { status },
    );
  }

  // D-06: the capture URL is exactly `/capture/<token>` on the resolved
  // base origin -- built via buildCaptureUrl() rather than hand-assembling
  // getCaptureBaseUrl() + "/capture/" + token here, so the QR renderer and
  // the SMS sender (sms-link.ts) can never drift apart on the URL shape
  // (16-04 seam note). Do NOT copy 16-RESEARCH.md's stale research-doc path
  // (id-capture, slash-m, slash-token) -- D-06 supersedes it.
  const captureUrl = buildCaptureUrl(result.token);
  const qrSvgDataUri = await renderQrSvgDataUri(captureUrl);
  const smsAvailable = isSmsLinkEnabled();

  if (smsAvailable) {
    // QR-04: fire-and-forget so a slow or failed SMS send can never delay
    // or change the status of the QR response -- the rejection handler
    // exists solely to prevent an unhandled promise rejection.
    sendHandoffSms(payload.sessionId).catch(() => {});
  }

  // The rendered image and the expiry cross the wire -- captureUrl and
  // result.token never do (T-16-05-05). Do not add a `url` or `token` key
  // here.
  return NextResponse.json({
    ok: true,
    data: {
      qrSvgDataUri,
      expiresAt: result.expiresAt.toISOString(),
      smsAvailable,
    },
  });
}
