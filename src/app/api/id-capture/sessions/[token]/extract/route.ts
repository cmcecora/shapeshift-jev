import { NextResponse } from "next/server";
import { verifyCaptureToken } from "@/lib/id-capture/token";
import {
  getSessionExtractionEligibility,
  loadSessionDocuments,
  runExtractionJob,
} from "@/lib/id-capture/extraction";
import { markExtractionComplete } from "@/lib/id-capture/handoff";

export const runtime = "nodejs";
export const maxDuration = 60;

type ExtractRouteContext = {
  params: Promise<{ token: string }>;
};

/**
 * Token-verified extraction contract (EXTR-03 at the HTTP boundary). This is
 * the real Phase 19 surface: verify the capture token before any work, load
 * the session's documents, run the job lifecycle, and map every failure code
 * to an observable status — never a fabricated 200. Phase 17 populates
 * id_capture_documents rows; nothing in the UI wires here until then.
 */
async function handlePost(request: Request, context: ExtractRouteContext) {
  const { token } = await context.params;

  const payload = verifyCaptureToken(token);
  if (!payload) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Session expired or invalid. Please start over.",
        },
      },
      { status: 401 },
    );
  }

  // Terminal-state guard (T-17-05 mirror, WR-01): confirmed, abandoned, or
  // expired sessions must never trigger a paid vision call — same
  // NOT_ELIGIBLE mapping the upload-token and ack routes use (409).
  const eligibility = await getSessionExtractionEligibility(payload.sessionId);
  if (!eligibility.eligible) {
    return NextResponse.json(
      {
        ok: false,
        error: { code: eligibility.code, message: eligibility.message },
      },
      { status: 409 },
    );
  }

  const documents = await loadSessionDocuments(payload.sessionId);
  if (documents.length === 0) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "UNREADABLE",
          message: "No documents found for this session.",
        },
      },
      { status: 422 },
    );
  }

  const expectedDocKinds = [...new Set(documents.map((doc) => doc.docKind))];
  const result = await runExtractionJob(
    payload.sessionId,
    documents,
    expectedDocKinds,
  );

  if (result.outcome === "failure") {
    const status =
      result.code === "DOC_TYPE_REJECTED" || result.code === "UNREADABLE"
        ? 422
        : 502;
    return NextResponse.json(
      { ok: false, error: { code: result.code, message: result.message } },
      { status },
    );
  }

  // SYNC-01 retry completion (D-09). Everything past the failure branch is
  // success|partial, the same outcomes on which kickoffExtraction flips
  // (extraction.ts:751-753). Without this the retry path dead-ends: the job
  // goes `complete` while the session stays `processing`, which
  // deriveSyncNarrative maps to advance:false/terminal:false — the desktop
  // panel shows "Your details are ready to review." and polls forever.
  // markExtractionComplete is guarded (awaiting_upload|processing only), so a
  // session that moved on is untouched and a repeated retry is a no-op. Left
  // unguarded deliberately: if the flip throws, the route envelope returns 502
  // rather than a 200 whose session never advanced, and the client's Try again
  // can safely re-run it.
  await markExtractionComplete(payload.sessionId);

  return NextResponse.json({
    ok: true,
    data: {
      jobId: result.jobId,
      outcome: result.outcome,
      fields: result.fields,
      confidence: result.confidence,
      flaggedFields: result.flaggedFields,
    },
  });
}

/**
 * Route-level envelope (WR-04): a DB outage during the job INSERT, a blob
 * read failure, or any other unexpected throw must never surface as a
 * framework HTML 500 — map to the same {ok:false} INTERNAL envelope the
 * service uses, with the route's 502 for server-side failures.
 */
export async function POST(request: Request, context: ExtractRouteContext) {
  try {
    return await handlePost(request, context);
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL",
          message: "Something went wrong during extraction. Try again.",
        },
      },
      { status: 502 },
    );
  }
}
