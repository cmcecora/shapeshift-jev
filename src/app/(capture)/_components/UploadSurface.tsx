"use client";

import * as React from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileText,
  Images,
  ShieldCheck,
} from "lucide-react";
import {
  BlobClientTokenExpiredError,
  BlobContentTypeNotAllowedError,
  BlobFileTooLargeError,
  BlobPathnameMismatchError,
} from "@vercel/blob";
import { put } from "@vercel/blob/client";

import { ExtractedMirror } from "@/app/(capture)/_components/ExtractedMirror";
import {
  CancelledPanel,
  CompletedPanel,
} from "@/app/(capture)/_components/TerminalStates";
import type { ExtractionJobStatusPayload } from "@/lib/id-capture/types";
import {
  ALL_UPLOAD_SLOTS,
  DOCUMENT_SLOTS,
  FILE_TOO_LARGE_MESSAGE,
  SESSION_EXPIRED_MESSAGE,
  UPLOAD_FAILED_MESSAGE,
  WRONG_TYPE_MESSAGE,
  canonicalImageMime,
  checkClientFile,
  hasUnknownMime,
  imageMimeFromName,
  isHeicFile,
  sniffImageMime,
} from "@/lib/id-capture/upload-constants";
import type { DocumentSlot } from "@/lib/id-capture/types";

/**
 * The first (and only) client component in the (capture) tree (17-UI-SPEC
 * N-10): stacked slot cards, each a single whole-card tap target that
 * opens a two-option bottom drawer (camera / gallery — N-04 revised),
 * client preflight before any bytes move (N-07), browser-direct
 * put() with progress (D-09), the D-07 per-file states with exact copy, HEIC
 * received cards (N-06), the "N of 3" progress line (N-08), and the
 * visibility-gated 2.5s status poll that swaps the page to CancelledPanel
 * when the session is abandoned (N-10).
 *
 * shapeshift-jev port (locked decision 2): FOUR cards — the 3 required slots
 * plus an OPTIONAL Dr. Script (doctor's order) IMAGE card. The 3 required
 * slots alone gate the extraction kickoff and the "N of 3" count; the script
 * card is image-only (no PDF backend).
 *
 * SECURITY GUARDRAIL: this component emits zero console output (T-17-15) —
 * file names appear only in the on-screen meta, thumbnails are local object
 * URLs, and no PII is ever logged.
 */

type ClientUploadErrorCode =
  "FILE_TOO_LARGE" | "WRONG_TYPE" | "UPLOAD_FAILED" | "SESSION_EXPIRED";

type SlotPhase =
  | { kind: "idle" }
  | { kind: "uploading"; progress: number; fileName: string }
  | {
      kind: "success";
      fileName: string;
      size: number;
      isHeic: boolean;
      objectUrl: string | null;
    }
  | { kind: "error"; code: ClientUploadErrorCode; detail?: string };

// shapeshift-jev port (locked decision 2): the map widens to all four slots.
// The 3 required slots still drive the count/kickoff logic; the script card
// is optional and image-only.
type SlotMap = Record<DocumentSlot, SlotPhase>;

const CARD_HEADERS: Record<DocumentSlot, string> = {
  dl_front: "Driver's License — Front",
  insurance_front: "Insurance Card — Front",
  insurance_back: "Insurance Card — Back",
  doctor_script: "Dr. Script — Optional",
};

// Display split of CARD_HEADERS: the document name is the card's big word,
// the side rides above it as a small uppercase tag. CARD_HEADERS stays the
// accessible-name string so labels and tests keep one canonical form.
const CARD_TITLES: Record<DocumentSlot, { title: string; side: string }> = {
  dl_front: { title: "Driver's License", side: "Front" },
  insurance_front: { title: "Insurance Card", side: "Front" },
  insurance_back: { title: "Insurance Card", side: "Back" },
  doctor_script: { title: "Doctor's Script", side: "Optional" },
};

