/**
 * Shared upload contracts for Phase 17 (Mobile Upload & Storage — D-07,
 * D-08, D-10, N-06, N-07).
 *
 * This is the ONE shared source for the 10MB file-size constant and the four
 * D-07 error-copy strings (N-07 / 17-RESEARCH Pitfall 7): the client
 * preflight, the Blob client-token constraints (`maximumSizeInBytes`,
 * `allowedContentTypes`), and the UI error copy all read from here, so they
 * change together. `checkClientFile` mirrors the server-side guard — the
 * Blob CDN enforces the same limit via the token (T-17-06).
 *
 * SECURITY GUARDRAIL: this module emits zero log output — upload sizes and
 * error codes never need logging, and the copy strings are not credentials.
 */
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

// D-08: the three shipped upload slots. `dl_back` exists in the schema but
// stays reserved this phase (17-CONTEXT deferred note) — deliberately absent
// here so the allowlist rejects it (T-17-03).
export const DOCUMENT_SLOTS = [
  "dl_front",
  "insurance_front",
  "insurance_back",
] as const;

// shapeshift-jev port (locked decision 2): the optional Dr. Script
// (doctor's order) IMAGE slot. ALL_UPLOAD_SLOTS is for "is this a value we
// accept" checks only (token-issue/ack allowlist) — DOCUMENT_SLOTS remains
// the required-count source of truth (extraction kickoff gate, upload.ts
// documentRequired) — never widen DOCUMENT_SLOTS itself.
//
// Image-only by design: the doctor's-order PDF verification backend
// (unpdf/pdfjs/canvas) is deliberately NOT ported, so there is no
// checkClientOrderFile / ORDER_WRONG_TYPE_MESSAGE here — checkClientFile's
// image/* gate covers this slot.
export const SCRIPT_SLOT = "doctor_script" as const;
export const ALL_UPLOAD_SLOTS = [...DOCUMENT_SLOTS, SCRIPT_SLOT] as const;

// D-07 / N-07: the four distinct per-file error strings, EXACT copy as
// locked in 17-UI-SPEC.md (em dash —, three-period ellipsis ... never …).
export const FILE_TOO_LARGE_MESSAGE = "That photo is too large — 10 MB max.";
export const WRONG_TYPE_MESSAGE =
  "That file isn't a photo — choose a JPG, PNG, or HEIC.";
export const UPLOAD_FAILED_MESSAGE =
  "Couldn't upload the photo — check your connection and try again.";
export const SESSION_EXPIRED_MESSAGE =
  "Your session expired — refresh this page, or get a new code on your computer.";
/**
 * Client-side HEIC detection (N-06): true when the MIME is `image/heic` or
 * `image/heif`, OR the filename extension is `.heic`/`.heif`
 * (case-insensitive). Deliberately no magic-byte sniffing — this is
 * client-side display logic only; the server-side `isHeic()` in heic.ts is
 * Phase 18's and must not be touched. A `.heic`-suffixed JPEG (Safari 17
 * relabel bug) is treated as HEIC, which is harmless per 17-RESEARCH
 * Pitfall 1 — the bytes upload anyway and Phase 18's sniff decides the
 * truth.
 */
export function isHeicFile(file: { type: string; name: string }): boolean {
  const mime = file.type.toLowerCase();
  if (mime === "image/heic" || mime === "image/heif") return true;
  const lowerName = file.name.toLowerCase();
  return lowerName.endsWith(".heic") || lowerName.endsWith(".heif");
}

// Extension → MIME map for pickers that hand over files with NO usable
// `File.type` ("" or application/octet-stream — common on iOS Files/library
// picks and some Android pickers). The browser normally infers `image/jpeg`
// for .jpg, but when it can't, the preflight and the store-side
// `allowedContentTypes: ["image/*"]` token constraint would both reject a
// perfectly valid photo. This map lets the client normalize such files
// before the PUT (regression found in post-ship testing 2026-08-13).
const EXTENSION_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  heic: "image/heic",
  heif: "image/heif",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  bmp: "image/bmp",
  tif: "image/tiff",
  tiff: "image/tiff",
};

/** Case-insensitive extension → MIME lookup; null when not a known image. */
export function imageMimeFromName(name: string): string | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  return EXTENSION_TO_MIME[ext] ?? null;
}

