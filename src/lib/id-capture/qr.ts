/**
 * Server-side QR rendering and capture-URL construction (Phase 16 — QR-01,
 * D-06). Resolves the origin a phone can actually reach, joins it with
 * D-06's `/capture/[token]` path, and renders the result as an SVG data
 * URI so the assembled URL never enters the desktop DOM as a string.
 *
 * SERVER-SIDE ONLY. `qrcode`'s package manifest declares a `browser` field
 * that swaps in a canvas-based build with no SVG `toString` support — a
 * bundler that resolves this module client-side would silently break.
 * There is no `server-only` package in this repo's dependency tree to
 * enforce that at build time [CHECKED], so the constraint is enforced by
 * three things instead: this comment, the convention that every route
 * importing this module sets `export const runtime = "nodejs"`, and the
 * acceptance grep that confirms `qrcode` is imported from exactly this one
 * file. Treat the absence of an `import "server-only"` line as a known
 * limitation, not an oversight.
 *
 * SECURITY GUARDRAIL: this module emits zero log output — never log the
 * assembled capture URL or the rendered QR string. The whole bearer
 * credential lives in that URL (see handoff.ts's header).
 */
import QRCode from "qrcode";

/**
 * Three-tier precedence for the origin a phone can reach:
 *   1. `ID_CAPTURE_PUBLIC_BASE_URL` — an explicit override, required for
 *      local testing (a phone cannot reach `localhost:3000`; point this at
 *      a LAN IP or a cloudflared/ngrok tunnel).
 *   2. The Vercel preview branch URL — `VERCEL_BRANCH_URL` has no scheme,
 *      so `https://` is prepended. Preferred over `VERCEL_URL`, which
 *      Vercel's own docs warn breaks under Standard Deployment Protection.
 *   3. `NEXT_PUBLIC_SITE_URL`, falling back to `http://localhost:3000`.
 *      This is deliberately NOT tier 1: `NEXT_PUBLIC_SITE_URL` means
 *      "canonical SEO origin," not "the origin this deployment is
 *      reachable at" — the two coincide only in production.
 * Every tier strips a trailing slash so `buildCaptureUrl` never produces a
 * double slash.
 */
export function getCaptureBaseUrl(): string {
  const explicit = process.env.ID_CAPTURE_PUBLIC_BASE_URL?.trim();
  if (explicit) return explicit.replace(/\/$/, "");

  if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_BRANCH_URL) {
    return `https://${process.env.VERCEL_BRANCH_URL}`.replace(/\/$/, "");
  }

  return (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(
    /\/$/,
    "",
  );
}

/**
 * Joins the resolved base URL with D-06's `/capture/[token]` path. This is
 * the only place that path is assembled, so the QR renderer and (if the
 * flag is on) the SMS sender cannot drift apart on the URL shape.
 */
export function buildCaptureUrl(token: string): string {
  return `${getCaptureBaseUrl()}/capture/${token}`;
}

/**
 * Renders a capture URL as a self-contained SVG data URI. `errorCorrectionLevel: "M"`
 * and `margin: 2` are the on-screen defaults that keep a 43-char-token URL
 * at a 45x45 module grid, clearing the ~3-4 px/module reliability floor at
 * a 256px on-screen render. utf8 (not base64) is ~25% smaller and avoids a
 * Buffer round trip.
 *
 * Callers compose this as `renderQrSvgDataUri(buildCaptureUrl(token))`. The
 * assembled URL itself must never be returned to the desktop client on its
 * own — only this rendered data URI and the expiry cross the wire, the
 * same server-computes/client-receives shape `otp.ts`'s `devBypassActive`
 * follows.
 */
export async function renderQrSvgDataUri(url: string): Promise<string> {
  const svg = await QRCode.toString(url, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 2,
  });
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