// D-07 / N-07: the four distinct error strings, imported (never duplicated)
// from the one shared constants module so copy and constant change together.
const ERROR_MESSAGES: Record<ClientUploadErrorCode, string> = {
  FILE_TOO_LARGE: FILE_TOO_LARGE_MESSAGE,
  WRONG_TYPE: WRONG_TYPE_MESSAGE,
  UPLOAD_FAILED: UPLOAD_FAILED_MESSAGE,
  SESSION_EXPIRED: SESSION_EXPIRED_MESSAGE,
};

const POLL_INTERVAL_MS = 2500;

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function SlotCard({
  docType,
  phase,
  drawerOpen,
  onOpenDrawer,
  onCloseDrawer,
  onFile,
}: {
  // shapeshift-jev port: SlotCard renders all four slots now (the script
  // card included), so its docType is the full DocumentSlot union.
  docType: DocumentSlot;
  phase: SlotPhase;
  drawerOpen: boolean;
  onOpenDrawer: () => void;
  onCloseDrawer: () => void;
  onFile: (docType: DocumentSlot, file: File) => void;
}) {
  const cameraInputRef = React.useRef<HTMLInputElement>(null);
  const libraryInputRef = React.useRef<HTMLInputElement>(null);
  const cameraTileRef = React.useRef<HTMLButtonElement>(null);
  const header = CARD_HEADERS[docType];
  const { title, side } = CARD_TITLES[docType];

  // Drawer a11y: focus lands on the first option on open, Escape dismisses;
  // the backdrop handles pointer dismissal.
  React.useEffect(() => {
    if (!drawerOpen) return;
    cameraTileRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseDrawer();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [drawerOpen, onCloseDrawer]);

  // The input .click() runs first, inside the same user gesture as the tile
  // tap (iOS Safari requirement), then the drawer closes.
  const pickCamera = () => {
    cameraInputRef.current?.click();
    onCloseDrawer();
  };
  const pickLibrary = () => {
    libraryInputRef.current?.click();
    onCloseDrawer();
  };

  const isSuccess = phase.kind === "success";
  const isError = phase.kind === "error";
  const hasPhotoBackground =
    isSuccess && !phase.isHeic && phase.objectUrl !== null;

  // N-03: idle and uploading share the dashed ink/40 border (never /20 —
  // the 3:1 non-text contrast trap documented in 17-UI-SPEC Color). An open
  // drawer colors its card solid accent so the active card is unmistakable.
  const borderClass =
    drawerOpen || isSuccess
      ? "border-capture-accent"
      : isError
        ? "border-capture-error"
        : "border-dashed border-capture-ink/40";

  return (
    <div
      role="group"
      aria-label={header}
      className={`relative flex max-h-60 min-h-0 flex-1 flex-col overflow-hidden rounded-[10px] border-2 bg-capture-card p-[clamp(0.5rem,1.5dvh,1rem)] transition-colors duration-150 ease-out motion-reduce:transition-none focus-within:border-capture-accent ${borderClass}`}
    >
      {/* Success turns the photo itself into the card's background. The
          object URL is the full-resolution capture, so object-cover only
          ever downscales (never upscales/blurs); reduced opacity over the
          dark card keeps the overlaid words readable. HEIC gets no preview
          (N-06) — the FileText mark below carries "received" instead. */}
      {hasPhotoBackground ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={phase.objectUrl ?? undefined}
          alt=""
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-40"
        />
      ) : null}
      {drawerOpen ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-capture-accent/10"
        />
      ) : null}

      {/* Flex-distributed interior: the three cards are equal flex-1
          children of the stack, so each card's height is (remaining
          viewport)/3, computed by the browser — no viewport-math constants,
          and height never depends on content, so a card changing phase
          cannot move the cards below it. Inner type/icons are dvh clamps
          that compress fluidly with the share. */}
      <div className="relative flex min-h-0 flex-1 flex-col">
        {/* N-04 (revised): ONE tap target — the whole card. Tapping colors
            the card and opens the bottom drawer with the camera/gallery
            choice; while uploading the card is inert. Success and error
            keep the Retake accessible name. */}
        {phase.kind !== "uploading" ? (
          <button
            type="button"
            aria-label={
              phase.kind === "idle"
                ? `Add a photo — ${header}`
                : `Retake — ${header}`
            }
            className="absolute inset-0 z-10 h-full w-full rounded-[6px] outline-none hover:bg-capture-ink/5"
            onClick={onOpenDrawer}
          />
        ) : null}

        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-[clamp(0.125rem,0.6dvh,0.375rem)] text-center">
          {phase.kind === "success" ? (
            phase.isHeic ? (
              <FileText
                aria-hidden="true"
                className="h-[clamp(1.25rem,3dvh,1.5rem)] w-[clamp(1.25rem,3dvh,1.5rem)] text-capture-ink-muted"
              />
            ) : (
              <CheckCircle2
                aria-hidden="true"
                className="h-[clamp(1.25rem,3dvh,1.5rem)] w-[clamp(1.25rem,3dvh,1.5rem)] text-capture-accent drop-shadow-sm"
              />
            )
          ) : null}
          {isError ? (
            <AlertTriangle
              aria-hidden="true"
              className="h-[clamp(1.25rem,3dvh,1.5rem)] w-[clamp(1.25rem,3dvh,1.5rem)] text-capture-error"
            />
          ) : null}

          {/* The big words: document name dominant, side as an uppercase
              tag above it, both over the photo when one is set. */}
          <span className="text-[clamp(0.625rem,1.6dvh,0.75rem)] font-semibold uppercase tracking-[0.18em] text-capture-ink-muted drop-shadow-sm">
            {side}
          </span>
          <span
            className={`${
              phase.kind === "idle" || isSuccess
                ? "text-[clamp(1.25rem,3.4dvh,1.625rem)]"
                : "text-[clamp(1rem,2.4dvh,1.125rem)]"
            } font-bold leading-tight text-capture-ink drop-shadow-sm`}
          >
            {title}
          </span>

          {phase.kind === "idle" ? (
            <span className="text-[clamp(0.75rem,1.9dvh,0.875rem)] text-capture-ink-muted">
              Tap to add a photo
            </span>
          ) : null}

          {phase.kind === "uploading" ? (
            <div className="w-full max-w-56">
              {/* N-05: determinate bar only — no spinner. Amber = expected. */}
              <p className="text-[clamp(0.75rem,1.9dvh,0.875rem)] text-capture-ink-muted">
                Uploading...{" "}
                <span className="font-semibold text-capture-warning">
                  {phase.progress}%
                </span>
              </p>
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={phase.progress}
                className="mt-2 h-1 w-full rounded-full bg-capture-ink/10"
              >
                <div
                  className="h-1 rounded-full bg-capture-warning transition-[width] duration-150 ease-out motion-reduce:transition-none"
                  style={{ width: `${phase.progress}%` }}
                />
              </div>
            </div>
          ) : null}

          {phase.kind === "success" ? (
            <>
              {/* line-clamp-1 bounds the one variable-height element (an
                  unclamped iOS filename can wrap 4+ lines); the matcher
                  contract is the <p>'s full textContent, which CSS clamping
                  never truncates. */}
              <p className="line-clamp-1 max-w-full break-all px-2 text-[clamp(0.7rem,1.8dvh,0.8125rem)] drop-shadow-sm">
                <span className="text-capture-ink">{phase.fileName}</span>
                {" — "}
                <span className="text-capture-ink-muted">
                  {formatBytes(phase.size)}
                </span>
              </p>
              <span className="text-[clamp(0.7rem,1.8dvh,0.8125rem)] font-semibold text-capture-ink-muted drop-shadow-sm">
                Tap to retake
              </span>
            </>
          ) : null}

          {isError ? (
            <>
              <p
                role="alert"
                className="line-clamp-2 px-2 text-[clamp(0.75rem,1.9dvh,0.875rem)] leading-snug text-capture-error"
              >
                {ERROR_MESSAGES[phase.code]}
                {phase.detail ? ` (${phase.detail})` : null}
              </p>
              <span className="text-[clamp(0.7rem,1.8dvh,0.8125rem)] font-semibold text-capture-ink-muted">
                Tap to try again
              </span>
            </>
          ) : null}
        </div>
      </div>

      {drawerOpen ? (
        <>
          <div
            aria-hidden="true"
            className="fixed inset-0 z-40 animate-[capture-fade-in_150ms_ease-out] bg-black/60 motion-reduce:animate-none"
            onClick={onCloseDrawer}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Add a photo — ${header}`}
            className="fixed inset-x-0 bottom-0 z-50 mx-auto max-w-md animate-[capture-sheet-in_200ms_ease-out] rounded-t-2xl border-t border-capture-ink/10 bg-capture-card px-4 pt-3 motion-reduce:animate-none"
            style={{
              paddingBottom: "calc(1.25rem + env(safe-area-inset-bottom))",
            }}
          >
            <div
              aria-hidden="true"
              className="mx-auto mb-3 h-1 w-10 rounded-full bg-capture-ink/25"
            />
            <p className="text-center text-base font-semibold text-capture-ink">
              {header}
            </p>
            <p className="mt-0.5 mb-4 text-center text-xs text-capture-ink-muted">
              JPG, PNG, or HEIC
            </p>
            {/* Exactly two options, split 50/50 with a wide gutter — far
                enough apart that a thumb cannot land on the wrong one. Each
                tile is its own color (accent camera, info gallery). */}
            <div className="grid grid-cols-2 gap-4">
              <button
                ref={cameraTileRef}
                type="button"
                onClick={pickCamera}
                className="flex min-h-28 flex-col items-center justify-center gap-2 rounded-2xl bg-capture-accent/10 py-5 outline-2 outline-offset-2 outline-transparent focus-visible:outline-capture-accent hover:bg-capture-accent/20"
              >
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-capture-accent/20">
                  <Camera
                    aria-hidden="true"
                    className="h-7 w-7 text-capture-accent"
                  />
                </span>
                <span className="text-sm font-semibold text-capture-ink">
                  Camera
                </span>
              </button>
              <button
                type="button"
                onClick={pickLibrary}
                className="flex min-h-28 flex-col items-center justify-center gap-2 rounded-2xl bg-capture-info/10 py-5 outline-2 outline-offset-2 outline-transparent focus-visible:outline-capture-info hover:bg-capture-info/20"
              >
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-capture-info/20">
                  <Images
                    aria-hidden="true"
                    className="h-7 w-7 text-capture-info"
                  />
                </span>
                <span className="text-sm font-semibold text-capture-ink">
                  Gallery
                </span>
              </button>
            </div>
          </div>
        </>
      ) : null}

      {/* N-04: TWO static hidden inputs per card — one camera-first, one
          plain — never mutating `capture` before .click() (unreliable across
          iOS Safari versions); the drawer tiles click one or the other.
          accept stays image/* with no explicit HEIC to sidestep the Safari
          17 relabel bug (17-RESEARCH Pitfall 1). */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFile(docType, file);
        }}
      />
      <input
        ref={libraryInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFile(docType, file);
        }}
      />
    </div>
  );
}

export function UploadSurface({
  sessionId: _sessionId,
  uploadToken,
  initialDocs,
}: {
  sessionId: number;
  uploadToken: string;
  initialDocs: Array<{ docType: DocumentSlot; receivedAt: string }>;
}) {
  const [slots, setSlots] = React.useState<SlotMap>({
    dl_front: { kind: "idle" },
    insurance_front: { kind: "idle" },
    insurance_back: { kind: "idle" },
    doctor_script: { kind: "idle" },
  });
  // N-08: the count is unique docTypes; the server is the source of truth
  // (D-03 initial render + poll updates; retake never double-counts).
  const [received, setReceived] = React.useState<Set<DocumentSlot>>(
    () => new Set(initialDocs.map((doc) => doc.docType)),
  );
  const [cancelled, setCancelled] = React.useState(false);
  // REVW-06. This payload already arrived on every poll and was discarded; the
  // change is that it is now kept and painted.
  const [extractionJob, setExtractionJob] =
    React.useState<ExtractionJobStatusPayload | null>(null);
  // Desktop has confirmed — the phone's cue to stop showing PHI.
  const [confirmed, setConfirmed] = React.useState(false);
  // Which card's add-photo drawer is open (one at a time; null = none).
  const [drawerSlot, setDrawerSlot] = React.useState<DocumentSlot | null>(null);

  // Exactly-once token issuance per (slot, file) — the StepPhoneVerify
  // L332-352 precedent: the token POST mutates nothing server-side, but
  // StrictMode double-invocation would double-mint; caching the promise per
  // key keeps one request per (slot, file).
  const issueRequestRef = React.useRef<{
    key: string;
    promise: Promise<{ ok: boolean; status: number; body: unknown }>;
  } | null>(null);

  // Object URLs are local-only (T-17-15); track them for revoke-on-replace
  // and revoke-on-unmount. aliveRef is the unmount-liveness half of the same
  // cleanup: handleFile's async continuation is owned by an event handler
  // (no cleanup of its own), so this cleanup flips the ref false and every
  // await inside handleFile re-checks it — the StepPhoneVerify cancelled-flag
  // idiom adapted to a ref (WR-01). Without it the put()/ack continuation
  // would run after unmount: an object URL created after this cleanup already
  // ran would never be revoked (leak), setState would land on an unmounted
  // component, and the ack POST would fire after navigation.
  const objectUrlsRef = React.useRef<Partial<Record<DocumentSlot, string>>>({});
  const aliveRef = React.useRef(true);

  React.useEffect(() => {
    // Re-assert on mount so StrictMode's mount->unmount->mount cycle (and
    // HMR remounts) leave the ref live for the component that is actually
    // mounted.
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      for (const url of Object.values(objectUrlsRef.current)) {
        if (url) URL.revokeObjectURL(url);
      }
      objectUrlsRef.current = {};
    };
  }, []);

  // N-10: fixed 2.5s status poll, visibility-gated. Skip ticks while the tab
  // is hidden (background-tab timer clamping); tick immediately on
  // visibilitychange to visible. Non-2xx polls keep the last known state.
  // Cancelled sessions swap the whole page to CancelledPanel so uploads stop
  // into a dead session (T-17-16).
  React.useEffect(() => {
    let cancelledFlag = false;
    // SEC-01 / D-25 companion. This poll runs on a FIXED interval with no
    // backoff of its own, and the success gate below silently ignores every
    // non-2xx. Once /status is rate-limited, that combination turns a 429 into a
    // permanent hot loop — the client keeps hammering at 2.5s forever and the
    // limiter keeps refusing, which is strictly worse than having no limit at
    // all. Honouring Retry-After is therefore part of shipping the limiter, not
    // a follow-up.
    let backoffUntil = 0;

    const tick = async () => {
      if (Date.now() < backoffUntil) return;
      try {
        const res = await fetch(
          `/api/id-capture/sessions/${uploadToken}/status`,
        );
        const body = await res.json().catch(() => null);
        if (cancelledFlag) return;
        if (res.status === 429) {
          // Trust the server's own number when it sends one; otherwise fall back
          // to a conservative pause well above the poll interval.
          const retryAfter = Number(res.headers.get("Retry-After"));
          const waitSeconds =
            Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 30;
          backoffUntil = Date.now() + waitSeconds * 1000;
          return;
        }
        if (res.ok && body?.ok) {
          const data = body.data as {
            status?: string;
            documents?: Array<{ docType: DocumentSlot }>;
            extractionJob?: ExtractionJobStatusPayload | null;
          } | null;
          if (data?.documents) {
            setReceived(new Set(data.documents.map((doc) => doc.docType)));
          }
          // REVW-06: keep the job block this poll already carried.
          setExtractionJob(data?.extractionJob ?? null);
          if (data?.status === "abandoned_for_manual") {
            setCancelled(true);
          }
          if (data?.status === "confirmed") {
            setConfirmed(true);
          }
        }
      } catch {
        if (cancelledFlag) return;
      }
    };

    const interval = window.setInterval(() => {
      if (!document.hidden) tick();
    }, POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelledFlag = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [uploadToken]);

  const getUploadToken = (docType: DocumentSlot, file: File) => {
    const key = `${docType}:${file.name}:${file.size}:${file.lastModified}`;
    if (issueRequestRef.current?.key !== key) {
      issueRequestRef.current = {
        key,
        promise: fetch(`/api/id-capture/sessions/${uploadToken}/upload-token`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ docType }),
        }).then(async (res) => ({
          ok: res.ok,
          status: res.status,
          body: (await res.json().catch(() => null)) as unknown,
        })),
      };
    }
    return issueRequestRef.current.promise;
  };

  // Per-slot flow: preflight (N-07) -> exactly-once token POST -> browser
  // PUT with progress (D-09) -> ack with the server-derived pathname (D-11).
  const handleFile = (docType: DocumentSlot, file: File) => {
    const preflight = checkClientFile(file);
    if (!preflight.ok) {
      // Preflight BEFORE bytes move — the CDN's own 10MB/type guard is the
      // server-side backstop (T-17-13), but the user must be told here.
      setSlots((prev) => ({
        ...prev,
        [docType]: { kind: "error", code: preflight.code },
      }));
      return;
    }

    setSlots((prev) => ({
      ...prev,
      [docType]: { kind: "uploading", progress: 0, fileName: file.name },
    }));

    (async () => {
      try {
        // Determine the canonical MIME before the token POST so a
        // definitively-non-image file never spends a token. Three picker
        // pathologies: unknown MIME + image extension (iOS Files), unknown
        // MIME without a usable extension (Android SAF / cloud pickers —
        // magic-byte sniff decides), and non-standard image MIMEs
        // (Samsung/One UI reports image/jpg). The store rejects everything
        // that is not a canonical image/* content type (403
        // "contentType ... is not allowed" — proven against the live
        // store), so the PUT must carry the canonical type (T-17-06).
        let canonicalType: string | null = hasUnknownMime(file.type)
          ? imageMimeFromName(file.name)
          : canonicalImageMime(file.type);
        if (hasUnknownMime(file.type) && canonicalType === null) {
          canonicalType = await sniffImageMime(file);
          if (canonicalType === null) {
            if (!aliveRef.current) return;
            setSlots((prev) => ({
              ...prev,
              [docType]: { kind: "error", code: "WRONG_TYPE" },
            }));
            return;
          }
        }
        const uploadFile =
          canonicalType !== null && canonicalType !== file.type.toLowerCase()
            ? new File([file], file.name, { type: canonicalType })
            : file;

        const { ok, status, body } = await getUploadToken(docType, uploadFile);
        if (!aliveRef.current) return;
        const payload = body as {
          ok?: boolean;
          data?: { clientToken?: string; pathname?: string };
          error?: { code?: string };
        } | null;
        if (
          !ok ||
          !payload?.ok ||
          !payload.data?.clientToken ||
          !payload.data?.pathname
        ) {
          // Mirror the ack branch (N-02): a terminal session is
          // SESSION_EXPIRED. Everything else keeps the generic copy but
          // names the server code (or bare HTTP status) so config faults
          // are diagnosable from the screen instead of reading as a
          // network problem.
          const serverCode = payload?.error?.code;
          setSlots((prev) => ({
            ...prev,
            [docType]:
              serverCode === "NOT_ELIGIBLE"
                ? { kind: "error", code: "SESSION_EXPIRED" }
                : {
                    kind: "error",
                    code: "UPLOAD_FAILED",
                    detail: serverCode ?? `HTTP_${status}`,
                  },
          }));
          return;
        }
        const { clientToken, pathname } = payload.data;

        let blob;
        try {
          blob = await put(pathname, uploadFile, {
            access: "private",
            token: clientToken,
            // MUST be explicit — normalizing uploadFile.type is not enough on
            // its own. With onUploadProgress set, the SDK's blobRequest picks
            // blobFetch on every browser that supports fetch request streams
            // (all Chromium: Android Chrome, Samsung Internet, DuckDuckGo
            // Android, desktop Chrome) and converts the File body to a
            // ReadableStream to count bytes. A stream has no `.type`, so the
            // browser sends NO Content-Type; createPutHeaders only emits the
            // `x-content-type` header when this option is passed. Without it
            // the PUT arrives typeless, the token's allowedContentTypes
            // ["image/*"] cannot match, and the store 403s "contentType ...
            // is not allowed" -> BlobContentTypeNotAllowedError -> the
            // WRONG_TYPE copy on a perfectly valid photo. iOS Safari hid this
            // because it lacks request streams and falls back to blobXhr,
            // which passes the File through so the browser sets the header.
            contentType: uploadFile.type,
            onUploadProgress: ({ percentage }) => {
              if (!aliveRef.current) return;
              setSlots((prev) => ({
                ...prev,
                [docType]: {
                  kind: "uploading",
                  progress: Math.round(percentage),
                  fileName: file.name,
                },
              }));
            },
          });
        } catch (err) {
          if (!aliveRef.current) return;
          // D-07 mapping: SDK errors are distinguished, everything else is
          // the generic network failure. A stalled percentage is still
          // "Uploading..." — no client-side timeout this phase (Pitfall 5).
          if (err instanceof BlobFileTooLargeError) {
            setSlots((prev) => ({
              ...prev,
              [docType]: { kind: "error", code: "FILE_TOO_LARGE" },
            }));
          } else if (err instanceof BlobClientTokenExpiredError) {
            setSlots((prev) => ({
              ...prev,
              [docType]: { kind: "error", code: "SESSION_EXPIRED" },
            }));
          } else if (
            err instanceof BlobContentTypeNotAllowedError ||
            err instanceof BlobPathnameMismatchError
          ) {
            setSlots((prev) => ({
              ...prev,
              [docType]: { kind: "error", code: "WRONG_TYPE" },
            }));
          } else {
            // Untyped failure from the blob PUT — surface the error name
            // (e.g. BlobServiceNotAvailable, TypeError for network/CORS)
            // so store-side faults are distinguishable from connectivity.
            setSlots((prev) => ({
              ...prev,
              [docType]: {
                kind: "error",
                code: "UPLOAD_FAILED",
                detail:
                  err instanceof Error && err.name && err.name !== "Error"
                    ? err.name
                    : undefined,
              },
            }));
          }
          return;
        }

        // Unmounted while the PUT was in flight: stop before the pointless
        // ack POST — nothing left to do for a dead tree (WR-01).
        if (!aliveRef.current) return;

        const ackRes = await fetch(
          `/api/id-capture/sessions/${uploadToken}/documents/ack`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              docType,
              blobPathname: blob.pathname,
              size: file.size,
              mimeType: uploadFile.type,
            }),
          },
        );
        const ackBody = await ackRes.json().catch(() => null);
        if (!aliveRef.current) return;

        if (ackRes.ok && ackBody?.ok) {
          const isHeic = isHeicFile(file);
          // N-06: HEIC/HEIF gets no thumbnail — the neutral FileText tile
          // carries the "received" meaning (D-06, zero conversion deps).
          // Guard the creation itself (not just the checks after awaits):
          // never mint a URL a later cleanup can no longer revoke.
          const objectUrl =
            !isHeic && aliveRef.current ? URL.createObjectURL(file) : null;
          if (objectUrl) {
            const oldUrl = objectUrlsRef.current[docType];
            if (oldUrl) URL.revokeObjectURL(oldUrl);
            objectUrlsRef.current[docType] = objectUrl;
          }
          setSlots((prev) => ({
            ...prev,
            [docType]: {
              kind: "success",
              fileName: file.name,
              size: file.size,
              isHeic,
              objectUrl,
            },
          }));
          setReceived((prev) => {
            const next = new Set(prev);
            next.add(docType);
            return next;
          });
        } else {
          // The SESSION_EXPIRED string covers server-side terminal rejections
          // (N-02): a dead session cannot accept the photo. Anything else is
          // the generic network failure — never a fabricated code.
          const ackCode = ackBody?.error?.code;
          setSlots((prev) => ({
            ...prev,
            [docType]:
              ackCode === "NOT_ELIGIBLE"
                ? { kind: "error", code: "SESSION_EXPIRED" }
                : {
                    kind: "error",
                    code: "UPLOAD_FAILED",
                    detail: ackCode ?? undefined,
                  },
          }));
        }
      } catch {
        if (!aliveRef.current) return;
        setSlots((prev) => ({
          ...prev,
          [docType]: { kind: "error", code: "UPLOAD_FAILED" },
        }));
      }
    })();
  };

  if (cancelled) {
    // N-10: the poll detected a cancelled session — the whole page swaps to
    // the INHERITED terminal composition (never re-rendered by this surface).
    return <CancelledPanel />;
  }

  if (confirmed) {
    // REVW-06: desktop confirmed, so the mirror's PHI must leave the screen.
    // A whole-page swap (the CancelledPanel precedent) removes it from the DOM
    // rather than hiding it with CSS — which is the difference between the data
    // being gone and merely being invisible.
    return <CompletedPanel />;
  }

  // The count and completion gate are scoped to the 3 required slots — the
  // optional doctor_script upload must never move the "N of 3" line or the
  // kickoff trigger (which the ack route computes server-side the same way).
  const count = DOCUMENT_SLOTS.filter((slot) => received.has(slot)).length;
  const allReceived = count >= DOCUMENT_SLOTS.length;

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col items-center text-center">
      {/* N-01: heading treatment carried forward from ReadyPlaceholder.
          Every size in this block is a dvh clamp so the header compresses
          fluidly on short viewports (small Androids, browser chrome
          expanded) — the card stack below flexes into whatever height this
          block leaves over. */}
      <ShieldCheck
        aria-hidden="true"
        className="mb-[clamp(0.25rem,1dvh,0.75rem)] h-[clamp(1.25rem,3dvh,1.75rem)] w-[clamp(1.25rem,3dvh,1.75rem)] text-capture-accent"
      />
      <h1 className="mb-1 text-[clamp(1rem,2.6dvh,1.25rem)] font-semibold text-capture-ink">
        Add your documents
      </h1>
      <p className="text-[clamp(0.75rem,1.9dvh,0.875rem)] leading-tight text-capture-ink-muted">
        Take photos of your Driver&apos;s License and insurance card.
        They&apos;re used only to fill in your details.
      </p>

      {/* N-08: one aria-live region — count changes announce without stealing
          focus; at 3/3 the line swaps to the accent completion treatment. */}
      <p
        role="status"
        aria-live="polite"
        className={`mt-[clamp(0.375rem,1.2dvh,0.75rem)] text-[clamp(0.75rem,1.8dvh,0.875rem)] ${
          allReceived
            ? "font-semibold text-capture-accent"
            : "text-capture-ink-muted"
        }`}
      >
        {allReceived
          ? "All 3 documents received"
          : `${count} of 3 documents received`}
      </p>

      {/* The flex-distributed region: min-h-0 + flex-1 hands the cards the
          exact height the viewport has left, split equally by SlotCard's
          own flex-1 — no viewport-math constants anywhere. Four cards in the
          port: the 3 required slots plus the optional Dr. Script card
          (locked decision 2). */}
      <div className="mt-[clamp(0.375rem,1dvh,0.5rem)] flex min-h-0 w-full flex-1 flex-col gap-[clamp(0.375rem,1.2dvh,0.75rem)]">
        {ALL_UPLOAD_SLOTS.map((docType) => (
          <SlotCard
            key={docType}
            docType={docType}
            phase={slots[docType]}
            drawerOpen={drawerSlot === docType}
            onOpenDrawer={() => setDrawerSlot(docType)}
            onCloseDrawer={() => setDrawerSlot(null)}
            onFile={handleFile}
          />
        ))}
      </div>

      {/* REVW-06. Gated on the JOB reaching "complete" with fields present —
          deliberately NOT on the session reaching "review". The desktop's
          narrative advances on "review" regardless of job state, so copying
          that rule here would paint an empty mirror during a retry. */}
      {extractionJob?.status === "complete" && extractionJob.extractedFields ? (
        <ExtractedMirror job={extractionJob} />
      ) : allReceived ? (
        <p className="mt-6 text-sm text-capture-ink-muted">
          {extractionJob?.status === "failed"
            ? "We couldn't read your documents — continue on your computer."
            : extractionJob?.status === "pending" ||
                extractionJob?.status === "processing"
              ? "Reading your documents..."
              : "You're done on this phone — go back to your computer to continue."}
        </p>
      ) : null}
    </div>
  );
}
