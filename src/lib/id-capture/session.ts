/**
 * ID-capture session orchestrator (Phase 15 — D-03, D-09).
 *
 * Ties together the id_capture_sessions schema (15-01), the Twilio Verify
 * OTP wrapper (15-04), and the HMAC capture-session token module (15-03)
 * into the three operations the route layer needs. Sequencing here is
 * load-bearing (15-RESEARCH.md Architecture Diagram): normalize -> insert
 * row -> otp.sendOtp -> token.signCaptureToken -> persist the signed token
 * -> respond. Signing before the row exists, or signing with a freshly
 * computed expiry instead of the row's own `expiresAt`, are both bugs
 * (15-RESEARCH.md Pitfall 4 — token/DB expiry desync).
 *
 * Threats mitigated (see 15-05-PLAN.md threat register):
 *   T-15-09 Tampering — toE164US runs before any DB insert or Twilio call;
 *                       non-US/malformed numbers never reach either.
 *   T-15-03 Replay    — signCaptureToken is always called with the
 *                       just-inserted row's own expiresAt, never a
 *                       separately computed value.
 *
 * SECURITY GUARDRAIL: this module emits zero log output, matching otp.ts
 * and token.ts's discipline — never log the phone number, OTP code, or
 * signed token value.
 */
import { eq } from "drizzle-orm";

import * as otp from "./otp";
import * as token from "./token";
import type { OtpErrorCode, OtpResult } from "./types";

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

// Mirrors ReviewResult's shape (src/lib/services/admin/relationship-review.ts).
// `code` is `OtpErrorCode | "INTERNAL"` rather than a hand-picked 4-literal
// subset: step 4 of createSession returns otp.sendOtp's OtpResult failure
// as-is, and OtpErrorCode has 5 members, so narrowing this union to fewer
// than all 5 would make that pass-through a type error. "INTERNAL" stays
// available for a defensive/future no-row case.
type SessionResult =
  | { ok: true; sessionToken: string; devBypassActive: boolean }
  | { ok: false; code: OtpErrorCode | "INTERNAL"; message: string };

/**
 * Exported for SEC-01: the rate limiter MUST key on this normalized value.
 * The session row stores E.164, so keying on the raw input would let an attacker
 * evade a per-phone budget just by varying dashes, parentheses or a leading +1.
 */
export function toE164US(rawPhone: string): string | null {
  const digits = rawPhone.replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null; // reject — D-03: non-US/invalid rejected server-side
}

export async function createSession(rawPhone: string): Promise<SessionResult> {
  const e164 = toE164US(rawPhone);
  if (!e164) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: "Enter a valid 10-digit US phone number.",
    };
  }

  const [{ db }, schema] = await Promise.all([
    import("@/db"),
    import("@/db/schema"),
  ]);

  const [row] = await db
    .insert(schema.idCaptureSessions)
    .values({
      phone: e164,
      status: "awaiting_otp",
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    })
    .returning();

  const sendResult = await otp.sendOtp(e164);
  if (!sendResult.ok) {
    // Row stays in the DB, unconsumed — intentional (15-05-PLAN.md Task 1).
    return sendResult;
  }

  const signedToken = token.signCaptureToken(row.id, row.expiresAt.getTime());

  await db
    .update(schema.idCaptureSessions)
    .set({ sessionToken: signedToken, updatedAt: new Date() })
    .where(eq(schema.idCaptureSessions.id, row.id));

  return {
    ok: true,
    sessionToken: signedToken,
    devBypassActive: otp.isDevBypassActive(),
  };
}

export async function verifyOtpForSession(
  sessionId: number,
  code: string,
): Promise<OtpResult> {
  const [{ db }, schema] = await Promise.all([
    import("@/db"),
    import("@/db/schema"),
  ]);

  const [row] = await db
    .select()
    .from(schema.idCaptureSessions)
    .where(eq(schema.idCaptureSessions.id, sessionId))
    .limit(1);

  if (!row || !row.phone) {
    return { ok: false, code: "SEND_FAILED", message: "Session not found." };
  }

  const checkResult = await otp.checkOtp(row.phone, code);
  if (!checkResult.ok) {
    return checkResult;
  }

  await db
    .update(schema.idCaptureSessions)
    .set({
      otpVerifiedAt: new Date(),
      status: "awaiting_upload",
      updatedAt: new Date(),
    })
    .where(eq(schema.idCaptureSessions.id, sessionId));

  return { ok: true };
}

export async function resendOtpForSession(
  sessionId: number,
): Promise<OtpResult> {
  const [{ db }, schema] = await Promise.all([
    import("@/db"),
    import("@/db/schema"),
  ]);

  const [row] = await db
    .select()
    .from(schema.idCaptureSessions)
    .where(eq(schema.idCaptureSessions.id, sessionId))
    .limit(1);

  if (!row || !row.phone) {
    return { ok: false, code: "SEND_FAILED", message: "Session not found." };
  }

  return otp.sendOtp(row.phone);
}
