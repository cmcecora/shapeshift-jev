import { NextResponse } from "next/server";

import { confirmSession } from "@/lib/id-capture/handoff";
import { verifyCaptureToken } from "@/lib/id-capture/token";
import type { ConfirmedPatientFields } from "@/lib/id-capture/types";

export const runtime = "nodejs";

type ConfirmRouteContext = {
  params: Promise<{ token: string }>;
};

/**
 * REVW-04 — persist the patient record the user approved on the review screen.
 *
 * SECURITY GUARDRAIL: this route emits zero log output, and never add a logger.
 * The request body is a complete identity: name, date of birth, home address,
 * insurance carrier and member ID. It must not reach a log line, an error
 * message, or an echoed response.
 *
 * IDOR pin: `sessionId` comes ONLY from the verified HMAC token. The body is
 * never trusted for identity — a client holding a valid token for its own
 * session cannot name someone else's.
 */

const MAX_FIELD_LENGTH = 200;

const TOP_LEVEL_KEYS = [
  "firstName",
  "lastName",
  "sex",
  "dob",
  "address",
  "insCompany",
  "insMemberId",
] as const;

const ADDRESS_KEYS = ["street", "apt", "city", "state", "zip"] as const;

function isCappedString(value: unknown): value is string {
  return typeof value === "string" && value.length <= MAX_FIELD_LENGTH;
}

/**
 * Strict allowlist, not a coercion.
 *
 * The parsed body lands in a jsonb column, so anything not explicitly refused is
 * something an attacker holding a valid capture token could write into the
 * database. The exact-key-count check is what refuses extras — including a
 * JSON-parsed `__proto__`, which `hasOwnProperty` alone would miss.
 *
 * Reject, never repair: silently dropping unknown keys would let a malformed
 * client believe it had saved something it had not.
 */
function parseConfirmedFields(body: unknown): ConfirmedPatientFields | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return null;
  }
  const record = body as Record<string, unknown>;
  if (Object.keys(record).length !== TOP_LEVEL_KEYS.length) return null;

  for (const key of TOP_LEVEL_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) return null;
  }

  const address = record.address;
  if (
    typeof address !== "object" ||
    address === null ||
    Array.isArray(address)
  ) {
    return null;
  }
  const addressRecord = address as Record<string, unknown>;
  if (Object.keys(addressRecord).length !== ADDRESS_KEYS.length) return null;

  for (const key of ADDRESS_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(addressRecord, key)) return null;
    if (!isCappedString(addressRecord[key])) return null;
  }

  for (const key of TOP_LEVEL_KEYS) {
    if (key === "address") continue;
    if (!isCappedString(record[key])) return null;
  }

  return {
    firstName: record.firstName as string,
    lastName: record.lastName as string,
    sex: record.sex as string,
    dob: record.dob as string,
    address: {
      street: addressRecord.street as string,
      apt: addressRecord.apt as string,
      city: addressRecord.city as string,
      state: addressRecord.state as string,
      zip: addressRecord.zip as string,
    },
    insCompany: record.insCompany as string,
    insMemberId: record.insMemberId as string,
  };
}

export async function POST(request: Request, context: ConfirmRouteContext) {
  const { token } = await context.params;

  let payload;
  try {
    payload = verifyCaptureToken(token);
  } catch {
    // Misconfigured secret, not an invalid token — distinct from the 401 below.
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

  // Body parsed only AFTER token verification (the four-phase route order).
  const body = await request.json().catch(() => null);
  const fields = parseConfirmedFields(body);
  if (!fields) {
    // Generic message on purpose: never echo any submitted value back, not even
    // to say which field was wrong.
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Could not save your information. Please try again.",
        },
      },
      { status: 422 },
    );
  }

  try {
    const { already } = await confirmSession(payload.sessionId, fields);
    return NextResponse.json(
      { ok: true, data: { already } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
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
}
