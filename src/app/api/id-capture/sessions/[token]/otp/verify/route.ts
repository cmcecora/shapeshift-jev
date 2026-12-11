import { NextResponse } from "next/server";
import { verifyOtpForSession } from "@/lib/id-capture/session";
import { verifyCaptureToken } from "@/lib/id-capture/token";

export const runtime = "nodejs";

type VerifyRouteContext = {
  params: Promise<{ token: string }>;
};

export async function POST(request: Request, context: VerifyRouteContext) {
  const { token } = await context.params;

  let payload;
  try {
    payload = verifyCaptureToken(token);
  } catch {
    // verifyCaptureToken throws only when ID_CAPTURE_SESSION_SECRET is
    // missing/short (fail-closed config gate in token.ts's getSecret) —
    // matches src/lib/admin/verify-admin-key.ts's verifySession catch.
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

  const body = await request.json().catch(() => null);

  if (typeof body?.code !== "string") {
    return NextResponse.json(
      {
        ok: false,
        error: { code: "VALIDATION_ERROR", message: "code is required." },
      },
      { status: 422 },
    );
  }

  const result = await verifyOtpForSession(payload.sessionId, body.code);

  if (!result.ok) {
    const status =
      result.code === "VALIDATION_ERROR"
        ? 422
        : result.code === "LOCKED_OUT"
          ? 429
          : 500;

    return NextResponse.json(
      { ok: false, error: { code: result.code, message: result.message } },
      { status },
    );
  }

  return NextResponse.json({ ok: true });
}
