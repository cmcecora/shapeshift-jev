/**
 * Twilio Verify OTP send/check wrapper (Phase 15 — D-01, D-02, D-06).
 *
 * Every Twilio Verify interaction resolves to exactly one of five outcomes
 * this module must branch on explicitly: `{ ok: true }`, or one of four
 * `OtpErrorCode` values matching D-06's four distinct UI states.
 *
 * CRITICAL FACT: `verificationChecks.create()` does NOT throw for an
 * incorrect code — it returns a normal 200 with `status: "pending"`.
 * `checkOtp()` must branch explicitly on `check.status === "approved"`,
 * never infer success from the absence of a thrown error
 * (15-RESEARCH.md Pitfall 1).
 *
 * Threats mitigated (see 15-04-PLAN.md threat register):
 *   T-15-06 Elevation of Privilege  — two-factor dev-bypass gate (isDevBypassActive);
 *                                     both sendOtp and checkOtp gate independently (Pitfall 3)
 *   T-15-07 Information Disclosure  — server-only Twilio credentials (no NEXT_PUBLIC_ prefix),
 *                                     lazy client construction throws a name-only error if misconfigured
 *   T-15-04 Information Disclosure  — zero log output
 *
 * SECURITY GUARDRAIL: this module emits zero log output. Never add a logger
 * call here that surfaces the phone number, the 6-digit code, or Twilio
 * response bodies. The acceptance criteria in 15-04-PLAN.md grep this file
 * for any logging calls and reject the build on a hit.
 */
import twilio, { Twilio } from "twilio";

import type { OtpResult } from "./types";

let _client: Twilio | null = null;
function getTwilioClient(): Twilio {
  // Lazy singleton — mirrors src/lib/services/gsc/client.ts's readConfig()
  // guard so a missing env var doesn't crash module load / unrelated routes.
  if (_client) return _client;
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const apiKeySid = process.env.TWILIO_API_KEY_SID;
  const apiKeySecret = process.env.TWILIO_API_KEY_SECRET;
  if (!accountSid || !apiKeySid || !apiKeySecret) {
    throw new Error(
      "TWILIO_ACCOUNT_SID / TWILIO_API_KEY_SID / TWILIO_API_KEY_SECRET not configured",
    );
  }
  // API Key auth. The SDK derives the account SID from the FIRST argument
  // unless `opts.accountSid` is passed, and throws for any SID not starting
  // with "AC" (node_modules/twilio/lib/base/BaseTwilio.js setAccountSid) —
  // so an "SK" API Key REQUIRES this third argument. Passing an API Key as
  // a two-arg call is the specific failure this shape prevents.
  _client = twilio(apiKeySid, apiKeySecret, { accountSid });
  return _client;
}

function getVerifyServiceSid(): string {
  const sid = process.env.TWILIO_VERIFY_SERVICE_SID;
  if (!sid) throw new Error("TWILIO_VERIFY_SERVICE_SID not configured");
  return sid;
}

const DEV_BYPASS_CODE = "123456"; // D-01 — matches the existing mockup hint

// D-01/D-02: BOTH conditions required. NODE_ENV is unconditionally
// "production" on every Vercel Preview AND Production deployment — only
// `next dev` sets "development". Structurally cannot fire outside local dev
// even if the flag env var were mistakenly set elsewhere.
export function isDevBypassActive(): boolean {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.ID_CAPTURE_DEV_OTP_BYPASS === "true"
  );
}

export async function sendOtp(phoneE164: string): Promise<OtpResult> {
  if (isDevBypassActive()) {
    // D-02: zero Twilio spend/rate-limit burn in local dev. Applies to BOTH
    // send and check — sendOtp must short-circuit too, not just checkOtp
    // (Pitfall 3).
    return { ok: true };
  }
  try {
    await getTwilioClient()
      .verify.v2.services(getVerifyServiceSid())
      .verifications.create({ to: phoneE164, channel: "sms" });
    return { ok: true };
  } catch (err) {
    return mapSendError(err);
  }
}

export async function checkOtp(
  phoneE164: string,
  code: string,
): Promise<OtpResult> {
  if (isDevBypassActive()) {
    return code === DEV_BYPASS_CODE
      ? { ok: true }
      : { ok: false, code: "WRONG_CODE", message: "Incorrect code." };
  }
  try {
    const check = await getTwilioClient()
      .verify.v2.services(getVerifyServiceSid())
      .verificationChecks.create({ to: phoneE164, code });
    // IMPORTANT: a wrong code is a 200 with status:"pending", NOT a thrown
    // error — never infer success from the absence of a throw.
    if (check.status === "approved") return { ok: true };
    return {
      ok: false,
      code: "WRONG_CODE",
      message: "That code isn't right.",
    };
  } catch (err) {
    return mapCheckError(err);
  }
}

function twilioErrorCode(err: unknown): number | undefined {
  return typeof err === "object" && err !== null && "code" in err
    ? Number((err as { code: unknown }).code)
    : undefined;
}

function mapSendError(err: unknown): OtpResult {
  const code = twilioErrorCode(err);
  if (code === 60203 || code === 60212) {
    return {
      ok: false,
      code: "LOCKED_OUT",
      message: "Too many attempts. Try again in a few minutes.",
    };
  }
  // 20404 — the SID in TWILIO_VERIFY_SERVICE_SID does not resolve to a Verify
  // Service. Always a deployment fault (empty var, or a Messaging Service "MG"
  // SID pasted where the Verify "VA" SID belongs), never anything the caller
  // typed, so it must bucket to send-failure and NOT accuse the phone number.
  // Distinct from mapCheckError's 20404, which means "verification not found"
  // (expired/consumed) — same Twilio code, different resource, different cause.
  if (code === 20404) {
    return {
      ok: false,
      code: "SEND_FAILED",
      message: "Couldn't send the code. Try again.",
    };
  }
  if (code === 60200) {
    // 60200 is Twilio's GENERIC "Invalid parameter" — it fires for a bad `To`
    // AND for a bad Service SID in the request path. Do not word this as "the
    // number is malformed": session.ts's toE164US() has already proven the
    // number well-formed E.164 before sendOtp is ever reached, so the only
    // input-side cause left is a correctly-shaped but unroutable number (e.g.
    // a 555 exchange). Copy must hold for that case and for a misconfigured
    // service alike.
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message:
        "We couldn't send a code to that number. Check it and try again.",
    };
  }
  // 60223, 60410, network/timeout, or unrecognized — all bucket to
  // send-failure per D-06.
  return {
    ok: false,
    code: "SEND_FAILED",
    message: "Couldn't send the code. Try again.",
  };
}

function mapCheckError(err: unknown): OtpResult {
  const code = twilioErrorCode(err);
  if (code === 60202) {
    return {
      ok: false,
      code: "LOCKED_OUT",
      message: "Too many attempts. Try again in a few minutes.",
    };
  }
  if (code === 20404 || code === 60431) {
    return {
      ok: false,
      code: "EXPIRED_CODE",
      message: "That code expired. Send a new one.",
    };
  }
  if (code === 60200) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: "Enter all 6 digits.",
    };
  }
  return {
    ok: false,
    code: "SEND_FAILED",
    message: "Something went wrong. Try again.",
  };
}
