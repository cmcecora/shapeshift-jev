import { after, NextResponse } from "next/server";

import { kickoffExtraction } from "@/lib/id-capture/extraction";
import { verifyCaptureToken } from "@/lib/id-capture/token";
import { ackDocument } from "@/lib/id-capture/upload";
import {
  ALL_UPLOAD_SLOTS,
  DOCUMENT_SLOTS,
} from "@/lib/id-capture/upload-constants";
import type { DocumentSlot } from "@/lib/id-capture/types";

export const runtime = "nodejs";

// 19-03 (D-02): the 3rd ack schedules the extraction kickoff detached via
// after() — the response goes out first, then the paid vision call runs on
// the same function's remaining budget. 60s mirrors the extract route.
export const maxDuration = 60;

type AckRouteContext = {
  params: Promise<{ token: string }>;
};

export async function POST(request: Request, context: AckRouteContext) {
  const { token } = await context.params;

  let payload;
  try {
    payload = verifyCaptureToken(token);
  } catch {
    // verifyCaptureToken throws only when ID_CAPTURE_SESSION_SECRET is
    // missing/short (fail-closed config gate in token.ts's getSecret) --
    // matches the otp/verify route's identical catch. Distinct from the
    // 401 below: this is a server misconfiguration, not an invalid/expired
    // token.
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL",
          message: "Something went wrong. Try again.",
        },
      },
      { status: 500 },
    );
  }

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

  // Body parsed only AFTER token verification (T-17-09 four-phase order).
  const body = await request.json().catch(() => null);

  // Allowlist check (shapeshift-jev port): ALL_UPLOAD_SLOTS is the 3
  // required slots plus the optional doctor_script slot. DOCUMENT_SLOTS
  // stays imported for the unchanged kickoff-trigger comparison below.
  const docType = body?.docType;
  const blobPathname = body?.blobPathname;
  if (
    typeof docType !== "string" ||
    !(ALL_UPLOAD_SLOTS as readonly string[]).includes(docType) ||
    typeof blobPathname !== "string" ||
    blobPathname.length === 0
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "docType and blobPathname are required.",
        },
      },
      { status: 422 },
    );
  }

  // size/mimeType in the body are accepted but never re-validated here:
  // server truth comes from head() inside ackDocument (17-RESEARCH
  // Pattern 3), and the service ignores client-claimed values.
  const result = await ackDocument(
    payload.sessionId,
    docType as DocumentSlot,
    blobPathname,
  );

  if (!result.ok) {
    // NOT_ELIGIBLE (terminal session) is a client-state conflict, never a
    // generic 500 "Try again" -- handoff/route.ts's 409 precedent. The code
    // travels in the envelope so the client can distinguish it.
    const status =
      result.code === "NOT_ELIGIBLE"
        ? 409
        : result.code === "INVALID_DOC_TYPE"
          ? 422
          : 500;

    return NextResponse.json(
      { ok: false, error: { code: result.code, message: result.message } },
      { status },
    );
  }

  // 19-03 (D-02, Pitfall 6): when the last document lands (unique docType
  // count === DOCUMENT_SLOTS.length), schedule the extraction kickoff AFTER
  // the response is prepared — detached execution, never awaited by the
  // request. The route does NOT re-check eligibility: the guard stack inside
  // kickoffExtraction is the single gate (D-03). payload.sessionId comes
  // from the verified token — never from the client body. The service never
  // throws, but `.catch(() => {})` is belt-and-braces: a detached rejection
  // must never crash the process.
  if (result.count === DOCUMENT_SLOTS.length) {
    after(() => kickoffExtraction(payload.sessionId).catch(() => {}));
  }

  return NextResponse.json({ ok: true, data: { count: result.count } });
}
