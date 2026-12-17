import type { NextConfig } from "next";

// Phone QR testing over LAN: the phone opens ID_CAPTURE_PUBLIC_BASE_URL (e.g.
// http://192.168.1.50:3000), so that host must be allowed for dev-server
// endpoints and Server Action origins (Next 16 validates the Origin header
// against this list). Empirically the bare host is required (port form alone
// was still rejected), so both forms are listed. Reading it from the env means
// a new Wi-Fi address only needs .env.local, not a config edit.
function lanHosts(): string[] {
  const raw = process.env.ID_CAPTURE_PUBLIC_BASE_URL?.trim();
  if (!raw) return [];
  try {
    const url = new URL(raw);
    return [...new Set([url.hostname, url.host])];
  } catch {
    return [];
  }
}

const LAN = ["192.168.1.222", "192.168.1.222:3006", ...lanHosts()];

const nextConfig: NextConfig = {
  allowedDevOrigins: LAN,
  experimental: {
    serverActions: {
      // "null" covers opaque-origin clients: phones that open the QR link in
      // an in-app webview send `Origin: null` on the redeem form POST, which
      // Next 16 otherwise aborts as a CSRF mismatch (500 -> blank page). The
      // only client-facing action is redeemCaptureAction, token-gated and
      // single-use, so a blind POST carries no privilege.
      // Production: the origin check also runs in prod — the deployed
      // domain must be listed or every action POST is rejected.
      allowedOrigins: [...LAN, "null", "shapeshiftui.vercel.app"],
    },
  },
};

export default nextConfig;
