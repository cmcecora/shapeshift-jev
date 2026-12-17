"use client";

/**
 * CardCapturePanel — the desktop half of the id-capture flow, ported for
 * shapeshift-jev.
 *
 * QR handshake -> phone upload -> AI extraction -> editable review ->
 * confirm, with the phone side mirroring progress over the polled status
 * endpoint. Reuses the wellthii StepPhoneVerify sub-state logic
 * (PhoneSubA/B/C/D from the GLP-1 wizard) minus the wizard context and
 * storage rehydration: state is component-local, so a refresh restarts at
 * phone entry (accepted degradation — this app has no wizard state machine
 * to rehydrate into).
 *
 * INTEGRATION CONTRACT (the eligibility workstream owns the mount): the
 * panel never touches eligibility state itself. It calls:
 *   - onPrefill(fields)  the instant extraction completes (session -> review):
 *                       prefill the insurance form's holder/member fields from
 *                       these values and let the user keep editing them.
 *   - onComplete(fields) after the user confirms the review: the eligibility
 *                       flow's cue to auto-advance past the insurance step.
 *   - onSkip()           when the user takes the manual-entry escape: the
 *                       existing manual form stays usable, and any fetch/poll
 *                       failure lands the user back on it too.
 * Every callback is optional and every failure degrades to the manual form —
 * the panel never blocks anything.
 *
 * Styling: the eligibility card's own idioms (titles, labeled inputs, the
 * purple pill and link buttons) on the app's Tailwind tokens. Each phase is a
 * FlowScreen, so phase changes use the card's half-speed fade-through and the
 * card's AutoHeight springs to the new height.
 */
import { Check } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import * as React from "react";

import { useIdCaptureSession } from "@/components/id-capture/useIdCaptureSession";
import { FlowFocus, FlowItem, FlowScreen } from "@/components/intents/shared";
import { Input } from "@/components/ui/input";
import {
  deriveSyncNarrative,
  type SyncNarrative,
} from "@/lib/id-capture/derive-sync";
import {
  splitAddressLine,
  toWizardExtracted,
  type WizardExtractedFields,
} from "@/lib/id-capture/map-extracted";
import type { UploadStatusData } from "@/lib/id-capture/types";
import { US_STATE_NAME_BY_ABBR } from "@/lib/id-capture/us-states";
import { easeOut, flow, tween } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { CardReadConsent } from "@/components/intents/eligibility/CardReadConsent";

export type CardCapturePanelProps = {
  /** Extraction completed (session hit "review") — prefill form fields with these (editable). */
  onPrefill?: (fields: WizardExtractedFields) => void;
  /** The user confirmed the review — the eligibility flow's auto-advance cue. */
  onComplete?: (fields: WizardExtractedFields) => void;
  /** The user chose the manual-entry escape (or the session died) — show the manual form. */
  onSkip?: () => void;
  /** Text of the escape link under every phase. Defaults to "Enter insurance info manually". */
  skipLabel?: string;
  /** Called as the phone number is typed, so later steps can reuse it. */
  onPhoneChange?: (phone: string) => void;
  /** When set, the person must opt in to the AI reading their photos before the code is sent. */
  consent?: Consent;
};

const SkipLabel = React.createContext("Enter insurance info manually");
const PhoneChange = React.createContext<((phone: string) => void) | undefined>(undefined);
type Consent = { checked: boolean; onChange: (v: boolean) => void };
const RequireConsent = React.createContext<Consent | undefined>(undefined);

type Phase = "phone" | "otp" | "handshake" | "review" | "done";

/** The 50 state names for the review select (extractor emits 2-letter codes). */
const STATE_NAMES = Object.values(US_STATE_NAME_BY_ABBR).sort();

function formatPhone(v: string): string {
  const digits = v.replace(/\D/g, "").slice(0, 10);
  if (digits.length >= 6)
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  if (digits.length >= 3) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return digits;
}

// ============ Card idioms (match InsuranceStep / shared.tsx) ============
const LF = "#4a2d9c";
const title = "text-[17px] leading-6 font-[550]";
const body = "text-ink-2 text-[14px] leading-5";
const meta = "text-muted-foreground text-[13px] leading-[18px]";
const errorText = "text-destructive text-[13px] leading-5";
const linkButton =
  "rounded-md text-[14px] font-medium underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
// ui/input's look, for the native <select>s.
const selectClass =
  "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-base shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm";
const qrSize = "size-[224px] sm:size-[256px]";

/** The card's purple Continue pill, with the tap press (0.97, normal speed). Shows `hint` under it while disabled. */
function Pill({
  hint,
  children,
  ...props
}: Omit<React.ComponentProps<"button">, "className" | "style"> & {
  hint?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        {...props}
        className="focus-visible:outline-ring h-12 w-full rounded-full text-[16px] font-medium text-white transition-[opacity,scale] duration-[120ms] ease-out focus-visible:outline-2 focus-visible:outline-offset-2 enabled:active:scale-[0.97] disabled:opacity-50 motion-reduce:active:scale-100"
        style={{ background: LF }}
      >
        {children}
      </button>
      {props.disabled && hint ? (
        <span className="text-muted-foreground text-center text-[12px]">
          {hint}
        </span>
      ) : null}
    </div>
  );
}

/** A purple underlined link button; disabled reads as plain muted text. */
function LinkButton({
  disabled,
  ...props
}: Omit<React.ComponentProps<"button">, "className" | "style">) {
  return (
    <button
      type="button"
      disabled={disabled}
      {...props}
      className={cn(
        linkButton,
        "disabled:text-muted-foreground disabled:no-underline",
      )}
      style={disabled ? undefined : { color: LF }}
    />
  );
}

