import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Phone QR testing over LAN: the Mac's LAN address must be explicitly
  // allowed for dev-server endpoints and Server Action origins (Next 16
  // validates the Origin header against this list). Empirically the bare
  // host is required (port form alone was still rejected).
  allowedDevOrigins: ["192.168.1.222", "192.168.1.222:3006"],
  experimental: {
    serverActions: {
      // "null" covers opaque-origin clients: phones that open the QR link in
      // an in-app webview send `Origin: null` on the redeem form POST, which
      // Next 16 otherwise aborts as a CSRF mismatch (500 -> blank page). The
      // only client-facing action is redeemCaptureAction, token-gated and
      // single-use, so a blind POST carries no privilege.
      // Production: the origin check also runs in prod — the deployed
      // domain must be listed or every action POST is rejected.
      allowedOrigins: [
        "192.168.1.222",
        "192.168.1.222:3006",
        "null",
        "shapeshiftui.vercel.app",
      ],
    },
  },
};

export default nextConfig;
