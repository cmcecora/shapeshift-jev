/**
 * QR-04's secure-link SMS send path (Phase 16 — D-05), gated behind a
 * server-only flag defaulted OFF. QR-only is a complete, valid launch
 * configuration and NOTHING in the QR path may depend on this module
 * functioning — importing `isSmsLinkEnabled` is always safe, since it only
 * reads an env var and constructs nothing.
 *
 * Sending a handoff link by SMS is safe under this design specifically
 * because redemption requires an explicit user action rather than firing on
 * a bare GET (see handoff.ts's `<redeem_semantics>` — a carrier or handset
 * unfurling the link to render a text-message preview cannot burn the
 * token). If redemption is ever moved back onto a safe HTTP method, this
 * send path becomes unsafe and must be disabled.
 *
 * This is the Twilio **Messaging** product, not Verify (which `otp.ts`
 * uses) — `messages.create` with an A2P-10DLC-registered
 * `TWILIO_MESSAGING_FROM` number. The Verify Service SID cannot send
 * arbitrary messages; conflating the two products is the specific mistake
 * this file's tests guard against.
 *
 * SECURITY GUARDRAIL: this module emits zero log output — never log the
 * phone number, the handoff token, or the assembled capture URL.
 */
import { eq } from "drizzle-orm";
import twilio, { Twilio } from "twilio";

import { buildCaptureUrl } from "./qr";
import type { SmsLinkResult } from "./types";

/**
 * QR-04 flag: exact-string `"true"`, server-only, no `NODE_ENV` conjunct.
 * Unlike `otp.ts`'s `isDevBypassActive` (dev-only by design), this flag is
 * meant to be switchable in production once the A2P campaign use-case is
 * confirmed (docs/compliance-runbook.md §6). An exported function rather
 * than a bare const so tests can re-read `process.env` per case.
 */
export function isSmsLinkEnabled(): boolean {
  return process.env.ID_CAPTURE_SMS_LINK_ENABLED === "true";
}

// Own lazy Twilio singleton, mirroring otp.ts's getTwilioClient() shape
// rather than importing/exporting otp.ts's private one. Duplicating ~10
// lines is deliberate: exporting otp.ts's singleton would mutate a frozen
// Phase 15 module in a tree with concurrent capture sessions, for no
// functional gain.
let _client: Twilio | null = null;
function getTwilioClient(): Twilio {
  if (_client) return _client;
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const apiKeySid = process.env.TWILIO_API_KEY_SID;
  const apiKeySecret = process.env.TWILIO_API_KEY_SECRET;
  if (!accountSid || !apiKeySid || !apiKeySecret) {
    throw new Error(
      "TWILIO_ACCOUNT_SID / TWILIO_API_KEY_SID / TWILIO_API_KEY_SECRET not configured",
    );
  }
  // API Key auth — see otp.ts's getTwilioClient() for why the third
  // `{ accountSid }` argument is mandatory for an "SK" key.
  _client = twilio(apiKeySid, apiKeySecret, { accountSid });
  return _client;
}

function getMessagingFrom(): string {
  const from = process.env.TWILIO_MESSAGING_FROM;
  if (!from) throw new Error("TWILIO_MESSAGING_FROM not configured");
  return from;
}

// Single exported constant so reconciling this copy with the registered A2P
// sample message is a one-line edit, not a hunt. Do not flip
// ID_CAPTURE_SMS_LINK_ENABLED to "true" until docs/compliance-runbook.md §6's
// Brand ID and Campaign ID are retrieved AND the approved campaign use-case
// is confirmed to cover secure-link content — the runbook warns it must not
// be the 2FA/OTP use-case, since Verify handles OTP separately.
export const HANDOFF_SMS_BODY_PREFIX = "Continue your application: ";

/**
 * Sends the current handoff link for a session by SMS. Takes a
 * `sessionId`, mirroring `resendOtpForSession(sessionId)` exactly, so the
 * phone number never has to cross back into the route layer. Flag checked
 * FIRST, before any DB read or Twilio client construction — a disabled flag
 * costs nothing and cannot fail in a way that touches Twilio or the
 * database.
 */
export async function sendHandoffSms(
  sessionId: number,
): Promise<SmsLinkResult> {
  if (!isSmsLinkEnabled()) {
    return { ok: false, code: "DISABLED", message: "SMS link is disabled." };
  }

  const [{ db }, schema] = await Promise.all([
    import("@/db"),
    import("@/db/schema"),
  ]);

  const [row] = await db
    .select()
    .from(schema.idCaptureSessions)
    .where(eq(schema.idCaptureSessions.id, sessionId))
    .limit(1);

  if (!row || !row.phone || !row.handoffToken) {
    return {
      ok: false,
      code: "NOT_ELIGIBLE",
      message: "This session has no outstanding handoff link to send.",
    };
  }

  const url = buildCaptureUrl(row.handoffToken);

  // Config errors (missing TWILIO_MESSAGING_FROM, or the account
  // credentials getTwilioClient() needs) throw here, OUTSIDE the try block
  // below -- loud misconfiguration beats a silently degraded send path.
  // Only the actual network/API call is mapped down to SEND_FAILED.
  const client = getTwilioClient();
  const from = getMessagingFrom();

  try {
    await client.messages.create({
      to: row.phone,
      from,
      body: `${HANDOFF_SMS_BODY_PREFIX}${url}`,
    });
    return { ok: true };
  } catch {
    return {
      ok: false,
      code: "SEND_FAILED",
      message: "Couldn't send the link. Try again.",
    };
  }
}
