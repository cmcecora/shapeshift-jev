import { NextResponse } from "next/server";
import { checkPhoneSessionLimit } from "@/lib/id-capture/rate-limit";
import { createSession, toE164US } from "@/lib/id-capture/session";

export const runtime = "nodejs";

// Mirrors token.ts's getSecret() fail-closed check (MIN_SECRET_LENGTH = 32).
// Checked here, before createSession is called, so a misconfigured secret is
// caught before createSession's insert-row -> otp.sendOtp -> signCaptureToken
// sequence can send a real Twilio SMS ahead of the eventual signCaptureToken
// throw (WR-03).
const MIN_SECRET_LENGTH = 32;

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);

  if (!body?.phone || typeof body.phone !== "string") {
    return NextResponse.json(
      {
        ok: false,
        error: { code: "VALIDATION_ERROR", message: "phone is required." },
      },
      { status: 422 },
    );
  }

  const secret = process.env.ID_CAPTURE_SESSION_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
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

  // SEC-01. Runs BEFORE createSession, which is what makes it worth anything:
  // createSession inserts the row and then sends a billable Twilio SMS, so a
  // check placed after it would report abuse rather than prevent it. This is an
  // unauthenticated endpoint that spends money — the classic SMS-pumping target.
  //
  // Keyed on the NORMALIZED number, never `body.phone`: the row stores E.164, so
  // keying on raw input would be evaded by adding a dash. A number that fails
  // normalization is left to createSession's own 422 rather than being counted.
  const e164 = toE164US(body.phone);
  if (e164) {
    const limit = await checkPhoneSessionLimit(e164);
    if (!limit.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            // Reuses the shipped, already-429-mapped code and its user-tested
            // copy, so this introduces no new UI string.
            code: "LOCKED_OUT",
            message: "Too many attempts. Try again in a few minutes.",
          },
        },
        { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
      );
    }
  }

  let result;
  try {
    result = await createSession(body.phone);
  } catch {
    // Defense-in-depth: the guard above should make this unreachable for the
    // misconfigured-secret case specifically, but never let any unexpected
    // throw from createSession escape as an unhandled crash (matches
    // src/lib/admin/verify-admin-key.ts's verifySession catch pattern).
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

  return NextResponse.json({
    ok: true,
    data: {
      sessionToken: result.sessionToken,
      devBypassActive: result.devBypassActive,
    },
  });
}
