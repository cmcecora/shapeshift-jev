/**
 * Phase 17 upload services — issueUploadToken, ackDocument,
 * getSessionUploadStatus (D-04, D-09, D-10, D-11, D-14, D-16).
 *
 * The brain of UPLD-02/UPLD-03/UPLD-04: everything the upload routes and
 * both UIs do flows through these three framework-agnostic services. The
 * security invariants live here once — pathname scope derived from the token
 * payload, `head()`-verified acks (no row without a blob), the terminal-state
 * guard, the guarded D-16 flip, 10MB/type enforcement (T-17-03…T-17-06).
 *
 * D-12's "delete old blob on replace" collapses into D-10's deterministic
 * keys + `allowOverwrite: true`: a retake overwrites the same pathname in
 * place, so a delete after the overwrite would destroy the NEW blob
 * (17-RESEARCH Pitfall 4). There is deliberately no delete call anywhere in
 * this module; Phase 20's SEC-02 sweep owns deletion, and the deterministic
 * `uploads/{sessionId}/...` prefix keeps that path feasible.
 *
 * PRIVATE-STORE READ NOTE (T-17-08 / 17-RESEARCH Pitfall 2): every upload is
 * `access: "private"`, so the stored `blobUrl` is auth-protected — a bare
 * `fetch(blobUrl)` will 401. Phase 18 must read stored bytes via the SDK's
 * `get(pathname, { access: "private" })`, never a plain fetch; the schema's
 * `blobPathname` column (written here from the `head()` answer) is the
 * stable key for that path.
 *
 * SECURITY GUARDRAIL: this module emits zero log output. Never add a logging
 * call here that surfaces the client upload token, the blob URL, or a
 * pathname — each is a bearer credential or a PII pointer (T-17-07).
 */
import { and, countDistinct, desc, eq, inArray } from "drizzle-orm";
import { head } from "@vercel/blob";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";

import {
  ALL_UPLOAD_SLOTS,
  DOCUMENT_SLOTS,
  MAX_DOCUMENT_BYTES,
  SCRIPT_SLOT,
} from "./upload-constants";
import type {
  DocumentSlot,
  ExtractionJobStatusPayload,
  ExtractedIdFields,
  FieldConfidence,
  FieldName,
  UploadAckResult,
  UploadStatusResult,
  UploadTokenResult,
} from "./types";

/**
 * Private-store credential for the upload path (17-RESEARCH Pitfall 3): a
 * dedicated env var so the SDK default (`BLOB_READ_WRITE_TOKEN`, which may
 * point at the public sitemap store) is never used for uploads. Mirrors
 * token.ts's `getSecret()` fail-loud discipline — throw naming the env var
 * only, never its value (T-17-07).
 */
export function getBlobUploadToken(): string {
  const token = process.env.BLOB_READ_WRITE_TOKEN_UPLOADS;
  if (!token) {
    throw new Error("BLOB_READ_WRITE_TOKEN_UPLOADS is not configured");
  }
  return token;
}

/**
 * Mints a pathname-scoped client upload token (D-09). The token embeds the
 * scope constraints the Blob CDN enforces — pathname
 * `uploads/{sessionId}/{docType}` (D-10), `image/*`, 10MB max (N-07),
 * expiry = the session's own expiry (D-04, never the SDK's now+1h default),
 * deterministic key + in-place overwrite for retakes (D-10).
 */
