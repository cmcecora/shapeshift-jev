import type { Metadata, Viewport } from "next";

import "./capture.css";

// T-16-05-01 (threat register), as ported into Shapeshift: this is a NESTED
// layout inside src/app/layout.tsx, which owns <html>/<body> and the Geist
// font. Wellthii kept this route group as a sibling root layout so its
// page-metrics mounts and site chrome could never run here. Shapeshift's root
// layout has no third-party scripts and no chrome, so nesting is safe today;
// the rule now lives in a warning in src/app/layout.tsx. Nothing third-party
// may ever mount there: the capture token travels in these URLs and every
// scan would leak it.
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
  return children;
}
