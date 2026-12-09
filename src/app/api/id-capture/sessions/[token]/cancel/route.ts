import { NextResponse } from "next/server";

import { cancelSessionForManual } from "@/lib/id-capture/handoff";
import { verifyCaptureToken } from "@/lib/id-capture/token";

export const runtime = "nodejs";

type CancelRouteContext = {
  params: Promise<{ token: string }>;
};

export async function POST(request: Request, context: CancelRouteContext) {
  const { token } = await context.params;

  let payload;
  try {
    payload = verifyCaptureToken(token);
  } catch {
    // See handoff/route.ts's identical catch: distinct from the 401 below,
    // this is a server misconfiguration (missing/short
    // ID_CAPTURE_SESSION_SECRET), not an invalid/expired token.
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

  // QR-02: skip-to-manual is already the user's explicit choice -- this
  // endpoint deliberately requires no extra acknowledgment step before
  // acting (see 16-UI-SPEC.md's destructive-action policy for this
  // control; a documented divergence from
  // api/admin/entities/[entityType]/[id]/route.ts's
  // require-a-flag-in-the-body precedent). The escape hatch must never be
  // blockable, and the outcome routes into four complete manual-entry
  // steps rather than being a genuine loss.
  const result = await cancelSessionForManual(payload.sessionId);

  if (!result.ok) {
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

  return NextResponse.json({ ok: true });
}
