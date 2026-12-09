import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";

import "./capture.css";

// Shapeshift's typeface. next/font downloads it at build time and serves it
// from this app's own origin, so the phone makes no runtime third-party
// request for it (same config as the app root layout, so the files dedupe).
const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

// T-16-05-01 (threat register): this is a sibling ROOT layout, not a nested
// one -- its own <html>/<body>, importing none of the (app) root layout's
// third-party page-metrics mounts or the shared site chrome component. That
// exclusion is structural (a consequence of route-group placement), not
// CSS-based -- see 16-UI-SPEC.md N-08 and the comment on
// Glp1OnboardingPage's chrome-hiding trick, which this route group
// deliberately does NOT copy: hiding chrome with CSS would leave those
// mounts active and still leak the handoff credential to a third party on
// every scan.
// T-17 (security review, 2026-08-13): the capture-session token travels in
// URL paths here, so the document must never leak those URLs via referrer —
// document-level policy covers both pages in this route group.
export const metadata: Metadata = {
  title: "Upload your documents",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#fafaf9",
  colorScheme: "light",
};

export default function CaptureLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={geistSans.variable}>
      <body>{children}</body>
    </html>
  );
}
