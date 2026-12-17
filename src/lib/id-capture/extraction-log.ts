import type { ExtractionErrorCode } from "./types";

/**
 * One line per failed extraction so setup problems (a missing AWS setting, a 403 from
 * Bedrock) are visible in the server output: the error class, HTTP status and, for our own
 * config errors, the missing variable's name. Never an upstream error's message, a request
 * or response body, image bytes or extracted values (T-18-03).
 */
export function describeExtractionFailure(code: ExtractionErrorCode, err: unknown): string {
  const name = err instanceof Error ? err.name : typeof err;
  const status =
    typeof err === "object" && err !== null && "status" in err ? ` status=${Number((err as { status: unknown }).status)}` : "";
  const config =
    err instanceof Error && /^[A-Z_]+ (not configured|must be [a-z ]+)$/.test(err.message) ? ` config="${err.message}"` : "";
  return `[extraction] failed code=${code} error=${name}${status}${config}`;
}

export function logExtractionFailure(code: ExtractionErrorCode, err: unknown): void {
  console.warn(describeExtractionFailure(code, err));
}
