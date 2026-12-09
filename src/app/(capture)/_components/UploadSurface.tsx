"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Camera,
  Check,
  CreditCard,
  FileText,
  IdCard,
  Images,
  Plus,
  X,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  BlobClientTokenExpiredError,
  BlobContentTypeNotAllowedError,
  BlobFileTooLargeError,
  BlobPathnameMismatchError,
} from "@vercel/blob";
import { put } from "@vercel/blob/client";

import { ExtractedMirror } from "@/app/(capture)/_components/ExtractedMirror";
import { AutoHeight, FlowItem, FlowScreen } from "@/components/intents/shared";
import { easeOut, flow, spring, tween } from "@/lib/motion";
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

// Display split of CARD_HEADERS: the document name is the row's title, the
// side sits under it. CARD_HEADERS stays the accessible-name string so
// labels and tests keep one canonical form.
const CARD_TITLES: Record<DocumentSlot, { title: string; side: string }> = {
  dl_front: { title: "Driver's license", side: "Front" },
  insurance_front: { title: "Insurance card", side: "Front" },
  insurance_back: { title: "Insurance card", side: "Back" },
  doctor_script: { title: "Doctor's script", side: "Optional" },
};

const SLOT_ICONS: Record<DocumentSlot, LucideIcon> = {
  dl_front: IdCard,
  insurance_front: CreditCard,
  insurance_back: CreditCard,
  doctor_script: FileText,
};

// Server render has no document to portal into; the drawer only ever opens
// after hydration anyway.
const noopSubscribe = () => () => {};
const useIsClient = () =>
  React.useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );

// D-07 / N-07: the four distinct error strings, imported (never duplicated)
// from the one shared constants module so copy and constant change together.
const ERROR_MESSAGES: Record<ClientUploadErrorCode, string> = {
  FILE_TOO_LARGE: FILE_TOO_LARGE_MESSAGE,
  WRONG_TYPE: WRONG_TYPE_MESSAGE,
  UPLOAD_FAILED: UPLOAD_FAILED_MESSAGE,
  SESSION_EXPIRED: SESSION_EXPIRED_MESSAGE,
};