function Labeled({
  text,
  htmlFor,
  optional,
  flagNote,
  children,
}: {
  text: string;
  htmlFor: string;
  optional?: boolean;
  /** Id for a "please double-check" note under a field extraction wasn't sure about (outside the label, so it isn't part of the name). */
  flagNote?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-ink-2 text-[13px]">
        {text}{" "}
        {optional && <span className="text-muted-foreground">(optional)</span>}
      </label>
      {children}
      {flagNote ? (
        <span id={flagNote} className="text-caution-text text-[12px] leading-4">
          Please double-check
        </span>
      ) : null}
    </div>
  );
}

/** Something that appears inside a screen that is already showing (an error, a button): the flow's block rise. */
function Reveal({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduce ? tween.fade : { duration: flow.in, ease: easeOut }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/** The panel's one way out, in every phase: the original two-photo upload layout. */
function ManualLink({ onClick }: { onClick: () => void }) {
  return (
    <FlowItem className="flex justify-center">
      <LinkButton onClick={onClick}>{React.useContext(SkipLabel)}</LinkButton>
    </FlowItem>
  );
}

/** CheckingScreen's in-progress ring; reduced motion leaves it still. */
function Spinner() {
  return (
    <span
      aria-hidden
      className="border-border size-4 shrink-0 rounded-full border-2 border-t-[#4a2d9c] motion-safe:animate-spin"
    />
  );
}

/** CheckingScreen's done mark. */
function CheckDot() {
  return (
    <span
      aria-hidden
      className="grid size-5 shrink-0 place-items-center rounded-full text-white"
      style={{ background: LF }}
    >
      <Check className="size-3" strokeWidth={3} />
    </span>
  );
}

// ============ Sub-state A: phone input ============
function PhoneSubA({
  onSession,
  onSkip,
}: {
  onSession: (token: string, devBypassActive: boolean, phone: string) => void;
  onSkip: () => void;
}) {
  const onPhoneChange = React.useContext(PhoneChange);
  const consent = React.useContext(RequireConsent);
  const [phone, setPhone] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [sendError, setSendError] = React.useState<string | null>(null);

  const handleSend = async () => {
    if (phone.replace(/\D/g, "").length < 10) {
      setSendError("Please enter a valid phone number");
      return;
    }
    setSending(true);
    setSendError(null);
    try {
      const res = await fetch("/api/id-capture/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.ok) {
        onSession(body.data.sessionToken, body.data.devBypassActive, phone);
        return;
      }
      setSending(false);
      setSendError(body?.error?.message ?? "Couldn't send the code. Try again.");
    } catch {
      setSending(false);
      setSendError("Couldn't send the code. Try again.");
    }
  };

  return (
    <FlowScreen className="flex flex-col gap-4">
      <FlowItem className="flex flex-col gap-1">
        <h2 className={title}>Add your card from your phone</h2>
        <p className={body}>
          We&apos;ll text you a code to confirm it&apos;s you, then show a QR
          code that opens your phone&apos;s camera.
        </p>
      </FlowItem>
      <FlowItem>
        <Labeled text="Phone number" htmlFor="capture-phone-input">
          <Input
            id="capture-phone-input"
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            placeholder="(555) 123-4567"
            value={phone}
            onChange={(e) => {
              const next = formatPhone(e.target.value);
              setPhone(next);
              onPhoneChange?.(next);
            }}
            aria-invalid={sendError ? true : undefined}
            aria-describedby={sendError ? "capture-phone-error" : undefined}
            className="tabular-nums"
          />
        </Labeled>
        {sendError ? (
          <Reveal>
            <p
              id="capture-phone-error"
              role="alert"
              className={cn(errorText, "mt-1.5")}
            >
              {sendError}
            </p>
          </Reveal>
        ) : null}
      </FlowItem>
      {consent ? (
        <FlowItem>
          <CardReadConsent kind="documents" checked={consent.checked} onChange={consent.onChange} />
        </FlowItem>
      ) : null}
      <FlowItem>
        <Pill
          disabled={sending || (consent !== undefined && !consent.checked)}
          hint="Tick the box to read your card automatically, or enter your details instead"
          onClick={handleSend}
        >
          {sending ? "Sending…" : "Send verification code"}
        </Pill>
      </FlowItem>
      <ManualLink onClick={onSkip} />
    </FlowScreen>
  );
}

// ============ Sub-state B: OTP ============
function PhoneSubB({
  token,
  phone,
  devBypassActive,
  onVerified,
  onBack,
  onSkip,
}: {
  token: string;
  phone: string;
  devBypassActive: boolean;
  onVerified: () => void;
  onBack: () => void;
  onSkip: () => void;
}) {
  const inputsRef = React.useRef<Array<HTMLInputElement | null>>([]);
  const [digits, setDigits] = React.useState<string[]>(["", "", "", "", "", ""]);
  const [otpError, setOtpError] = React.useState<string | null>(null);
  const [secsLeft, setSecsLeft] = React.useState(30);
  const [resending, setResending] = React.useState(false);

  React.useEffect(() => {
    const interval = setInterval(() => {
      setSecsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    inputsRef.current[0]?.focus();
    return () => clearInterval(interval);
  }, []);

  // Auto-verify once all 6 digits are in (wellthii PhoneSubB idiom).
  React.useEffect(() => {
    const code = digits.join("");
    if (code.length !== 6) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/id-capture/sessions/${token}/otp/verify`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code }),
          },
        );
        const body = await res.json().catch(() => null);
        if (cancelled) return;
        if (res.ok && body?.ok) {
          onVerified();
        } else {
          setOtpError(
            body?.error?.message ?? "That code isn't right. Try again.",
          );
          setDigits(["", "", "", "", "", ""]);
          inputsRef.current[0]?.focus();
        }
      } catch {
        if (cancelled) return;
        setOtpError("Couldn't verify the code. Check your connection.");
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [digits, token]);

  const handleResend = async () => {
    setResending(true);
    try {
      const res = await fetch(
        `/api/id-capture/sessions/${token}/otp/resend`,
        { method: "POST" },
      );
      const body = await res.json().catch(() => null);
      if (res.ok && body?.ok) {
        setSecsLeft(30);
        setOtpError(null);
      } else {
        setOtpError(body?.error?.message ?? "Couldn't resend the code.");
      }
    } catch {
      setOtpError("Couldn't resend the code. Check your connection.");
    } finally {
      setResending(false);
    }
  };

  const setDigit = (index: number, value: string) => {
    const next = [...digits];
    next[index] = value.replace(/\D/g, "").slice(-1);
    setDigits(next);
    if (value && index < 5) inputsRef.current[index + 1]?.focus();
  };

  // The error marks the cleared boxes until the next code is typed.
  const invalid = otpError !== null && digits.every((d) => d === "");

  return (
    <FlowScreen className="flex flex-col gap-4">
      <FlowItem className="flex flex-col gap-1">
        <h2 id="capture-otp-title" className={title}>
          Enter your code
        </h2>
        <p id="capture-otp-desc" className={body}>
          We texted a 6-digit code to{" "}
          <span className="text-foreground font-medium tabular-nums">
            {phone}
          </span>
          .
          {devBypassActive ? (
            <span className="text-muted-foreground">
              {" "}
              Dev mode: use 123456.
            </span>
          ) : null}
        </p>
      </FlowItem>
      <FlowItem>
        <div
          role="group"
          aria-labelledby="capture-otp-title"
          aria-describedby={
            otpError ? "capture-otp-desc capture-otp-error" : "capture-otp-desc"
          }
          className="flex gap-2"
        >
          {digits.map((digit, index) => (
            <input
              key={index}
              ref={(el) => {
                inputsRef.current[index] = el;
              }}
              aria-label={`Digit ${index + 1} of 6`}
              aria-invalid={invalid || undefined}
              className="border-input focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 h-12 w-11 min-w-0 rounded-md border bg-transparent text-center font-mono text-[20px] font-medium tabular-nums shadow-xs transition-[color,box-shadow,border-color] outline-none focus-visible:ring-3 aria-invalid:ring-3"
              inputMode="numeric"
              autoComplete={index === 0 ? "one-time-code" : "off"}
              value={digit}
              onChange={(e) => setDigit(index, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Backspace" && !digits[index] && index > 0) {
                  inputsRef.current[index - 1]?.focus();
                }
              }}
            />
          ))}
        </div>
        {otpError ? (
          <Reveal>
            <p
              id="capture-otp-error"
              role="alert"
              className={cn(errorText, "mt-2")}
            >
              {otpError}
            </p>
          </Reveal>
        ) : null}
      </FlowItem>
      <FlowItem className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <LinkButton disabled={resending || secsLeft > 0} onClick={handleResend}>
          {resending
            ? "Sending…"
            : secsLeft > 0
              ? `Resend code in ${secsLeft}s`
              : "Resend code"}
        </LinkButton>
        <LinkButton onClick={onBack}>Use a different number</LinkButton>
      </FlowItem>
      <ManualLink onClick={onSkip} />
    </FlowScreen>
  );
}

// ============ Sub-state C: handshake (QR + poll) ============
function HandshakeSubC({
  token,
  phone,
  onAdvance,
  onSkip,
}: {
  token: string;
  phone: string;
  /** False when the panel has already moved on (the user skipped while a poll was in flight). */
  onAdvance: (job: {
    fields: WizardExtractedFields;
    flagged: string[];
  }) => boolean;
  onSkip: () => void;
}) {
  const hook = useIdCaptureSession(token);

  const narrative: SyncNarrative = deriveSyncNarrative({
    status: hook.status ?? "awaiting_upload",
    documents: [],
    documentCount: hook.documentCount,
    documentRequired: Math.max(hook.documentRequired, 1),
    extractionJob: hook.extractionJob,
  } satisfies UploadStatusData);

  const [qrSvgDataUri, setQrSvgDataUri] = React.useState<string | null>(null);
  const [expiresAt, setExpiresAt] = React.useState<number | null>(null);
  const [smsAvailable, setSmsAvailable] = React.useState(false);
  const [phase, setPhase] = React.useState<"loading" | "active" | "expired">(
    "loading",
  );
  const [expiryWarning, setExpiryWarning] = React.useState(false);
  const [regenerating, setRegenerating] = React.useState(false);
  const [error, setError] = React.useState<
    "ISSUE_FAILED" | "REGEN_FAILED" | "NOT_ELIGIBLE" | "ALREADY_CONSUMED" | null
  >(null);
  const [retrying, setRetrying] = React.useState(false);
  const [retryError, setRetryError] = React.useState<string | null>(null);

  const warnTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const expireTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  // Exactly-once handoff issuance per token (wellthii issueRequestRef idiom:
  // StrictMode double-mount would otherwise double-POST and the second
  // issuance would invalidate the first QR).
  const issueRequestRef = React.useRef<{
    token: string;
    promise: Promise<{ ok: boolean; body: unknown }>;
  } | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    if (issueRequestRef.current?.token !== token) {
      issueRequestRef.current = {
        token,
        promise: fetch(`/api/id-capture/sessions/${token}/handoff`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId: token }),
        }).then(async (res) => ({
          ok: res.ok,
          body: (await res.json().catch(() => null)) as unknown,
        })),
      };
    }
    issueRequestRef.current.promise.then(
      ({ ok, body }) => {
        if (cancelled) return;
        const payload = body as {
          ok?: boolean;
          data?: { qrSvgDataUri: string; expiresAt: string; smsAvailable: boolean };
          error?: { code?: string };
        } | null;
        if (ok && payload?.ok && payload.data) {
          setQrSvgDataUri(payload.data.qrSvgDataUri);
          setExpiresAt(new Date(payload.data.expiresAt).getTime());
          setSmsAvailable(payload.data.smsAvailable);
          setPhase("active");
        } else {
          setError(
            payload?.error?.code === "NOT_ELIGIBLE"
              ? "NOT_ELIGIBLE"
              : payload?.error?.code === "ALREADY_CONSUMED"
                ? "ALREADY_CONSUMED"
                : "ISSUE_FAILED",
          );
        }
      },
      () => {
        if (cancelled) return;
        issueRequestRef.current = null;
        setError("ISSUE_FAILED");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [token]);

  // Expiry timers: two setTimeouts, no 1Hz tick (wellthii N-04).
  React.useEffect(() => {
    if (expiresAt === null) return;
    const clearTimers = () => {
      if (warnTimerRef.current) clearTimeout(warnTimerRef.current);
      if (expireTimerRef.current) clearTimeout(expireTimerRef.current);
      warnTimerRef.current = null;
      expireTimerRef.current = null;
    };
    const schedule = () => {
      clearTimers();
      const msToExpiry = expiresAt - Date.now();
      const msToWarning = expiresAt - 120_000 - Date.now();
      if (msToExpiry <= 0) {
        setPhase("expired");
        return;
      }
      if (msToWarning <= 0) {
        setExpiryWarning(true);
      } else {
        warnTimerRef.current = setTimeout(() => setExpiryWarning(true), msToWarning);
      }
      expireTimerRef.current = setTimeout(() => setPhase("expired"), msToExpiry);
    };
    schedule();
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") schedule();
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      clearTimers();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [expiresAt]);

  // Exactly-once advance: session -> review fires onPrefill through the
  // parent and unmounts this sub-state, so the fields + flags must ride in
  // THIS call (wellthii REVW-01 comment, verbatim concern).
  const advanceLatchRef = React.useRef<{ token: string } | null>(null);
  React.useEffect(() => {
    if (!narrative.advance) return;
    if (advanceLatchRef.current?.token === token) return;
    advanceLatchRef.current = { token };
    const job = hook.extractionJob;
    const advanced = onAdvance({
      fields: toWizardExtracted(job?.extractedFields ?? null),
      flagged: job?.flaggedFields ?? [],
    });
    // Skipped while this poll was in flight: the session is cancelled, so no ack after it.
    if (!advanced) return;
    // Consumption ack, fire-and-forget — failed ack never blocks the advance.
    fetch(`/api/id-capture/sessions/${token}/extraction/ack`, {
      method: "POST",
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [narrative.advance, token, hook.extractionJob]);

  const handleRegenerate = async () => {
    setRegenerating(true);
    setError(null);
    try {
      const res = await fetch(`/api/id-capture/sessions/${token}/handoff`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: token }),
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        data?: { qrSvgDataUri: string; expiresAt: string; smsAvailable: boolean };
        error?: { code?: string };
      } | null;
      if (res.ok && body?.ok && body.data) {
        setQrSvgDataUri(body.data.qrSvgDataUri);
        setExpiresAt(new Date(body.data.expiresAt).getTime());
        setPhase("active");
        setExpiryWarning(false);
      } else {
        setError("REGEN_FAILED");
      }
    } catch {
      setError("REGEN_FAILED");
    } finally {
      setRegenerating(false);
    }
  };

  const handleSkip = () => {
    if (warnTimerRef.current) clearTimeout(warnTimerRef.current);
    if (expireTimerRef.current) clearTimeout(expireTimerRef.current);
    fetch(`/api/id-capture/sessions/${token}/cancel`, {
      method: "POST",
    }).catch(() => {});
    onSkip();
  };

  // Retry after a failed extraction job: POST extract, then resume the hook.
  const handleRetry = async () => {
    setRetrying(true);
    setRetryError(null);
    try {
      const res = await fetch(`/api/id-capture/sessions/${token}/extract`, {
        method: "POST",
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: { message?: string };
      } | null;
      if (res.ok && body?.ok) {
        hook.resume();
        setRetrying(false);
        return;
      }
      setRetrying(false);
      if (body?.error?.message) setRetryError(body.error.message);
    } catch {
      setRetrying(false);
    }
  };

  const hasQr = qrSvgDataUri !== null;
  const showSkeleton = phase === "loading" && !hasQr && error === null;
  const showPlaque = hasQr;
  const docsComplete =
    hook.documentCount >= Math.max(hook.documentRequired, 1);
  const showStatusRow =
    phase === "active" || (phase === "loading" && error === null);
  const statusLine =
    phase === "loading" && !hasQr
      ? "Preparing your secure code..."
      : (narrative.statusRow ?? "");
  const showRegenerateButton =
    phase === "expired" && !docsComplete && (error === null || error === "REGEN_FAILED");
  const showTryAgainButton = error === "ISSUE_FAILED";

  // Which view of the handshake shows: the live code, the dead one, or "received". Each swap is a
  // fade-through, so the card's height springs instead of jumping.
  const view = docsComplete
    ? "received"
    : phase === "expired"
      ? "expired"
      : "scan";
  // One live region for the whole handshake: a region that mounts with its text already in it is often not announced.
  const live = showStatusRow
    ? [statusLine, narrative.narration].filter(Boolean).join(" ")
    : "";
  // The received view's title holds its last line: at "review" the status row clears just as the view
  // leaves, and dropping the line then would dip the card's height mid-transition.
  const [heldStatus, setHeldStatus] = React.useState(statusLine);
  if (statusLine && statusLine !== heldStatus) setHeldStatus(statusLine);
  // Extraction still running (not ready, not failed).
  const working =
    narrative.narration !== null &&
    !narrative.failure &&
    hook.extractionJob?.status !== "complete";

  return (
    <FlowScreen className="flex flex-col gap-4">
      <div
        role="group"
        aria-labelledby="capture-qr-title"
        className="flex flex-col gap-4"
      >
        <p role="status" aria-live="polite" className="sr-only">
          {live}
        </p>
        <AnimatePresence mode="wait">
          {view === "scan" ? (
            <FlowScreen key="scan" className="flex flex-col gap-4">
              <FlowItem className="flex flex-col gap-1">
                <h2 id="capture-qr-title" className={title}>
                  Scan this code with your phone
                </h2>
                <p className={body}>
                  Point your phone&apos;s camera at the code to photograph your
                  ID and insurance card. Keep this window open — you&apos;ll
                  finish here.
                </p>
              </FlowItem>
              {showSkeleton || showPlaque ? (
                <FlowItem className="bg-secondary flex flex-col items-center gap-3 rounded-xl px-4 py-5 text-center">
                  <div className="ring-border rounded-md bg-white p-3 ring-1">
                    {showPlaque ? (
                      <motion.img
                        className={cn("block", qrSize)}
                        width={256}
                        height={256}
                        src={qrSvgDataUri ?? undefined}
                        alt=""
                        aria-hidden="true"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={tween.crossfade}
                      />
                    ) : (
                      <div
                        className={cn(
                          "bg-secondary rounded-sm motion-safe:animate-pulse",
                          qrSize,
                        )}
                      />
                    )}
                  </div>
                  {showStatusRow && statusLine ? (
                    <p
                      aria-hidden
                      className="text-ink-2 flex items-center gap-2 text-[14px] leading-5 font-medium"
                    >
                      <Spinner />
                      {statusLine}
                    </p>
                  ) : null}
                  {phase === "active" ? (
                    <Reveal>
                      <p className={cn(meta, "max-w-[36ch] text-balance")}>
                        <span
                          className={
                            expiryWarning ? "text-caution-text" : undefined
                          }
                        >
                          {expiryWarning
                            ? "This code expires in less than 2 minutes."
                            : "This code works for the next 15 minutes."}
                        </span>
                        {smsAvailable ? (
                          <>
                            {" "}
                            We also texted this link to{" "}
                            <span className="text-ink-2 font-medium tabular-nums">
                              {phone}
                            </span>
                            .
                          </>
                        ) : null}
                      </p>
                    </Reveal>
                  ) : null}
                </FlowItem>
              ) : null}
            </FlowScreen>
          ) : view === "expired" ? (
            <FlowScreen key="expired" className="flex flex-col gap-4">
              <FlowItem className="flex flex-col gap-1">
                <h2 id="capture-qr-title" className={title}>
                  This code expired
                </h2>
                <p className={body}>
                  Codes expire after 15 minutes for your security. Get a new one
                  to keep going on your phone.
                </p>
              </FlowItem>
              {showPlaque ? (
                <FlowItem className="bg-secondary flex justify-center rounded-xl px-4 py-5">
                  <div className="ring-border relative rounded-md bg-white p-3 ring-1">
                    {/* eslint-disable-next-line @next/next/no-img-element -- a data URI from the handoff response */}
                    <img
                      className={cn("block opacity-[0.18] grayscale", qrSize)}
                      width={256}
                      height={256}
                      src={qrSvgDataUri ?? undefined}
                      alt=""
                      aria-hidden="true"
                    />
                    <span className="text-foreground ring-border absolute top-1/2 left-1/2 -translate-1/2 rounded-full bg-white px-3 py-1 text-[13px] font-medium whitespace-nowrap shadow-[var(--shadow-rest)] ring-1">
                      Code expired
                    </span>
                  </div>
                </FlowItem>
              ) : null}
              {showRegenerateButton ? (
                <FlowItem>
                  <Pill disabled={regenerating} onClick={handleRegenerate}>
                    {regenerating ? "Getting a new code…" : "Get a new code"}
                  </Pill>
                </FlowItem>
              ) : null}
            </FlowScreen>
          ) : (
            <FlowScreen key="received" className="flex flex-col gap-4">
              <FlowItem className="flex flex-col gap-1">
                {showStatusRow && heldStatus ? (
                  <h2
                    id="capture-qr-title"
                    className={cn(title, "flex items-center gap-2")}
                  >
                    <CheckDot />
                    {heldStatus}
                  </h2>
                ) : null}
                {showStatusRow && narrative.narration ? (
                  <p
                    aria-hidden
                    className={cn(body, "flex items-center gap-2")}
                  >
                    <span className="grid size-5 shrink-0 place-items-center">
                      {working ? <Spinner /> : null}
                    </span>
                    {narrative.narration}
                  </p>
                ) : null}
              </FlowItem>
              {narrative.failure ? (
                <Reveal className="flex flex-col gap-3">
                  <p role="alert" className={errorText}>
                    {retryError ?? narrative.failure.message}
                    {narrative.failure.code === "DOC_TYPE_REJECTED" ? (
                      <> Retake the photo on your phone to try again.</>
                    ) : null}
                  </p>
                  {narrative.failure.retryable ? (
                    <Pill disabled={retrying} onClick={handleRetry}>
                      {retrying ? "Extracting your details…" : "Try again"}
                    </Pill>
                  ) : null}
                </Reveal>
              ) : null}
            </FlowScreen>
          )}
        </AnimatePresence>

        {hook.unauthorized ? (
          <Reveal>
            <p role="alert" className={errorText}>
              Session expired or invalid. Please start over.
            </p>
          </Reveal>
        ) : null}
        {error === "ISSUE_FAILED" ? (
          <Reveal>
            <p role="alert" className={errorText}>
              Couldn&apos;t create your secure code. Try again.
            </p>
          </Reveal>
        ) : null}
        {error === "REGEN_FAILED" ? (
          <Reveal>
            <p role="alert" className={errorText}>
              Couldn&apos;t get a new code. Try again.
            </p>
          </Reveal>
        ) : null}
        {error === "NOT_ELIGIBLE" ? (
          <Reveal>
            <p role="alert" className={errorText}>
              This session has ended. Start over to try again, or enter your
              information manually.
            </p>
          </Reveal>
        ) : null}
        {error === "ALREADY_CONSUMED" ? (
          <Reveal>
            <p role="alert" className={errorText}>
              Your phone already scanned this code. Keep going there — you
              don&apos;t need a new one.
            </p>
          </Reveal>
        ) : null}

        {error === "NOT_ELIGIBLE" || hook.unauthorized ? (
          <Reveal>
            <Pill onClick={handleSkip}>Start over</Pill>
          </Reveal>
        ) : null}
        {showTryAgainButton ? (
          <Reveal>
            <Pill disabled={regenerating} onClick={handleRegenerate}>
              {regenerating ? "Getting a new code…" : "Try again"}
            </Pill>
          </Reveal>
        ) : null}
      </div>
      <ManualLink onClick={handleSkip} />
    </FlowScreen>
  );
}

// ============ Sub-state D: extraction review ============
function ReviewSubD({
  token,
  fields,
  flagged,
  onConfirmed,
  onSkip,
}: {
  token: string;
  fields: WizardExtractedFields;
  flagged: string[];
  onConfirmed: (fields: WizardExtractedFields) => void;
  onSkip: () => void;
}) {
  const [ext, setExt] = React.useState(fields);
  const [addr, setAddr] = React.useState(() => ({
    ...splitAddressLine(fields.address, fields.city, fields.zip),
    state: fields.state,
  }));
  const [confirming, setConfirming] = React.useState(false);
  const [confirmError, setConfirmError] = React.useState<string | null>(null);

  const flaggedSet = React.useMemo(() => new Set(flagged), [flagged]);
  const [touched, setTouched] = React.useState<Set<string>>(new Set());

  const mark = (key: string) =>
    setTouched((prev) => new Set(prev).add(key));
  const isFlagged = (key: string) =>
    flaggedSet.has(key) && !touched.has(key);

  const required = [
    ext.firstName,
    ext.lastName,
    ext.sex,
    ext.dob,
    addr.street,
    addr.city,
    addr.state,
    addr.zip,
    ext.insCompany,
    ext.insMemberId,
  ];
  const canConfirm = required.every((v) => v.trim() !== "") && !confirming;

  const handleConfirm = async () => {
    setConfirming(true);
    setConfirmError(null);
    try {
      const res = await fetch(`/api/id-capture/sessions/${token}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: ext.firstName.trim(),
          lastName: ext.lastName.trim(),
          sex: ext.sex,
          dob: ext.dob,
          address: {
            street: addr.street.trim(),
            apt: addr.apt.trim(),
            city: addr.city.trim(),
            state: addr.state,
            zip: addr.zip.trim(),
          },
          insCompany: ext.insCompany.trim(),
          insMemberId: ext.insMemberId.trim(),
        }),
      });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.ok) {
        onConfirmed(ext);
        return;
      }
      setConfirming(false);
      setConfirmError(body?.error?.message ?? "Couldn't save. Try again.");
    } catch {
      setConfirming(false);
      setConfirmError("Couldn't save. Check your connection.");
    }
  };

  // A field extraction wasn't sure about gets a caution border and a note (color alone isn't enough).
  const flagId = (key: string, id: string) =>
    isFlagged(key) ? `${id}-flag` : undefined;
  const flagClass = (key: string) =>
    isFlagged(key) ? "border-caution" : undefined;

  return (
    <FlowScreen className="flex flex-col gap-4">
      <FlowItem className="flex flex-col gap-1">
        <h2 className={title}>Review your details</h2>
        <p className={body}>
          Here&apos;s what we read from your documents. Fix anything that&apos;s
          wrong before continuing.
          {flagged.length > 0
            ? " We marked the ones we weren't sure about."
            : null}
        </p>
      </FlowItem>

      <FlowItem className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <Labeled
            text="Insurance company"
            htmlFor="capture-review-insco"
            flagNote={flagId("insCompany", "capture-review-insco")}
          >
            <Input
              id="capture-review-insco"
              required
              autoComplete="off"
              className={flagClass("insCompany")}
              aria-describedby={flagId("insCompany", "capture-review-insco")}
              value={ext.insCompany}
              onChange={(e) => {
                mark("insCompany");
                setExt((p) => ({ ...p, insCompany: e.target.value }));
              }}
            />
          </Labeled>
        </div>
        <Labeled
          text="Member ID"
          htmlFor="capture-review-mid"
          flagNote={flagId("insMemberId", "capture-review-mid")}
        >
          <Input
            id="capture-review-mid"
            required
            autoComplete="off"
            spellCheck={false}
            className={cn("font-mono", flagClass("insMemberId"))}
            aria-describedby={flagId("insMemberId", "capture-review-mid")}
            value={ext.insMemberId}
            onChange={(e) => {
              mark("insMemberId");
              setExt((p) => ({ ...p, insMemberId: e.target.value }));
            }}
          />
        </Labeled>
        <Labeled
          text="Group number"
          htmlFor="capture-review-grp"
          optional
          flagNote={flagId("insGroupNumber", "capture-review-grp")}
        >
          <Input
            id="capture-review-grp"
            autoComplete="off"
            spellCheck={false}
            className={cn("font-mono", flagClass("insGroupNumber"))}
            aria-describedby={flagId("insGroupNumber", "capture-review-grp")}
            value={ext.insGroupNumber}
            onChange={(e) => {
              mark("insGroupNumber");
              setExt((p) => ({ ...p, insGroupNumber: e.target.value }));
            }}
          />
        </Labeled>
      </FlowItem>

      <FlowItem className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <Labeled
            text="First name"
            htmlFor="capture-review-first"
            flagNote={flagId("firstName", "capture-review-first")}
          >
            <Input
              id="capture-review-first"
              required
              autoComplete="given-name"
              className={flagClass("firstName")}
              aria-describedby={flagId("firstName", "capture-review-first")}
              value={ext.firstName}
              onChange={(e) => {
                mark("firstName");
                setExt((p) => ({ ...p, firstName: e.target.value }));
              }}
            />
          </Labeled>
          <Labeled
            text="Last name"
            htmlFor="capture-review-last"
            flagNote={flagId("lastName", "capture-review-last")}
          >
            <Input
              id="capture-review-last"
              required
              autoComplete="family-name"
              className={flagClass("lastName")}
              aria-describedby={flagId("lastName", "capture-review-last")}
              value={ext.lastName}
              onChange={(e) => {
                mark("lastName");
                setExt((p) => ({ ...p, lastName: e.target.value }));
              }}
            />
          </Labeled>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Labeled
            text="Sex"
            htmlFor="capture-review-sex"
            flagNote={flagId("sex", "capture-review-sex")}
          >
            <select
              id="capture-review-sex"
              required
              className={cn(selectClass, flagClass("sex"))}
              aria-describedby={flagId("sex", "capture-review-sex")}
              value={ext.sex}
              onChange={(e) => {
                mark("sex");
                setExt((p) => ({ ...p, sex: e.target.value }));
              }}
            >
              <option value="">Select…</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
            </select>
          </Labeled>
          <Labeled
            text="Date of birth"
            htmlFor="capture-review-dob"
            flagNote={flagId("dob", "capture-review-dob")}
          >
            <Input
              id="capture-review-dob"
              type="date"
              required
              className={cn("tabular-nums", flagClass("dob"))}
              aria-describedby={flagId("dob", "capture-review-dob")}
              value={ext.dob}
              onChange={(e) => {
                mark("dob");
                setExt((p) => ({ ...p, dob: e.target.value }));
              }}
            />
          </Labeled>
        </div>
      </FlowItem>

      <FlowItem className="flex flex-col gap-3">
        <Labeled
          text="Street address"
          htmlFor="capture-review-street"
          flagNote={flagId("address", "capture-review-street")}
        >
          <Input
            id="capture-review-street"
            required
            autoComplete="off"
            className={flagClass("address")}
            aria-describedby={flagId("address", "capture-review-street")}
            value={addr.street}
            onChange={(e) => {
              mark("address");
              setAddr((p) => ({ ...p, street: e.target.value }));
            }}
          />
        </Labeled>
        <div className="grid grid-cols-[2fr_1fr_1fr] gap-3">
          <Labeled text="City" htmlFor="capture-review-city">
            <Input
              id="capture-review-city"
              required
              autoComplete="off"
              value={addr.city}
              onChange={(e) => setAddr((p) => ({ ...p, city: e.target.value }))}
            />
          </Labeled>
          <Labeled
            text="State"
            htmlFor="capture-review-state"
            flagNote={flagId("state", "capture-review-state")}
          >
            <select
              id="capture-review-state"
              required
              className={cn(selectClass, flagClass("state"))}
              aria-describedby={flagId("state", "capture-review-state")}
              value={addr.state}
              onChange={(e) => {
                mark("state");
                setAddr((p) => ({ ...p, state: e.target.value }));
              }}
            >
              <option value="">Select…</option>
              {STATE_NAMES.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </Labeled>
          <Labeled text="ZIP" htmlFor="capture-review-zip">
            <Input
              id="capture-review-zip"
              required
              autoComplete="off"
              inputMode="numeric"
              className="tabular-nums"
              value={addr.zip}
              onChange={(e) => setAddr((p) => ({ ...p, zip: e.target.value }))}
            />
          </Labeled>
        </div>
        <Labeled text="Apt / unit" htmlFor="capture-review-apt" optional>
          <Input
            id="capture-review-apt"
            autoComplete="off"
            value={addr.apt}
            onChange={(e) => setAddr((p) => ({ ...p, apt: e.target.value }))}
          />
        </Labeled>
      </FlowItem>

      {confirmError ? (
        <Reveal>
          <p role="alert" className={errorText}>
            {confirmError}
          </p>
        </Reveal>
      ) : null}

      <FlowItem>
        <Pill
          disabled={!canConfirm}
          onClick={handleConfirm}
          hint={confirming ? undefined : "Fill in every field to continue"}
        >
          {confirming ? "Saving…" : "Confirm and continue"}
        </Pill>
      </FlowItem>
      <ManualLink
        onClick={() => {
          // Same fire-and-forget cancel as the handshake's skip: a "review" session is cancellable.
          fetch(`/api/id-capture/sessions/${token}/cancel`, {
            method: "POST",
          }).catch(() => {});
          onSkip();
        }}
      />
    </FlowScreen>
  );
}

