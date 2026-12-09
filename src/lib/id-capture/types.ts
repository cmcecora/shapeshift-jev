/**
 * Shared types for the id-capture session/OTP substrate — single source of
 * truth for otp.ts, token.ts, session.ts, and the route handlers.
 */

export type OtpErrorCode =
  | "WRONG_CODE"
  | "EXPIRED_CODE"
  | "LOCKED_OUT"
  | "SEND_FAILED"
  | "VALIDATION_ERROR";

export type OtpResult =
  { ok: true } | { ok: false; code: OtpErrorCode; message: string };

export interface CaptureTokenPayload {
  sessionId: number;
  issuedAt: number;
  expiresAt: number;
  version: 1;
}

/**
 * QR handoff-token types (Phase 16 — D-01, D-02, D-03, D-07). A SEPARATE
 * credential from CaptureTokenPayload's HMAC session token — see
 * handoff.ts's header for why the two must never be conflated.
 */

/** The five mobile-page compositions (16-UI-SPEC.md's terminal states + READY). */
export type HandoffState =
  "READY" | "EXPIRED" | "TOKEN_CONSUMED" | "ALREADY_CANCELLED" | "INVALID";

export type HandoffIssueResult =
  | { ok: true; token: string; expiresAt: Date }
  | { ok: false; code: "NOT_ELIGIBLE" | "ALREADY_CONSUMED"; message: string };

export type HandoffRedeemResult =
  | { ok: true; sessionId: number; sessionExpiresAt: Date }
  | { ok: false; code: Exclude<HandoffState, "READY">; message: string };

/** QR-04's flagged-off SMS send path (D-05). */
export type SmsLinkResult =
  | { ok: true }
  | {
      ok: false;
      code: "DISABLED" | "NOT_ELIGIBLE" | "SEND_FAILED";
      message: string;
    };

/**
 * Extraction contract types (Phase 18) — shared by extraction.ts, heic.ts,
 * the Wave 3 route handlers, and the Phase 19/20 review wizard.
 */

/** The two supported card kinds the document gate accepts (EXTR-05), plus the
 * shapeshift-jev `doctor_script` supplementary image kind (locked decision
 * 2): the script image rides along in the same extraction call when present
 * but never participates in the card gate. */
export type DocKind = "drivers_license" | "insurance_card" | "doctors_script";

/** Model-emitted classification; "unrecognized" is rejected at code level. */
export type DocumentTypeVerdict = DocKind | "unrecognized";

/** The 11-field patient schema the wizard's `state.extracted` renders. */
export interface ExtractedIdFields {
  firstName: string | null;
  lastName: string | null;
  sex: string | null;
  dob: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  insCompany: string | null;
  insMemberId: string | null;
  insGroupNumber: string | null;
}

export type FieldName = keyof ExtractedIdFields;

/**
 * The patient record as the human APPROVED it (REVW-04).
 *
 * Stored separately from `id_capture_extraction_jobs.extracted_fields` on
 * purpose: that column is what the model read, this one is what a person
 * confirmed after reading it. Keeping both is the audit trail — collapsing them
 * would destroy the ability to tell a model error from a user correction.
 *
 * The address is structured here, not the extractor's single free-text line:
 * confirming drops the manual-address step, so this is the only record of a
 * deliverable address on the capture path.
 */
export type ConfirmedPatientFields = {
  firstName: string;
  lastName: string;
  sex: string;
  dob: string;
  address: {
    street: string;
    apt: string;
    city: string;
    state: string;
    zip: string;
  };
  insCompany: string;
  insMemberId: string;
};

/** Per-field legibility confidence (0-1); only fields actually read. */
export type FieldConfidence = Partial<Record<FieldName, number>>;

export type ExtractionErrorCode =
  "DOC_TYPE_REJECTED" | "UNREADABLE" | "SDK_ERROR" | "INTERNAL";

/**
 * The three genuine extraction outcomes (EXTR-03): an SDK error can never
 * produce fields — only a failure row carrying a code and message.
 */