export async function issueUploadToken(
  sessionId: number,
  sessionExpiresAt: Date,
  docType: DocumentSlot,
): Promise<UploadTokenResult> {
  // Allowlist (T-17-03, widened Phase 21 ORD-01): `dl_back` and any other
  // non-slot value is refused before the SDK is touched. ALL_UPLOAD_SLOTS is
  // the 3 required slots plus the optional doctor_script slot; DOCUMENT_SLOTS
  // (the required-count constant, see documentRequired below) is untouched.
  if (!ALL_UPLOAD_SLOTS.includes(docType)) {
    return {
      ok: false,
      code: "INVALID_DOC_TYPE",
      message: "That document type isn't supported for upload.",
    };
  }

  // Terminal-state guard (T-17-05, WR-02): mirrors ackDocument's guard —
  // cancelled, confirmed, or expired sessions must not mint store-write
  // credentials. Without it a client holding a token for a session that was
  // abandoned on the desktop could keep PUTting bytes into the private store
  // until the session's expiry, orphaning blobs no ack will ever reference
  // (the ack guard rejects them). Checked before the env var or the SDK is
  // touched, so the refusal needs no upload config.
  //
  // SCRIPT_SLOT carve-out (shapeshift-jev port, wellthii sequencing): the
  // web side confirms the session at review time, which can precede a late
  // doctor_script upload on the phone, so the optional script upload may
  // arrive on a "confirmed" session. "confirmed" stays terminal for the 3
  // required slots (no ID retakes after confirm), and
  // abandoned_for_manual/expired stay terminal for every slot including
  // doctor_script.
  const [{ db }, schema] = await Promise.all([
    import("@/db"),
    import("@/db/schema"),
  ]);
  const [sessionRow] = await db
    .select()
    .from(schema.idCaptureSessions)
    .where(eq(schema.idCaptureSessions.id, sessionId))
    .limit(1);

  if (
    !sessionRow ||
    sessionRow.status === "abandoned_for_manual" ||
    (sessionRow.status === "confirmed" && docType !== SCRIPT_SLOT) ||
    sessionRow.expiresAt.getTime() <= Date.now()
  ) {
    return {
      ok: false,
      code: "NOT_ELIGIBLE",
      message: "This session is no longer accepting uploads.",
    };
  }

  const pathname = `uploads/${sessionId}/${docType}`;
  // getBlobUploadToken is called outside the try so a missing env var fails
  // loud (mirrors token.ts's getSecret); only SDK errors map to INTERNAL.
  const blobToken = getBlobUploadToken();
  try {
    const clientToken = await generateClientTokenFromReadWriteToken({
      token: blobToken,
      pathname,
      // UPLD-02: image/* only for every slot — wildcard, HEIC/JPEG/PNG all
      // allowed. shapeshift-jev port: doctor_script is image-only too; the
      // PDF verification backend is deliberately not ported, so
      // application/pdf is never accepted here.
      allowedContentTypes: ["image/*"],
      maximumSizeInBytes: MAX_DOCUMENT_BYTES, // 10 MB, CDN-enforced (T-17-06)
      validUntil: sessionExpiresAt.getTime(), // D-04: session TTL, not the 1h default
      addRandomSuffix: false, // D-10: deterministic key
      allowOverwrite: true, // retake = in-place overwrite (D-12 resolved)
    });
    return { ok: true, clientToken, pathname };
  } catch {
    return {
      ok: false,
      code: "INTERNAL",
      message: "Couldn't prepare the upload. Try again.",
    };
  }
}

/**
 * Records a successfully-uploaded document (D-11). The sessionId that scopes
 * the pathname regex is the caller-provided one from the token payload —
 * never parsed back out of client input. A row can only be written for a
 * blob that actually exists and whose pathname matches this session's key
 * for exactly this docType (T-17-03/T-17-04, no ack forgery).
 */
