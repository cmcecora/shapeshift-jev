import { NextResponse } from "next/server";
import { runPrototypeExtraction, type InputImage } from "@/lib/id-capture/extraction";
import { checkInProcessLimit } from "@/lib/id-capture/rate-limit";

export const runtime = "nodejs";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/bmp", "image/webp", "image/heic", "image/heif"];

/**
 * One-shot insurance-card read for the standalone InsuranceCard intent:
 * a single image in, the extracted insurance fields out. No session, no
 * storage — the image is only held in memory for the vision call.
 */
export async function POST(request: Request) {
  // Paid vision call behind an unauthenticated form: modest in-process cap.
  const limit = checkInProcessLimit("extract-insurance-card", 30, 60);
  if (!limit.ok) {
    return NextResponse.json(
      { ok: false, error: { code: "RATE_LIMITED", message: "Too many attempts. Try again shortly." } },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  const form = await request.formData().catch(() => null);
  const entry = form?.get("card");
  if (!(entry instanceof File)) {
    return NextResponse.json({ ok: false, error: { code: "VALIDATION_ERROR", message: "Expected a card image." } }, { status: 422 });
  }
  if (entry.size > MAX_IMAGE_BYTES) {
    return NextResponse.json({ ok: false, error: { code: "FILE_TOO_LARGE", message: "Each image must be 10MB or smaller." } }, { status: 413 });
  }
  if (!ALLOWED_MIME_TYPES.includes(entry.type)) {
    return NextResponse.json({ ok: false, error: { code: "VALIDATION_ERROR", message: "Unsupported file type." } }, { status: 422 });
  }

  const images: InputImage[] = [
    { buffer: Buffer.from(await entry.arrayBuffer()), mediaType: entry.type, docKind: "insurance_card" },
  ];

  const result = await runPrototypeExtraction(images);

  if (result.outcome === "failure") {
    const status = result.code === "DOC_TYPE_REJECTED" || result.code === "UNREADABLE" ? 422 : 502;
    return NextResponse.json({ ok: false, error: { code: result.code, message: result.message } }, { status });
  }

  const f = result.fields;
  // The answer carries the card holder's details: never let a browser or proxy cache it.
  return NextResponse.json({
    ok: true,
    data: {
      insCompany: f.insCompany ?? "",
      insMemberId: f.insMemberId ?? "",
      insGroupNumber: f.insGroupNumber ?? "",
      holderFirstName: f.firstName ?? "",
      holderLastName: f.lastName ?? "",
      flaggedFields: result.flaggedFields,
    },
  }, { headers: { "Cache-Control": "no-store" } });
}
