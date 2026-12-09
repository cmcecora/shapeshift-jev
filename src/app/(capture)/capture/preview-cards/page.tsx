import { CaptureShell } from "@/app/(capture)/_components/CaptureShell";
import { UploadSurface } from "@/app/(capture)/_components/UploadSurface";

/**
 * TEMPORARY visual-preview route — NOT part of the product flow.
 * Renders the exact /capture/continue composition with dummy props so the
 * three slot cards can be screenshotted in a phone viewport without a live
 * session. The in-component status poll 404s harmlessly (non-2xx polls are
 * ignored by design). Delete this file after previewing.
 */
export default function PreviewCardsPage() {
  return (
    <CaptureShell>
      <UploadSurface
        sessionId={0}
        uploadToken="preview-dummy-token"
        initialDocs={[]}
      />
    </CaptureShell>
  );
}
