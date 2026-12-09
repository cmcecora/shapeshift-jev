/**
 * Mobile session cookie for the token-free `/capture/continue` page
 * (Phase 16 -- D-06). A SEPARATE transport from the handoff token: the
 * handoff token is single-use and lives only in the GET/POST redeem
 * exchange at `/capture/[token]`; this cookie is what the continuation page
 * reads afterward, once no token remains in the URL at all. Both ultimately
 * verify through the same HMAC capture-session token module (token.ts),
 * just carried differently (URL path segment vs. cookie).
 *
 * Lives in its own module because capture/[token]/actions.ts is a
 * "use server" file, which may only export async functions -- the cookie
 * name constant and this read helper cannot live there.
 */
import { cookies } from "next/headers";

import { verifyCaptureToken } from "@/lib/id-capture/token";
import type { CaptureTokenPayload } from "@/lib/id-capture/types";

export const MOBILE_SESSION_COOKIE = "id_capture_mobile";

/**
 * Reads and verifies the mobile session cookie, returning `null` for
 * anything that isn't a live, correctly signed session -- including a
 * missing cookie and a misconfigured ID_CAPTURE_SESSION_SECRET. Unlike the
 * API routes, which distinguish a 500 (misconfiguration) from a 401
 * (invalid token), this route group's composition set is fixed by
 * 16-UI-SPEC.md at five entries with no server-fault state, so a
 * misconfigured secret degrades to the same "no valid session" rendering
 * (InvalidPanel) as a missing or tampered cookie.
 */
export async function readMobileSession(): Promise<CaptureTokenPayload | null> {
  const cookieStore = await cookies();
  const value = cookieStore.get(MOBILE_SESSION_COOKIE)?.value;
  try {
    return verifyCaptureToken(value);
  } catch {
    return null;
  }
}
