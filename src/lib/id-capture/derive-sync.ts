/**
 * N-01 narration derivation (SYNC-02, plan 19-02) — the pure mapping from
 * the extended status payload to the desktop waiting panel's lines. PURE
 * and client-safe: imports types only (no db access, no fetch, no clock),
 * so the panel renders exactly what the table tests pin. This module is
 * the single source of copy (T-19-02-04): the strings are character-exact
 * per the 19-UI-SPEC Copywriting Contract — three-period ellipsis `...`
 * never `…`, em dash `—`.
 */
import type { UploadStatusData } from "./types";

export type SyncNarrative = {
  statusRow: string | null;
  dotSuccess: boolean;
  narration: string | null;
  failure: { code: string; message: string; retryable: boolean } | null;
  advance: boolean;
  terminal: boolean;
};

const STATUS_ROW_WAITING = "Waiting for documents...";
const STATUS_ROW_ALL_RECEIVED = (n: number) => `All ${n} documents received`;
const STATUS_ROW_PROGRESS = (n: number, required: number) =>
  `${n} of ${required} documents received`;
const NARRATION_EXTRACTING = "Photos received — extracting your details...";
const NARRATION_READY = "Your details are ready to review.";

/**
 * N-04 failure-code mapping: the job payload carries only the verbatim
 * errorMessage (the extraction.ts ERROR_MESSAGES strings), so the code is
 * re-derived by exact message match. retryable is false ONLY for
 * DOC_TYPE_REJECTED (the impossible-retry rule, 16-UI-SPEC N-11).
 */
const FAILURE_CODE_BY_MESSAGE: Record<string, string> = {
  "The uploaded image doesn't match the expected document type.":
    "DOC_TYPE_REJECTED",
  "Couldn't read the extraction result. Try again.": "UNREADABLE",
  "The extraction service is unavailable. Try again.": "SDK_ERROR",
  "Something went wrong during extraction. Try again.": "INTERNAL",
};

function failureCodeFromMessage(message: string | null): string {
  if (message !== null && FAILURE_CODE_BY_MESSAGE[message]) {
    return FAILURE_CODE_BY_MESSAGE[message];
  }
  return "INTERNAL";
}

function row1Fallback(): SyncNarrative {
  return {
    statusRow: STATUS_ROW_WAITING,
    dotSuccess: false,
    narration: null,
    failure: null,
    advance: false,
    terminal: false,
  };
}

/**
 * Maps (session status, document count, latest extraction job) → the
 * panel's lines per N-01 rows 1-10. Deterministic and total: any
 * unknown/unreachable combination returns the row-1 fallback, never throws.
 */
export function deriveSyncNarrative(payload: UploadStatusData): SyncNarrative {
  const { status, documentCount, documentRequired, extractionJob } = payload;
  const active = status === "awaiting_upload" || status === "processing";
  const allReceived = documentCount >= documentRequired;

  // Rows 7-9: terminal sessions render inherited chrome, never lines.
  if (
    status === "expired" ||
    status === "abandoned_for_manual" ||
    status === "confirmed"
  ) {
    return {
      statusRow: null,
      dotSuccess: false,
      narration: null,
      failure: null,
      advance: false,
      terminal: true,
    };
  }

  // Row 5: review advances regardless of job state (19-02 resolution).
  if (status === "review") {
    return {
      statusRow: null,
      dotSuccess: false,
      narration: NARRATION_READY,
      failure: null,
      advance: true,
      terminal: true,
    };
  }

  if (!active) {
    // Row 10: any unknown/unreachable combination — deterministic row-1
    // fallback, never throws.
    return row1Fallback();
  }

  if (allReceived) {
    // Row 6: failed job — keep the status row, render the failure block.
    if (extractionJob?.status === "failed") {
      const code = failureCodeFromMessage(extractionJob.errorMessage);
      return {
        statusRow: STATUS_ROW_ALL_RECEIVED(documentRequired),
        dotSuccess: true,
        narration: null,
        failure: {
          code,
          message: extractionJob.errorMessage ?? "",
          retryable: code !== "DOC_TYPE_REJECTED",
        },
        advance: false,
        terminal: true,
      };
    }
    // Row 4: complete job — ready to review once the session flip lands.
    if (extractionJob?.status === "complete") {
      return {
        statusRow: STATUS_ROW_ALL_RECEIVED(documentRequired),
        dotSuccess: true,
        narration: NARRATION_READY,
        failure: null,
        advance: false,
        terminal: false,
      };
    }
    // Row 3: pending/processing/null job — incl. the no-job-row race
    // (the kickoff inserts the row moments after the 3rd ack commits).
    return {
      statusRow: STATUS_ROW_ALL_RECEIVED(documentRequired),
      dotSuccess: true,
      narration: NARRATION_EXTRACTING,
      failure: null,
      advance: false,
      terminal: false,
    };
  }

  // Row 1: 0 docs.
  if (documentCount === 0) {
    return {
      statusRow: STATUS_ROW_WAITING,
      dotSuccess: false,
      narration: null,
      failure: null,
      advance: false,
      terminal: false,
    };
  }

  // Row 2: 1-2 docs.
  return {
    statusRow: STATUS_ROW_PROGRESS(documentCount, documentRequired),
    dotSuccess: false,
    narration: null,
    failure: null,
    advance: false,
    terminal: false,
  };
}
