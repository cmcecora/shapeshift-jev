/**
 * Shared container every `/capture` composition renders inside (Phase 16,
 * 16-UI-SPEC.md "Surface 2"). Renders no state-specific content itself --
 * a single column on the off-white page so the compositions (Ready, the
 * upload surface and the terminal states) all share one layout.
 */
export function CaptureShell({ children }: { children: React.ReactNode }) {
  // min-h-dvh with ordinary document scroll (so iOS can collapse its
  // toolbars), padded clear of the notch and home indicator. The upload
  // surface sits at the top; the terminal states center themselves with
  // my-auto, so nothing here depends on which one is showing.
  return (
    <main
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col"
      style={{
        paddingTop: "max(1.5rem, env(safe-area-inset-top))",
        paddingRight: "max(1.25rem, env(safe-area-inset-right))",
        paddingBottom: "max(2rem, env(safe-area-inset-bottom))",
        paddingLeft: "max(1.25rem, env(safe-area-inset-left))",
      }}
    >
      {children}
    </main>
  );
}
