import { NextResponse } from "next/server";
import {
  runPrototypeExtraction,
  type InputImage,
} from "@/lib/id-capture/extraction";
import type { DocKind } from "@/lib/id-capture/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const ALLOWED_FIELD_NAMES = ["drivers_license", "insurance_card"] as const;
const ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/heic",
  "image/heif",
];
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

/**
 * Dev-gated multipart acceptance harness (EXTR-05 smoke path, D-01). With no
 * env flag, the harness is structurally dead in production: NODE_ENV is
 * unconditionally "production" on every Vercel deployment, so this 404
 * branch fires before any parsing or extraction work (RESEARCH OQ4).
 */
export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production") {
    return new NextResponse(null, { status: 404 });
  }

  const form = await request.formData().catch(() => null);
  if (!form) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Expected multipart form data.",
        },
      },
      { status: 422 },
    );
  }

  const images: InputImage[] = [];
  for (const fieldName of new Set(form.keys())) {
    if (
      !ALLOWED_FIELD_NAMES.includes(
        fieldName as (typeof ALLOWED_FIELD_NAMES)[number],
      )
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "VALIDATION_ERROR",
            message:
              "Only drivers_license and insurance_card files are accepted.",
          },
        },
        { status: 422 },
      );
    }

    for (const entry of form.getAll(fieldName)) {
      if (!(entry instanceof File)) {
        return NextResponse.json(
          {
            ok: false,
            error: {
              code: "VALIDATION_ERROR",
              message: "Each upload must be a file.",
            },
          },
          { status: 422 },
        );
      }

      if (entry.size > MAX_IMAGE_BYTES) {
        return NextResponse.json(
          {
            ok: false,
            error: {
              code: "FILE_TOO_LARGE",
              message: "Each image must be 10MB or smaller.",
            },
          },
          { status: 413 },
        );
      }

      if (!ALLOWED_MIME_TYPES.includes(entry.type)) {
        return NextResponse.json(
          {
            ok: false,
            error: {
              code: "VALIDATION_ERROR",
              message: "Unsupported file type.",
            },
          },
          { status: 422 },
        );
      }

      images.push({
        buffer: Buffer.from(await entry.arrayBuffer()),
        mediaType: entry.type,
        docKind: fieldName as DocKind,
      });
    }
  }

  if (images.length === 0) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "At least one image is required.",
        },
      },
      { status: 422 },
    );
  }

  const result = await runPrototypeExtraction(images);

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

// (port note) dev-gated harness route — see NODE_ENV gate below.
