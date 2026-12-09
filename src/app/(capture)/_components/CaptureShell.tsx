/**
 * Shared container every `/capture` composition renders inside (Phase 16,
 * 16-UI-SPEC.md "Surface 2"). Renders no state-specific content itself --
 * a single centred column so the five compositions (Ready + four terminal
 * states) all share one layout and Phase 17 can swap only the Ready body.
 */
export function CaptureShell({ children }: { children: React.ReactNode }) {
  // h-dvh (not min-h) + fluid padding: compositions size themselves to the
  // REAL visible viewport (browser chrome already subtracted by dvh), so the
  // upload stack can flex-distribute the true remaining height. overflow-y
  // is the last-resort escape hatch (e.g. the post-upload extracted mirror);
  // the inner wrapper grows with content and justify-center only ever acts
  // when content is shorter than the viewport, so centering can never clip
  // the top of an overflowing composition.
  return (
    <div
      className="mx-auto flex h-dvh max-w-md flex-col overflow-y-auto px-5 pt-[clamp(0.5rem,1.5dvh,1.5rem)]"
      style={{
        paddingBottom:
          "calc(clamp(0.5rem, 1.5dvh, 1.5rem) + env(safe-area-inset-bottom))",
      }}
    >
      <div className="flex w-full flex-1 flex-col items-center justify-center">
        {children}
      </div>
    </div>
  );
}