const POLL_INTERVAL_MS = 2500;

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
  const reduce = useReducedMotion();
  const isClient = useIsClient();
  const titleId = React.useId();
  const cameraInputRef = React.useRef<HTMLInputElement>(null);
  const libraryInputRef = React.useRef<HTMLInputElement>(null);
  const cameraTileRef = React.useRef<HTMLButtonElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const header = CARD_HEADERS[docType];
  const { title, side } = CARD_TITLES[docType];
  const SlotIcon = SLOT_ICONS[docType];

  // Drawer a11y: focus lands on the first option on open. Keyed on
  // drawerOpen alone, so a poll re-render while the drawer is open never
  // moves focus.
  React.useEffect(() => {
    if (drawerOpen) cameraTileRef.current?.focus({ preventScroll: true });
  }, [drawerOpen]);

  // Dismissal (close button, backdrop, Escape) hands focus back to the card.
  // A picker choice does not: moving focus in the same tap that called
  // input.click() can stop the picker opening on iOS Safari.
  const dismissDrawer = () => {
    onCloseDrawer();
    triggerRef.current?.focus({ preventScroll: true });
  };

  React.useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      onCloseDrawer();
      triggerRef.current?.focus({ preventScroll: true });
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

  // An open drawer marks its card in purple so the active card is
  // unmistakable behind the scrim; an error tints the border.
  const borderClass = drawerOpen
    ? "border-lf ring-1 ring-lf"
    : isError
      ? "border-destructive/40"
      : "border-border";

  return (
    <div
      role="group"
      aria-label={header}
      className={`bg-card shadow-rest has-[>button:focus-visible]:outline-ring relative rounded-xl border transition-[border-color,box-shadow,scale] duration-[120ms] ease-out has-[>button:active]:scale-[0.97] has-[>button:focus-visible]:outline-2 has-[>button:focus-visible]:outline-offset-2 motion-reduce:transition-none motion-reduce:has-[>button:active]:scale-100 ${borderClass}`}
    >
      {/* N-04 (revised): ONE tap target — the whole card. Tapping marks the
          card and opens the bottom drawer with the camera/gallery choice;
          while uploading the card is inert. */}
      {phase.kind !== "uploading" ? (
        <button
          ref={triggerRef}
          type="button"
          aria-label={
            phase.kind === "idle"
              ? `Add a photo — ${header}`
              : isError
                ? `Try again — ${header}`
                : `Retake — ${header}`
          }
          className="absolute inset-0 z-10 rounded-[inherit] outline-none"
          onClick={onOpenDrawer}
        />
      ) : null}

      <AutoHeight transition={spring.morphHalf}>
        {/* Fixed-height row: a phase change swaps the tile and the trailing
            action in place and never moves the cards below. Only the error
            line under it changes the card's height, on the half-speed
            spring. */}
        <div className="flex items-center gap-3 p-3">
          <div className="relative shrink-0">
            <div
              className={`grid h-10 w-16 place-items-center overflow-hidden rounded-sm ${
                isError
                  ? "bg-destructive/8 text-destructive"
                  : isSuccess
                    ? "bg-secondary text-ink-2"
                    : "border-line-strong bg-secondary text-muted-foreground border border-dashed"
              }`}
            >
              {/* Success shows the photo itself (a local object URL, the
                  full-resolution capture, so object-cover only downscales).
                  HEIC gets no preview (N-06) — the FileText mark carries
                  "received" instead. */}
              {phase.kind === "success" ? (
                !phase.isHeic && phase.objectUrl !== null ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={phase.objectUrl}
                    src={phase.objectUrl}
                    alt=""
                    className="animate-fade-in size-full object-cover"
                  />
                ) : (
                  <FileText aria-hidden="true" className="size-5" />
                )
              ) : isError ? (
                <AlertTriangle aria-hidden="true" className="size-5" />
              ) : (
                <SlotIcon aria-hidden="true" className="size-5" />
              )}
            </div>
            {isSuccess ? (
              <motion.span
                aria-hidden="true"
                initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.4 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={reduce ? tween.fade : spring.snappy}
                className="bg-positive ring-card absolute -top-1.5 -right-1.5 grid size-[18px] place-items-center rounded-full text-white ring-2"
              >
                <Check className="size-3" strokeWidth={3} />
              </motion.span>
            ) : null}
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] leading-5 font-[550]">{title}</p>
            <div className="text-muted-foreground flex h-[18px] items-center gap-2 text-[13px] leading-[18px]">
              <span className="shrink-0">
                {side}
                {isSuccess ? " · Added" : null}
              </span>
              {phase.kind === "uploading" ? (
                // N-05: determinate bar only — no spinner.
                <div
                  role="progressbar"
                  aria-label={`Uploading — ${header}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={phase.progress}
                  className="bg-secondary h-1 min-w-0 flex-1 overflow-hidden rounded-full"
                >
                  <div
                    className="bg-lf h-full rounded-full transition-[width] duration-150 ease-out motion-reduce:transition-none"
                    style={{ width: `${phase.progress}%` }}
                  />
                </div>
              ) : null}
            </div>
          </div>

          {/* The trailing slot names the card's one action (the whole card
              is the button); while uploading it shows the percentage. */}
          {phase.kind === "uploading" ? (
            <span className="text-ink-2 w-10 shrink-0 text-right text-[13px] leading-[18px] font-medium tabular-nums">
              {phase.progress}%
            </span>
          ) : (
            <span
              aria-hidden="true"
              className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-[13px] font-medium ${
                isSuccess ? "bg-secondary text-ink-2" : "bg-lf/8 text-lf"
              }`}
            >
              {phase.kind === "idle" ? (
                <>
                  <Plus className="-ml-0.5 size-3.5" />
                  Add
                </>
              ) : isError ? (
                "Try again"
              ) : (
                "Retake"
              )}
            </span>
          )}
        </div>

        <AnimatePresence initial={false}>
          {phase.kind === "error" ? (
            <motion.p
              key="error"
              role="alert"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={
                reduce
                  ? tween.fade
                  : { duration: flow.in, delay: flow.beat, ease: easeOut }
              }
              className="text-destructive px-3 pb-3 text-[13px] leading-[18px] text-pretty"
            >
              {ERROR_MESSAGES[phase.code]}
              {phase.detail ? (
                <span className="text-muted-foreground"> ({phase.detail})</span>
              ) : null}
            </motion.p>
          ) : null}
        </AnimatePresence>
      </AutoHeight>

      {/* Portalled to <body> so no transformed ancestor (the press scale,
          a fade-through) can capture its fixed positioning. */}
      {isClient
        ? createPortal(
            <AnimatePresence>
              {drawerOpen ? (
                <motion.div
                  key="scrim"
                  aria-hidden="true"
                  className="fixed inset-0 z-40 bg-black/40"
                  onClick={dismissDrawer}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2, ease: easeOut }}
                />
              ) : null}
              {drawerOpen ? (
                <motion.div
                  key="sheet"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby={titleId}
                  className="bg-card shadow-float fixed inset-x-0 bottom-0 z-50 mx-auto max-w-md rounded-t-2xl px-5 pt-5"
                  style={{
                    paddingBottom:
                      "max(1.25rem, calc(0.75rem + env(safe-area-inset-bottom)))",
                  }}
                  initial={reduce ? { opacity: 0 } : { y: "100%" }}
                  animate={reduce ? { opacity: 1 } : { y: 0 }}
                  exit={
                    reduce
                      ? { opacity: 0, transition: tween.fade }
                      : {
                          y: "100%",
                          transition: { duration: 0.22, ease: easeOut },
                        }
                  }
                  transition={reduce ? tween.fade : spring.morph}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h2
                        id={titleId}
                        className="text-[17px] leading-6 font-[550]"
                      >
                        {title}
                      </h2>
                      <p className="text-muted-foreground text-[13px] leading-[18px]">
                        {side} · JPG, PNG, or HEIC
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label="Close"
                      onClick={dismissDrawer}
                      className="group -mt-2.5 -mr-2.5 grid size-11 shrink-0 place-items-center rounded-full outline-none"
                    >
                      <span className="bg-secondary text-ink-2 group-focus-visible:outline-ring grid size-8 place-items-center rounded-full transition-[scale] duration-[120ms] ease-out group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-active:scale-[0.97] motion-reduce:group-active:scale-100">
                        <X aria-hidden="true" className="size-4" />
                      </span>
                    </button>
                  </div>
                  {/* Exactly two options, stacked full-width pills: the
                        camera first and in purple (the usual choice on a
                        phone), the library under it. */}
                  <div className="mt-5 flex flex-col gap-2.5">
                    <button
                      ref={cameraTileRef}
                      type="button"
                      onClick={pickCamera}
                      className="bg-lf outline-ring flex h-12 items-center justify-center gap-2 rounded-full text-[16px] font-medium text-white transition-[scale] duration-[120ms] ease-out focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-[0.97] motion-reduce:active:scale-100"
                    >
                      <Camera aria-hidden="true" className="size-5" />
                      Take a photo
                    </button>
                    <button
                      type="button"
                      onClick={pickLibrary}
                      className="bg-secondary text-foreground outline-ring flex h-12 items-center justify-center gap-2 rounded-full text-[16px] font-medium transition-[scale] duration-[120ms] ease-out focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-[0.97] motion-reduce:active:scale-100"
                    >
                      <Images aria-hidden="true" className="size-5" />
                      Choose from library
                    </button>
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>,
            document.body,
          )
        : null}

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
          // Clear the value so picking the same file again still fires change.
          e.target.value = "";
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
          // Clear the value so picking the same file again still fires change.
          e.target.value = "";
          if (file) onFile(docType, file);
        }}
      />
    </div>
  );
}

