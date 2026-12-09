/**
 * ID-capture image preparation pipeline (Phase 18 — EXTR-02, D-06).
 *
 * HEIC/HEIF → JPEG transcode (WASM heic-convert) plus long-edge resize to
 * ≤1568px (sharp), pure buffer-in/buffer-out. The reference repo
 * (heicConversionService.ts:8,21-25) wrapped the same heicConvert call in
 * fs.readFileSync/writeFileSync/unlinkSync disk round-trips — dropped here
 * (D-04 defect; Vercel serverless has no persistent disk).
 *
 * Threats mitigated (see 18-02-PLAN.md threat register):
 *   T-18-03 Information Disclosure — emits zero log output; image bytes and
 *                                   PII never surface in logs
 *   T-18-06 Tampering              — ftyp magic-byte sniff ORed with MIME
 *                                   (never MIME-only); a non-HEIC buffer
 *                                   claiming image/heic rejects instead of
 *                                   being silently relabeled
 *
 * SECURITY GUARDRAIL: this module emits zero log output. Never add a logger
 * call here that surfaces image bytes, file names, or extracted data. The
 * acceptance criteria in 18-02-PLAN.md grep this file for any logging calls
 * and reject the build on a hit.
 */
import heicConvert from "heic-convert";
import sharp from "sharp";

/**
 * ISO-BMFF major brands that signal a HEIC/HEIF payload. The brand sits at
 * bytes 8-12 of the file, immediately after the 4-byte box size and the
 * 4-byte "ftyp" box type.
 */
const HEIC_FTYP_BRANDS = ["heic", "heix", "hevc", "hevx", "mif1"] as const;

/** Magic-byte sniff: true only for real ISO-BMFF HEIC/HEIF payloads. */
export function isHeic(buffer: Buffer): boolean {
  return (
    buffer.length > 12 &&
    (HEIC_FTYP_BRANDS as readonly string[]).includes(
      buffer.toString("ascii", 8, 12),
    )
  );
}

/**
 * Normalizes an uploaded image for the vision call: transcodes HEIC/HEIF to
 * JPEG when the magic bytes OR the declared MIME say so, applies EXIF
 * rotation, and resizes to a ≤1568px long edge without upscaling. A buffer
 * that claims to be HEIC but is not will fail the transcode — it is never
 * silently relabeled (T-18-06).
 */
export async function prepareImageForVision(
  buffer: Buffer,
  mimeType: string,
): Promise<Buffer> {
  const needsTranscode =
    isHeic(buffer) || mimeType === "image/heic" || mimeType === "image/heif";
  const jpegBuffer = needsTranscode
    ? Buffer.from(await heicConvert({ buffer, format: "JPEG", quality: 0.9 }))
    : buffer;

  return sharp(jpegBuffer)
    .rotate()
    .resize({
      width: 1568,
      height: 1568,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: 90 })
    .toBuffer();
}