export type ExtractionJobResult =
  | {
      outcome: "success";
      jobId: number;
      fields: ExtractedIdFields;
      confidence: FieldConfidence;
      flaggedFields: [];
    }
  | {
      outcome: "partial";
      jobId: number;
      fields: ExtractedIdFields;
      confidence: FieldConfidence;
      flaggedFields: FieldName[];
    }
  | {
      outcome: "failure";
      jobId: number;
      code: ExtractionErrorCode;
      message: string;
    };

/**
 * Upload contract types (Phase 17 — Mobile Upload & Storage, D-07/D-08/
 * D-11/D-14/D-16). Shared by upload.ts, the three upload routes, and the
 * capture UIs. Deliberately a NEW union — `OtpErrorCode` above is consumed
 * by state.ts and must never be widened (17-CONTEXT binding).
 */

/**
 * The three shipped upload slots (D-08) plus the optional `doctor_script`
 * image slot (shapeshift-jev port, locked decision 2 — image only, no PDF
 * backend); `dl_back` stays reserved. `doctor_script` has no dedicated
 * required-count constant of its own — `DOCUMENT_SLOTS` (in
 * upload-constants.ts) intentionally still lists only the original 3, so
 * every "required count" reader is unaffected by this type widening.
 */
export type DocumentSlot =
  "dl_front" | "insurance_front" | "insurance_back" | "doctor_script";

/** D-07's four per-file errors + the server-side codes (17-RESEARCH Pitfall 7). */
export type UploadErrorCode =
  | "FILE_TOO_LARGE"
  | "WRONG_TYPE"
  | "UPLOAD_FAILED"
  | "SESSION_EXPIRED"
  | "INVALID_DOC_TYPE"
  | "NOT_ELIGIBLE"
  | "INTERNAL";

/** upload-token issue (D-09): a pathname-scoped client token + the pathname it is bound to. */
export type UploadTokenResult =
  | { ok: true; clientToken: string; pathname: string }
  | {
      ok: false;
      code: "INVALID_DOC_TYPE" | "NOT_ELIGIBLE" | "INTERNAL";
      message: string;
    };

/** documents/ack (D-11): count = unique docTypes for the session (D-11). */
export type UploadAckResult =
  | { ok: true; count: number }
  | {
      ok: false;
      code: "INVALID_DOC_TYPE" | "NOT_ELIGIBLE" | "UPLOAD_FAILED" | "INTERNAL";
      message: string;
    };

/**
 * Latest extraction-job block in the extended status payload (19-02, D-12).
 * F-3 single-shot PII gate: extractedFields/flaggedFields are populated ONLY
 * when the job is complete; errorMessage ONLY on failure. The row stores
 * fields + confidence but not the flag list, so flaggedFields is re-derived
 * in the service with the shipped EXTR-04 rule.
 */
export type ExtractionJobStatusPayload = {
  status: "pending" | "processing" | "complete" | "failed";
  outcome: "success" | "partial" | "failure" | null;
  model: string | null;
  extractedFields: ExtractedIdFields | null;
  flaggedFields: FieldName[] | null;
  errorMessage: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
};

/** GET .../status payload (D-14, extended D-12): `receivedAt` = row `uploadedAt` ISO string. */
export type UploadStatusData = {
  status: string;
  documents: Array<{ docType: DocumentSlot; receivedAt: string }>;
  documentCount: number;
  documentRequired: number;
  extractionJob: ExtractionJobStatusPayload | null;
  /**
   * Server truth for "this session cleared OTP" (`otp_verified_at IS NOT NULL`).
   * deriveSyncNarrative never reads this — it exists so the wizard can restore
   * its OTP gate after a refresh (SYNC-04). The capture token is issued BEFORE
   * OTP (PhoneSubB needs it to POST the verify), so token presence must never
   * be taken to mean "verified"; only this flag may unlock the gate.
   * Optional and fail-closed: an absent value is treated as NOT verified, so a
   * stale or partial payload can never open the gate.
   */
  otpVerified?: boolean;
};

export type UploadStatusResult =
  | { ok: true; data: UploadStatusData }
  | { ok: false; code: "INTERNAL"; message: string };
