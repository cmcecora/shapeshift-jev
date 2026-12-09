import { CaptureShell } from "@/app/(capture)/_components/CaptureShell";
import { UploadSurface } from "@/app/(capture)/_components/UploadSurface";
import { InvalidPanel } from "@/app/(capture)/_components/TerminalStates";
import { readMobileSession } from "@/app/(capture)/mobile-session";
import { signCaptureToken } from "@/lib/id-capture/token";
import { getSessionUploadStatus } from "@/lib/id-capture/upload";

// Reports live session state via a cookie read -- must not be cached.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The credential-free continuation the redeem Server Action redirects to.
 * Its own path and query carry no bearer credential -- only the mobile
 * session cookie decides what renders here.
 */
export default async function CaptureContinuePage() {
  const session = await readMobileSession();

  if (!session) {
    return (
      <CaptureShell>
        <InvalidPanel />
      </CaptureShell>
    );
  }

  // D-03: the initial document set comes from the server so a reload or
  // retake renders the correct "N of 3" immediately, never starting at zero
  // (the poll catches up from here).
  const status = await getSessionUploadStatus(session.sessionId);

  // D-04: the per-session upload token. Expiry provenance: pass the
  // payload's own expiresAt -- never recompute from Date.now().
  const uploadToken = signCaptureToken(session.sessionId, session.expiresAt);

  return (
    <CaptureShell>
      <UploadSurface
        sessionId={session.sessionId}
        uploadToken={uploadToken}
        initialDocs={status.ok ? status.data.documents : []}
      />
    </CaptureShell>
  );
}