/**
 * The desktop capture panel. Self-contained: every sub-state degrades to the
 * manual form via onSkip, and the parent (eligibility flow) stays the owner
 * of the form state via onPrefill/onComplete.
 */
export function CardCapturePanel({
  onPrefill,
  onComplete,
  onSkip,
  skipLabel = "Enter insurance info manually",
  onPhoneChange,
  consent,
}: CardCapturePanelProps) {
  const [phase, setPhase] = React.useState<Phase>("phone");
  const [token, setToken] = React.useState<string | null>(null);
  const [phone, setPhone] = React.useState("");
  const [devBypassActive, setDevBypassActive] = React.useState(false);
  const [review, setReview] = React.useState<{
    fields: WizardExtractedFields;
    flagged: string[];
  } | null>(null);

  // Each phase change hands keyboard focus to the next phase's screen once the old one has left
  // (FlowScreen only takes it when focus fell to <body> with the old screen).
  const focusNext = React.useRef(false);
  const flowFocus = React.useMemo(
    () => ({
      claim: () => {
        const due = focusNext.current;
        focusNext.current = false;
        return due;
      },
    }),
    [],
  );
  // The phase as of the latest transition. A leaving sub-state keeps running through its exit
  // animation, so a request that lands after the user moved on (a verify after "Use a different
  // number", a poll after skip) must not move the panel: each child callback checks it is still current.
  const phaseRef = React.useRef<Phase>("phone");
  const go = (next: Phase) => {
    phaseRef.current = next;
    focusNext.current = true;
    setPhase(next);
  };

  const handleSkip = () => {
    phaseRef.current = "phone";
    setPhase("phone");
    setToken(null);
    setReview(null);
    onSkip?.();
  };

  return (
    <SkipLabel.Provider value={skipLabel}>
    <PhoneChange.Provider value={onPhoneChange}>
    <RequireConsent.Provider value={consent}>
    <FlowFocus.Provider value={flowFocus}>
      {/* One phase at a time, with the card's fade-through; the card's AutoHeight springs the height. */}
      <AnimatePresence mode="wait">
        {phase === "phone" ? (
          <PhoneSubA
            key="phone"
            onSession={(newToken, bypass, newPhone) => {
              if (phaseRef.current !== "phone") return;
              setToken(newToken);
              setDevBypassActive(bypass);
              setPhone(newPhone);
              go("otp");
            }}
            onSkip={handleSkip}
          />
        ) : null}

        {phase === "otp" && token ? (
          <PhoneSubB
            key="otp"
            token={token}
            phone={phone}
            devBypassActive={devBypassActive}
            onVerified={() => {
              if (phaseRef.current === "otp") go("handshake");
            }}
            // Back to phone entry, not the manual form. No cancel POST: the session is still
            // awaiting_otp, which cancelSessionForManual's guarded update never touches.
            onBack={() => {
              if (phaseRef.current !== "otp") return;
              setToken(null);
              go("phone");
            }}
            onSkip={handleSkip}
          />
        ) : null}

        {phase === "handshake" && token ? (
          <HandshakeSubC
            key="handshake"
            token={token}
            phone={phone}
            onAdvance={(result) => {
              if (phaseRef.current !== "handshake") return false;
              onPrefill?.(result.fields);
              setReview(result);
              go("review");
              return true;
            }}
            onSkip={handleSkip}
          />
        ) : null}

        {phase === "review" && token && review ? (
          <ReviewSubD
            key="review"
            token={token}
            fields={review.fields}
            flagged={review.flagged}
            onConfirmed={(fields) => {
              if (phaseRef.current !== "review") return;
              onComplete?.(fields);
              go("done");
            }}
            onSkip={handleSkip}
          />
        ) : null}

        {phase === "done" ? (
          <FlowScreen key="done">
            <div role="status" className="flex flex-col gap-1">
              <FlowItem>
                <h2 className={cn(title, "flex items-center gap-2")}>
                  <CheckDot />
                  You&apos;re all set
                </h2>
              </FlowItem>
              <FlowItem>
                <p className={body}>
                  Your information was confirmed. Continuing…
                </p>
              </FlowItem>
            </div>
          </FlowScreen>
        ) : null}
      </AnimatePresence>
    </FlowFocus.Provider>
    </RequireConsent.Provider>
    </PhoneChange.Provider>
    </SkipLabel.Provider>
  );
}
