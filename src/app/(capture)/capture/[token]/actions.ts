"use server";

/**
 * The redeem Server Action for `/capture/[token]`'s READY composition
 * (Phase 16 -- D-06, 16-04's <redeem_semantics>). This is the ONLY caller
 * of the service-layer redeemHandoff in the entire repository -- the
 * page's GET calls peekHandoffState only, which consumes nothing.
 * Redemption must stay behind this explicit form POST: see handoff.ts's
 * header for why a bare GET must never spend a single-use credential.
 */
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { redeemHandoff } from "@/lib/id-capture/handoff";
import { signCaptureToken } from "@/lib/id-capture/token";

import { MOBILE_SESSION_COOKIE } from "@/app/(capture)/mobile-session";

export async function redeemCaptureAction(formData: FormData) {
  const token = ((formData.get("token") as string | null) ?? "").trim();

  const result = await redeemHandoff(token);

  if (!result.ok) {
    // Post/Redirect/Get: send the user back through the safe GET, which
    // re-peeks the true state and renders the correct terminal
    // composition. Returning an error object here would require
    // useActionState and therefore a client-rendered component, which this
    // route group does not ship (no client bundle at all in this tree).
    redirect(`/capture/${token}`);
  }

  // The cookie's `expires` is the Date redeemHandoff returned -- the
  // session row's own persisted expiry -- never a value recomputed from
  // Date.now(). Passing it straight through is the expiry-provenance rule
  // session.ts:8-11 / session.test.ts:162-168 pin; there is no arithmetic
  // here to get wrong.
  const signedSession = signCaptureToken(
    result.sessionId,
    result.sessionExpiresAt.getTime(),
  );

  const cookieStore = await cookies();
  cookieStore.set(MOBILE_SESSION_COOKIE, signedSession, {
    httpOnly: true,
    sameSite: "lax",
    path: "/capture",
    // Copied from admin/login/actions.ts rather than hardcoded `true`:
    // Task 4's manual scan runs against a plain-http LAN origin, and a
    // hardcoded `secure` would silently drop this cookie on the one test
    // that matters most.
    secure: process.env.NODE_ENV === "production",
    expires: result.sessionExpiresAt,
  });

  redirect("/capture/continue");
}