type NoteKind = "reading" | "done" | "failed";

const NOTE_TEXT: Record<NoteKind, string> = {
  failed: "We couldn't read your documents — continue on your computer.",
  reading: "Reading your documents...",
  done: "You're done on this phone — go back to your computer to continue.",
};

/** The one line under the cards once all three are in. */
function StatusNote({ kind }: { kind: NoteKind }) {
  return (
    <p className="border-border bg-card text-ink-2 shadow-rest flex items-start gap-3 rounded-xl border px-4 py-3.5 text-[14px] leading-5">
      {kind === "reading" ? (
        // The step being worked on spins, as on the desktop's checking
        // screen; reduced motion leaves it a still ring.
        <span
          aria-hidden="true"
          className="border-border border-t-lf mt-0.5 size-4 shrink-0 rounded-full border-2 motion-safe:animate-spin"
        />
      ) : kind === "done" ? (
        <span
          aria-hidden="true"
          className="bg-positive grid size-5 shrink-0 place-items-center rounded-full text-white"
        >
          <Check className="size-3" strokeWidth={3} />
        </span>
      ) : (
        <AlertTriangle
          aria-hidden="true"
          className="text-muted-foreground size-5 shrink-0"
        />
      )}
      <span>{NOTE_TEXT[kind]}</span>
    </p>
  );
}

