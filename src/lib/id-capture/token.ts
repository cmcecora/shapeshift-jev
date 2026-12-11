/**
 * ID-capture session token module (Phase 15 — D-09).
 *
 * Token format: `<base64url(payload_json)>.<base64url(hmac_sha256(payloadB64, secret))>`
 * Deliberately NOT JWT — no `alg` field, no library dependency, narrower attack surface.
 *
 * Extends the audited HMAC-SHA256 pattern in src/lib/admin/session.ts with an
 * INDEPENDENT secret (ID_CAPTURE_SESSION_SECRET) and payload shape — the
 * capture session is a different trust domain (anonymous pre-account user vs.
 * authenticated admin role), so this is deliberately NOT shared code or a
 * shared secret with the admin session module.
 *
 * Threats mitigated (see 15-03-PLAN.md threat register):
 *   T-15-02 Tampering               — HMAC + timingSafeEqual reject bit-flipped HMACs and payload/HMAC swaps
 *   T-15-03 Replay                  — expiresAt embedded in payload; verifyCaptureToken rejects when expired
 *   T-15-04 Information Disclosure  — getSecret() throws naming the env var only, never its value
 *
 * SECURITY GUARDRAIL: this module emits zero log output. Never add a logger
 * call here that surfaces token values, secrets, env-var values, or session
 * data. The acceptance criteria in 15-03-PLAN.md grep this file for any
 * logging calls and reject the build on a hit.
 */
import { createHmac, timingSafeEqual } from "crypto";
import type { CaptureTokenPayload } from "./types";

const MIN_SECRET_LENGTH = 32;

function getSecret(): string {
  const secret = process.env.ID_CAPTURE_SESSION_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    // Mention env-var name only — never the value (T-15-04).
    throw new Error(
      "ID_CAPTURE_SESSION_SECRET is not configured (must be ≥32 chars)",
    );
  }
  return secret;
}

function b64urlEncode(input: string | Buffer): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf.toString("base64url");
}

function b64urlDecode(input: string): Buffer {
  return Buffer.from(input, "base64url");
}

function isCaptureTokenPayload(value: unknown): value is CaptureTokenPayload {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  if (typeof v.sessionId !== "number") return false;
  if (typeof v.issuedAt !== "number") return false;
  if (typeof v.expiresAt !== "number") return false;
  if (v.version !== 1) return false;
  return true;
}

export function signCaptureToken(sessionId: number, expiresAt: number): string {
  const secret = getSecret();
  const payload: CaptureTokenPayload = {
    sessionId,
    issuedAt: Date.now(),
    expiresAt,
    version: 1,
  };
  const payloadB64 = b64urlEncode(JSON.stringify(payload));
  const hmac = createHmac("sha256", secret).update(payloadB64).digest();
  return `${payloadB64}.${b64urlEncode(hmac)}`;
}

export function verifyCaptureToken(
  token: string | undefined,
): CaptureTokenPayload | null {
  if (!token) return null;

  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [payloadB64, hmacB64] = parts;
  if (!payloadB64 || !hmacB64) return null;

  const secret = getSecret();
  const expectedHmac = createHmac("sha256", secret).update(payloadB64).digest();
  const presentedHmac = b64urlDecode(hmacB64);

  // Length guard — timingSafeEqual throws on different-length buffers.
  if (presentedHmac.length !== expectedHmac.length) return null;
  if (!timingSafeEqual(presentedHmac, expectedHmac)) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(b64urlDecode(payloadB64).toString("utf8"));
  } catch {
    return null;
  }

  if (!isCaptureTokenPayload(parsed)) return null;
  if (parsed.expiresAt <= Date.now()) return null;

  return parsed;
}