export async function ackDocument(
  sessionId: number,
  docType: DocumentSlot,
  blobPathname: string,
): Promise<UploadAckResult> {
  // 1. Scope verification (T-17-03, widened Phase 21 ORD-01): allowlist the
  // docType against ALL_UPLOAD_SLOTS (the 3 required slots plus the optional
  // doctor_script slot), then match the pathname against this session's key
  // space. The exact-equality check ties the pathname's docType segment to
  // the claimed docType so a row can never point at another slot's blob
  // (D-10's 1:1 key mapping).
  if (!ALL_UPLOAD_SLOTS.includes(docType)) {
    return {
      ok: false,
      code: "INVALID_DOC_TYPE",
      message: "That document type isn't supported for upload.",
    };
  }
  const scopePattern = new RegExp(
    `^uploads/${sessionId}/(${ALL_UPLOAD_SLOTS.join("|")})$`,
  );
  if (!scopePattern.test(blobPathname)) {
    return {
      ok: false,
      code: "INVALID_DOC_TYPE",
      message: "That upload path doesn't belong to this session.",
    };
  }
  if (blobPathname !== `uploads/${sessionId}/${docType}`) {
    return {
      ok: false,
      code: "INVALID_DOC_TYPE",
      message: "That upload path doesn't match the document type.",
    };
  }

  const [{ db }, schema] = await Promise.all([
    import("@/db"),
    import("@/db/schema"),
  ]);

  // 2. Terminal-state guard (T-17-05): uploads to cancelled, confirmed, or
  // expired sessions are rejected before any head() call or DB write.
  // SCRIPT_SLOT carve-out mirrors issueUploadToken's: the web side can
  // confirm the session before a late doctor_script upload lands, so a
  // doctor_script ack is expected on a "confirmed" session. Safe here
  // because the D-16 flip below is WHERE-guarded to awaiting_upload (a
  // confirmed session's status is never touched) and the returned count is
  // inArray-scoped to the 3 required slots (the ack route's kickoff trigger
  // fires, but kickoffExtraction's own status gate (D-03) no-ops on
  // confirmed).
  const [sessionRow] = await db
    .select()
    .from(schema.idCaptureSessions)
    .where(eq(schema.idCaptureSessions.id, sessionId))
    .limit(1);

  if (
    !sessionRow ||
    sessionRow.status === "abandoned_for_manual" ||
    (sessionRow.status === "confirmed" && docType !== SCRIPT_SLOT) ||
    sessionRow.expiresAt.getTime() <= Date.now()
  ) {
    return {
      ok: false,
      code: "NOT_ELIGIBLE",
      message: "This session is no longer accepting uploads.",
    };
  }

  // 3. head()-verify the blob (T-17-04): url/contentType/size come from the
  // store's answer — a client cannot ack a row into existence without a real
  // blob, and client-claimed size/mime never reach the row.
  const blobToken = getBlobUploadToken();
  let meta;
  try {
    meta = await head(blobPathname, { token: blobToken });
  } catch {
    return {
      ok: false,
      code: "UPLOAD_FAILED",
      message: "Couldn't verify the uploaded photo. Try again.",
    };
  }

  // 4. Upsert (D-10's 1:1 key mapping): retake updates the same row via the
  // unique (sessionId, docType) index instead of inserting a duplicate.
  await db
    .insert(schema.idCaptureDocuments)
    .values({
      sessionId,
      docType,
      blobUrl: meta.url, // satisfies the blob_url NOT NULL column
      blobPathname: meta.pathname,
      mimeType: meta.contentType,
      fileSizeBytes: meta.size,
    })
    .onConflictDoUpdate({
      target: [
        schema.idCaptureDocuments.sessionId,
        schema.idCaptureDocuments.docType,
      ],
      set: {
        blobUrl: meta.url,
        blobPathname: meta.pathname,
        mimeType: meta.contentType,
        fileSizeBytes: meta.size,
        uploadedAt: new Date(),
      },
    });

  // 5. Guarded D-16 flip (T-17-05): only awaiting_upload -> processing. A
  // terminal session can never be flipped back because the WHERE clause
  // requires the current status to be awaiting_upload.
  await db
    .update(schema.idCaptureSessions)
    .set({ status: "processing", updatedAt: new Date() })
    .where(
      and(
        eq(schema.idCaptureSessions.id, sessionId),
        eq(schema.idCaptureSessions.status, "awaiting_upload"),
      ),
    );

  // 6. Unique docType count (D-11), scoped to the required slots only
  // (Phase 21 ORD-01 count-scoping fix): this count feeds
  // documents/ack/route.ts's `result.count === DOCUMENT_SLOTS.length`
  // extraction-kickoff trigger. Without the `inArray` scope below, acking a
  // doctor_script document would push the distinct-docType count for the
  // session to 4 permanently — meaning `count === DOCUMENT_SLOTS.length`
  // (4 === 3) would never be true again, silently disabling the DL/insurance
  // extraction kickoff for any session that also has an order document.
  // DOCUMENT_SLOTS is already imported above — do not add a second import.
  // A retake still upserts the same docType, so it never double-counts.
  const [countRow] = await db
    .select({ count: countDistinct(schema.idCaptureDocuments.docType) })
    .from(schema.idCaptureDocuments)
    .where(
      and(
        eq(schema.idCaptureDocuments.sessionId, sessionId),
        inArray(schema.idCaptureDocuments.docType, DOCUMENT_SLOTS),
      ),
    );

  return { ok: true, count: Number(countRow?.count ?? 0) };
}

/**
 * EXTR-04 flag re-derivation for the status payload (19-02, D-12). The job
 * row persists extractedFields + confidence but not the flag list, so the
 * payload re-derives it with the shipped rule (field null, confidence
 * missing, or below threshold). Deliberately NOT imported from
 * extraction.ts — extraction.ts imports this module (getBlobUploadToken),
 * so a reverse import would create a module cycle.
 */
const EXTRACTION_FLAG_THRESHOLD = 0.7;