export function UploadSurface({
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
      const promise = fetch(
        `/api/id-capture/sessions/${uploadToken}/upload-token`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ docType }),
        },
      ).then(async (res) => ({
        ok: res.ok,
        status: res.status,
        body: (await res.json().catch(() => null)) as unknown,
      }));
      issueRequestRef.current = { key, promise };
      // The cache stops a double-fire from issuing two tokens; it must not
      // replay a failure. A failed issue is forgotten so retrying the same
      // file asks the server again.
      const forget = () => {
        if (issueRequestRef.current?.promise === promise) {
          issueRequestRef.current = null;
        }
      };
      promise.then(
        (r) => {
          if (!r.ok || !(r.body as { ok?: boolean } | null)?.ok) forget();
        },
        forget,
      );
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
              // The SDK throttles progress and sends a final 100% after the
              // PUT resolves, so a late call can land after the slot already
              // settled (success or error). Only an uploading slot takes it.
              setSlots((prev) =>
                prev[docType].kind !== "uploading"
                  ? prev
                  : {
                      ...prev,
                      [docType]: {
                        kind: "uploading",
                        progress: Math.round(percentage),
                        fileName: file.name,
                      },
                    },
              );
            },
          });
        } catch (err) {
          // The PUT failed: a retry of the same file gets a fresh token.
          issueRequestRef.current = null;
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
    // It fades in on its own; the upload screen leaves in this same render.
    return (
      <FlowScreen className="my-auto">
        <FlowItem>
          <CancelledPanel />
        </FlowItem>
      </FlowScreen>
    );
  }

  if (confirmed) {
    // REVW-06: desktop confirmed, so the mirror's PHI must leave the screen.
    // A whole-page swap (the CancelledPanel precedent) removes it from the DOM
    // rather than hiding it with CSS — which is the difference between the data
    // being gone and merely being invisible.
    return (
      <FlowScreen className="my-auto">
        <FlowItem>
          <CompletedPanel />
        </FlowItem>
      </FlowScreen>
    );
  }

  // The count and completion gate are scoped to the 3 required slots — the
  // optional doctor_script upload must never move the "N of 3" line or the
  // kickoff trigger (which the ack route computes server-side the same way).
  const count = DOCUMENT_SLOTS.filter((slot) => received.has(slot)).length;
  const allReceived = count >= DOCUMENT_SLOTS.length;

  // REVW-06. The mirror is gated on the JOB reaching "complete" with fields
  // present — deliberately NOT on the session reaching "review". The
  // desktop's narrative advances on "review" regardless of job state, so
  // copying that rule here would paint an empty mirror during a retry.
  const note: NoteKind | "mirror" | null =
    extractionJob?.status === "complete" && extractionJob.extractedFields
      ? "mirror"
      : allReceived
        ? extractionJob?.status === "failed"
          ? "failed"
          : extractionJob?.status === "pending" ||
              extractionJob?.status === "processing"
            ? "reading"
            : "done"
        : null;

  return (
    <div className="flex w-full flex-col">
      {/* N-08: one aria-live region — count changes announce without
              stealing focus. Drawn like the desktop card's step tabs: the
              count in purple over one segment per required document. */}
      <div className="flex flex-col gap-2">
        <p
          role="status"
          aria-live="polite"
          className="text-lf flex items-center gap-1.5 text-[13px] leading-[18px] font-medium"
        >
          {allReceived ? (
            <Check aria-hidden="true" className="size-3.5" strokeWidth={2.5} />
          ) : null}
          {allReceived
            ? "All 3 documents received"
            : `${count} of 3 documents received`}
        </p>
        <div aria-hidden="true" className="grid grid-cols-3 gap-1.5">
          {DOCUMENT_SLOTS.map((slot, i) => (
            <span
              key={slot}
              className={`h-1 rounded-full transition-colors duration-300 ease-out motion-reduce:transition-none ${
                i < count ? "bg-lf" : "bg-border"
              }`}
            />
          ))}
        </div>
      </div>

      <h1 className="mt-6 text-[22px] leading-7 font-[550] tracking-[-0.01em] text-balance">
        Add your documents
      </h1>
      <p className="text-muted-foreground mt-1.5 text-[15px] leading-[22px] text-pretty">
        Take photos of your driver&apos;s license and insurance card.
        They&apos;re used only to fill in your details.
      </p>

      {/* Four cards in the port: the 3 required slots plus the optional
              Dr. Script card (locked decision 2). */}
      <div className="mt-6 flex flex-col gap-2.5">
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

      {/* What happens next, under the cards. Each change is a
              fade-through, and the height springs between them. */}
      <AutoHeight transition={spring.morphHalf}>
        <AnimatePresence mode="wait" initial={false}>
          {note === "mirror" && extractionJob ? (
            <FlowScreen key="mirror" className="pt-8">
              <ExtractedMirror job={extractionJob} />
            </FlowScreen>
          ) : note !== null && note !== "mirror" ? (
            <FlowScreen key={note} className="pt-6">
              <FlowItem>
                <StatusNote kind={note} />
              </FlowItem>
            </FlowScreen>
          ) : null}
        </AnimatePresence>
      </AutoHeight>
    </div>
  );
}
