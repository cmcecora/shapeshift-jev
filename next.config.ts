import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Phone QR testing over LAN: the Mac's LAN address must be explicitly
  // allowed for dev-server endpoints and Server Action origins (Next 16
  // validates the Origin header against this list). Port is not wildcardable.
  allowedDevOrigins: ["192.168.1.222:3006"],
  experimental: {
    serverActions: {
      allowedOrigins: ["192.168.1.222:3006"],
    },
  },
};

export default nextConfig;