const EXTRACTED_FIELD_NAMES: FieldName[] = [
  "firstName",
  "lastName",
  "sex",
  "dob",
  "address",
  "state",
  "insCompany",
  "insMemberId",
];

function deriveFlaggedFields(
  fields: ExtractedIdFields | null,
  confidence: FieldConfidence | null,
): FieldName[] {
  if (!fields || !confidence) return EXTRACTED_FIELD_NAMES;
  return EXTRACTED_FIELD_NAMES.filter(
    (name) =>
      fields[name] === null ||
      typeof confidence[name] !== "number" ||
      (confidence[name] as number) < EXTRACTION_FLAG_THRESHOLD,
  );
}

/**
 * Maps the latest job row to the payload block (F-3 single-shot PII gate,
 * T-19-02-01): PII fields leave the service ONLY on a complete job;
 * errorMessage ONLY on failure; everything else stays null.
 */
function toExtractionJobStatusPayload(row: {
  status: string;
  model: string | null;
  extractedFields: unknown;
  confidence: unknown;
  errorMessage: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
}): ExtractionJobStatusPayload {
  const status = row.status as ExtractionJobStatusPayload["status"];
  if (status === "complete") {
    const extractedFields = row.extractedFields as ExtractedIdFields | null;
    const confidence = row.confidence as FieldConfidence | null;
    const flaggedFields = deriveFlaggedFields(extractedFields, confidence);
    return {
      status,
      outcome: flaggedFields.length > 0 ? "partial" : "success",
      model: row.model,
      extractedFields,
      flaggedFields,
      errorMessage: null,
      startedAt: row.startedAt,
      completedAt: row.completedAt,
    };
  }
  if (status === "failed") {
    return {
      status,
      outcome: "failure",
      model: row.model,
      extractedFields: null,
      flaggedFields: null,
      errorMessage: row.errorMessage,
      startedAt: row.startedAt,
      completedAt: row.completedAt,
    };
  }
  return {
    status,
    outcome: null,
    model: row.model,
    extractedFields: null,
    flaggedFields: null,
    errorMessage: null,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
  };
}

/**
 * Live progress read shared by both devices (D-14, extended D-12): the
 * session's raw status, its received documents, and the latest extraction
 * job (ORDER BY id DESC LIMIT 1 — retries create multiple rows; the payload
 * reflects the most recent attempt). `receivedAt` is the row's `uploadedAt`
 * as an ISO string. Safe-GET semantics — consumes nothing.
 */
export async function getSessionUploadStatus(
  sessionId: number,
): Promise<UploadStatusResult> {
  const [{ db }, schema] = await Promise.all([
    import("@/db"),
    import("@/db/schema"),
  ]);

  try {
    const [sessionRow] = await db
      .select()
      .from(schema.idCaptureSessions)
      .where(eq(schema.idCaptureSessions.id, sessionId))
      .limit(1);

    if (!sessionRow) {
      return {
        ok: false,
        code: "INTERNAL",
        message: "Session not found.",
      };
    }

    const [documents, latestJobRows] = await Promise.all([
      db
        .select()
        .from(schema.idCaptureDocuments)
        .where(eq(schema.idCaptureDocuments.sessionId, sessionId)),
      // Single lookup on the existing session_id index — no N+1.
      db
        .select()
        .from(schema.idCaptureExtractionJobs)
        .where(eq(schema.idCaptureExtractionJobs.sessionId, sessionId))
        .orderBy(desc(schema.idCaptureExtractionJobs.id))
        .limit(1),
    ]);

    const extractionJob = latestJobRows[0]
      ? toExtractionJobStatusPayload(latestJobRows[0])
      : null;

    return {
      ok: true,
      data: {
        status: sessionRow.status,
        // SYNC-04: server truth for the wizard's OTP gate after a refresh.
        // Boolean(), not `!== null`: an absent/undefined column would make
        // `!== null` report VERIFIED, opening the gate on missing data. This
        // flag must fail closed — only a real timestamp opens it.
        otpVerified: Boolean(sessionRow.otpVerifiedAt),
        documents: documents.map((doc) => ({
          docType: doc.docType as DocumentSlot,
          receivedAt: doc.uploadedAt.toISOString(),
        })),
        documentCount: documents.length,
        documentRequired: DOCUMENT_SLOTS.length,
        extractionJob,
      },
    };
  } catch {
    return {
      ok: false,
      code: "INTERNAL",
      message: "Couldn't load the upload status. Try again.",
    };
  }
}