// Non-standard image MIMEs reported by real pickers. Samsung/One UI gallery
// famously reports image/jpg for JPEGs; image/pjpeg and image/x-png come from
// older Android pickers. These pass the client preflight (they start with
// image/) but FAIL the store-side allowedContentTypes ["image/*"] token
// constraint, so the PUT must carry the canonical MIME.
const NON_CANONICAL_IMAGE_MIMES: Record<string, string> = {
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
  "image/x-pjpeg": "image/jpeg",
  "image/x-png": "image/png",
};

/**
 * Canonical IANA MIME for a picker-reported image type. Returns the input
 * (lowercased) when it is already canonical (`image/jpeg`, `image/png`,
 * `image/heic`, `image/webp`, …), the canonical form for known non-standard
 * image types, and null for anything that is not an image.
 */
export function canonicalImageMime(type: string): string | null {
  const t = type.toLowerCase();
  if (NON_CANONICAL_IMAGE_MIMES[t]) {
    return NON_CANONICAL_IMAGE_MIMES[t];
  }
  if (/^image\/[a-z0-9.+-]+$/.test(t)) {
    return t;
  }
  return null;
}

/** True when the browser gave no usable MIME for the picked file. */
export function hasUnknownMime(type: string): boolean {
  const mime = type.toLowerCase();
  return mime === "" || mime === "application/octet-stream";
}

/**
 * Magic-byte sniffing for files whose picker gave no usable MIME AND whose
 * name has no recognized image extension (the Android SAF/cloud-picker
 * pathology: bytes are a photo, metadata is not). Reads the first 12 bytes
 * and matches the standard signatures. Returns the canonical MIME or null.
 * Server-side truth remains Phase 18's isHeic(); this is client-side
 * transport enabling only — a false positive here costs nothing (the bytes
 * still go through the store's own gates and Phase 18's re-sniff).
 */
async function readHeaderBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === "function") {
    return new Uint8Array(await blob.arrayBuffer());
  }
  // jsdom < 26 lacks Blob.arrayBuffer — FileReader fallback (also older
  // browser-safe). The RTL suite depends on this branch.
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

export async function sniffImageMime(file: {
  slice: (start: number, end: number) => Blob;
}): Promise<string | null> {
  const header = await readHeaderBytes(file.slice(0, 12));
  const has = (prefix: number[]) => prefix.every((b, i) => header[i] === b);

  if (has([0xff, 0xd8, 0xff])) return "image/jpeg"; // JPEG
  if (has([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png"; // PNG
  if (has([0x47, 0x49, 0x46, 0x38])) return "image/gif"; // GIF87a/GIF89a
  if (has([0x42, 0x4d])) return "image/bmp"; // BMP
  // ISO BMFF: bytes 4-7 = "ftyp" (HEIC/HEIF/AVIF family; bytes 0-3 are the
  // box size, not a fixed value)
  if (
    header[4] === 0x66 &&
    header[5] === 0x74 &&
    header[6] === 0x79 &&
    header[7] === 0x70
  ) {
    return "image/heic";
  }
  // RIFF....WEBP
  if (
    has([0x52, 0x49, 0x46, 0x46]) &&
    header[8] === 0x57 &&
    header[9] === 0x45 &&
    header[10] === 0x42 &&
    header[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

/**
 * Client preflight (N-07): rejects before any bytes move. Size > 10MB →
 * FILE_TOO_LARGE; a KNOWN non-image MIME → WRONG_TYPE. Unknown MIMEs ("",
 * application/octet-stream) pass — their bytes are the only remaining
 * signal, and `sniffImageMime` (async, run in handleFile before any token or
 * byte moves) is the gate for those. Accepts ALL `image/*` including
 * `image/heic` — HEIC must never be rejected here (UPLD-02, 17-RESEARCH
 * Pitfall 1).
 */
export function checkClientFile(file: {
  size: number;
  type: string;
  name?: string;
}): { ok: true } | { ok: false; code: "FILE_TOO_LARGE" | "WRONG_TYPE" } {
  if (file.size > MAX_DOCUMENT_BYTES) {
    return { ok: false, code: "FILE_TOO_LARGE" };
  }
  if (file.type.toLowerCase().startsWith("image/")) {
    return { ok: true };
  }
  if (hasUnknownMime(file.type)) {
    // Defer to the magic-byte sniff — the extension is only a hint here.
    return { ok: true };
  }
  return { ok: false, code: "WRONG_TYPE" };
}
