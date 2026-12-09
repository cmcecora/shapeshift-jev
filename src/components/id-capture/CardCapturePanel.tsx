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
 * Styling: glp1-scope classes (handshake-panel, qr-*, extraction-panel,
 * otp-*, form-*) from @/app/glp1.scope.css — :where()-scoped, so nothing
 * leaks outside the .glp1-scope wrapper.
 */
import * as React from "react";

import "@/app/glp1.scope.css";

import { useIdCaptureSession } from "@/components/id-capture/useIdCaptureSession";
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

export type CardCapturePanelProps = {
  /** Extraction completed (session hit "review") — prefill form fields with these (editable). */
  onPrefill?: (fields: WizardExtractedFields) => void;
  /** The user confirmed the review — the eligibility flow's auto-advance cue. */
  onComplete?: (fields: WizardExtractedFields) => void;
  /** The user chose the manual-entry escape (or the session died) — show the manual form. */
  onSkip?: () => void;
};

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

// ============ Sub-state A: phone input ============
function PhoneSubA({
  onSession,
}: {
  onSession: (token: string, devBypassActive: boolean, phone: string) => void;
}) {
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
    <div>
      <div className="form-group">
        <label className="form-label" htmlFor="capture-phone-input">
          Phone Number
        </label>
        <input
          id="capture-phone-input"
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          placeholder="(555) 123-4567"
          className="form-input"
          value={phone}
          onChange={(e) => setPhone(formatPhone(e.target.value))}
        />
      </div>
      <button
        type="button"
        className="btn btn-primary"
        style={{ width: "100%" }}
        disabled={sending}
        onClick={handleSend}
      >
        {sending ? "Sending..." : "Send Verification Code"}
      </button>
      {sendError ? (
        <div className="form-error visible" role="alert">
          {sendError}
        </div>
      ) : null}
    </div>
  );
}

// ============ Sub-state B: OTP ============
function PhoneSubB({
  token,
  devBypassActive,
  onVerified,
  onBack,
}: {
  token: string;
  devBypassActive: boolean;
  onVerified: () => void;
  onBack: () => void;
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

  return (
    <div>
      <p className="step-desc">
        Enter the 6-digit code we texted to your phone.
        {devBypassActive ? " (Dev mode: use 123456)" : null}
      </p>
      <div className="otp-group">
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(el) => {
              inputsRef.current[index] = el;
            }}
            className="otp-input"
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
        <div className="form-error visible" role="alert">
          {otpError}
        </div>
      ) : null}
      <button
        type="button"
        className="btn btn-secondary"
        style={{ width: "100%" }}
        disabled={resending || secsLeft > 0}
        onClick={handleResend}
      >
        {resending
          ? "Sending..."
          : secsLeft > 0
            ? `Resend code in ${secsLeft}s`
            : "Resend code"}
      </button>
      <div className="text-center" style={{ marginTop: "var(--space-3)" }}>
        <button type="button" className="btn btn-ghost" onClick={onBack}>
          Use a different number
        </button>
      </div>
    </div>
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
  onAdvance: (job: {
    fields: WizardExtractedFields;
    flagged: string[];
  }) => void;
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
    onAdvance({
      fields: toWizardExtracted(job?.extractedFields ?? null),
      flagged: job?.flaggedFields ?? [],
    });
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

  return (
    <div>
      <div className="handshake-panel" role="group" aria-labelledby="capture-qr-title">
        <div
          className={`qr-scan-cluster${docsComplete ? " collapsed" : ""}`}
          aria-hidden={docsComplete || undefined}
        >
          <div className="qr-scan-cluster-inner">
            <svg
              width="32"
              height="32"
              viewBox="0 0 24 24"
              fill="none"
              stroke="var(--color-accent-primary)"
              strokeWidth="1.5"
              style={{ marginBottom: "var(--space-3)" }}
            >
              <rect x="5" y="2" width="14" height="20" rx="2" />
              <path d="M12 18h.01" />
            </svg>
            <h3 id="capture-qr-title" className="qr-title">
              {phase === "expired"
                ? "This code expired"
                : "Scan this code with your phone"}
            </h3>
            <p className="qr-instruction">
              {phase === "expired"
                ? "Codes expire after 15 minutes for your security. Get a new one to keep going on your phone."
                : "Point your phone's camera at the code to photograph your ID and insurance card. Keep this window open — you'll finish here."}
            </p>
            {showSkeleton ? <div className="qr-plaque qr-plaque-skeleton" /> : null}
            {showPlaque ? (
              <div className={`qr-plaque${phase === "expired" ? " qr-expired" : ""}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  className="qr-image"
                  width={256}
                  height={256}
                  src={qrSvgDataUri ?? undefined}
                  alt=""
                  aria-hidden="true"
                />
                {phase === "expired" ? (
                  <div className="qr-expired-overlay">
                    <span className="qr-expired-label">Code expired</span>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        {showStatusRow && (statusLine || narrative.narration) ? (
          <div role="status" aria-live="polite">
            <div className="handshake-status">
              <div className={"pulse-dot" + (narrative.dotSuccess ? " success" : "")} />
              <span>{statusLine}</span>
            </div>
            {narrative.narration ? (
              <p className="narration-line">{narrative.narration}</p>
            ) : null}
          </div>
        ) : null}

        {narrative.failure ? (
          <div className="form-error visible" role="alert">
            {retryError ?? narrative.failure.message}
            {narrative.failure.code === "DOC_TYPE_REJECTED" ? (
              <> Retake the photo on your phone to try again.</>
            ) : null}
          </div>
        ) : null}
        {narrative.failure && narrative.failure.retryable ? (
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: "100%" }}
            disabled={retrying}
            onClick={handleRetry}
          >
            {retrying ? "Extracting your details..." : "Try again"}
          </button>
        ) : null}
        {hook.unauthorized ? (
          <div className="form-error visible" role="alert">
            Session expired or invalid. Please start over.
          </div>
        ) : null}

        <div
          className={`qr-scan-cluster${docsComplete ? " collapsed" : ""}`}
          aria-hidden={docsComplete || undefined}
        >
          <div className="qr-scan-cluster-inner">
            {phase === "active" ? (
              <p className="qr-expiry">
                {expiryWarning
                  ? "This code expires in less than 2 minutes."
                  : "This code works for the next 15 minutes."}
              </p>
            ) : null}
            {phase === "active" && smsAvailable ? (
              <p className="qr-sms">
                We also texted this link to <strong>{phone}</strong>.
              </p>
            ) : null}
          </div>
        </div>

        {error === "ISSUE_FAILED" ? (
          <div className="form-error visible" role="alert">
            Couldn&apos;t create your secure code. Try again.
          </div>
        ) : null}
        {error === "REGEN_FAILED" ? (
          <div className="form-error visible" role="alert">
            Couldn&apos;t get a new code. Try again.
          </div>
        ) : null}
        {error === "NOT_ELIGIBLE" ? (
          <div className="form-error visible" role="alert">
            This session has ended. Start over to try again, or enter your
            information manually.
          </div>
        ) : null}
        {error === "ALREADY_CONSUMED" ? (
          <div className="form-error visible" role="alert">
            Your phone already scanned this code. Keep going there — you
            don&apos;t need a new one.
          </div>
        ) : null}

        {error === "NOT_ELIGIBLE" || hook.unauthorized ? (
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: "100%" }}
            onClick={handleSkip}
          >
            Start over
          </button>
        ) : null}
        {showTryAgainButton ? (
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: "100%" }}
            disabled={regenerating}
            onClick={handleRegenerate}
          >
            {regenerating ? "Getting a new code..." : "Try again"}
          </button>
        ) : null}
        {showRegenerateButton ? (
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: "100%" }}
            disabled={regenerating}
            onClick={handleRegenerate}
          >
            {regenerating ? "Getting a new code..." : "Get a new code"}
          </button>
        ) : null}
      </div>
      <div className="text-center mt-6 qr-skip">
        <button type="button" className="btn btn-ghost" onClick={handleSkip}>
          Skip — I&apos;ll enter my information manually
        </button>
      </div>
    </div>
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
    ...splitAddressLine(fields.address),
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

  const inputClass = (key: string) =>
    "form-input" + (isFlagged(key) ? " flagged" : "");

  return (
    <div className="extraction-panel">
      <span className="extraction-badge">Details extracted</span>
      <p className="step-desc">
        Check what we read from your documents — fix anything that&apos;s
        wrong before continuing.
      </p>

      <div className="form-group">
        <label className="form-label" htmlFor="capture-review-first">
          First name
        </label>
        <input
          id="capture-review-first"
          className={inputClass("firstName")}
          value={ext.firstName}
          onChange={(e) => {
            mark("firstName");
            setExt((p) => ({ ...p, firstName: e.target.value }));
          }}
        />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="capture-review-last">
          Last name
        </label>
        <input
          id="capture-review-last"
          className={inputClass("lastName")}
          value={ext.lastName}
          onChange={(e) => {
            mark("lastName");
            setExt((p) => ({ ...p, lastName: e.target.value }));
          }}
        />
      </div>
      <div className="form-row">
        <div className="form-group">
          <label className="form-label" htmlFor="capture-review-sex">
            Sex
          </label>
          <select
            id="capture-review-sex"
            className={inputClass("sex")}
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
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="capture-review-dob">
            Date of birth
          </label>
          <input
            id="capture-review-dob"
            type="date"
            className={inputClass("dob")}
            value={ext.dob}
            onChange={(e) => {
              mark("dob");
              setExt((p) => ({ ...p, dob: e.target.value }));
            }}
          />
        </div>
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="capture-review-street">
          Street address
        </label>
        <input
          id="capture-review-street"
          className={inputClass("address")}
          value={addr.street}
          onChange={(e) => {
            mark("address");
            setAddr((p) => ({ ...p, street: e.target.value }));
          }}
        />
      </div>
      <div className="form-row">
        <div className="form-group">
          <label className="form-label" htmlFor="capture-review-city">
            City
          </label>
          <input
            id="capture-review-city"
            className="form-input"
            value={addr.city}
            onChange={(e) => setAddr((p) => ({ ...p, city: e.target.value }))}
          />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="capture-review-apt">
            Apt / unit
          </label>
          <input
            id="capture-review-apt"
            className="form-input"
            value={addr.apt}
            onChange={(e) => setAddr((p) => ({ ...p, apt: e.target.value }))}
          />
        </div>
      </div>
      <div className="form-row">
        <div className="form-group">
          <label className="form-label" htmlFor="capture-review-state">
            State
          </label>
          <select
            id="capture-review-state"
            className={inputClass("state")}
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
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="capture-review-zip">
            ZIP
          </label>
          <input
            id="capture-review-zip"
            className="form-input"
            value={addr.zip}
            onChange={(e) => setAddr((p) => ({ ...p, zip: e.target.value }))}
          />
        </div>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label className="form-label" htmlFor="capture-review-insco">
            Insurance company
          </label>
          <input
            id="capture-review-insco"
            className={inputClass("insCompany")}
            value={ext.insCompany}
            onChange={(e) => {
              mark("insCompany");
              setExt((p) => ({ ...p, insCompany: e.target.value }));
            }}
          />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="capture-review-mid">
            Member ID
          </label>
          <input
            id="capture-review-mid"
            className={inputClass("insMemberId")}
            value={ext.insMemberId}
            onChange={(e) => {
              mark("insMemberId");
              setExt((p) => ({ ...p, insMemberId: e.target.value }));
            }}
          />
        </div>
      </div>

      {confirmError ? (
        <div className="form-error visible" role="alert">
          {confirmError}
        </div>
      ) : null}

      <button
        type="button"
        className="btn btn-primary"
        style={{ width: "100%" }}
        disabled={!canConfirm}
        onClick={handleConfirm}
      >
        {confirming ? "Saving..." : "Confirm and continue"}
      </button>
      <div className="text-center mt-3">
        <button type="button" className="btn btn-ghost" onClick={onSkip}>
          Enter my information manually instead
        </button>
      </div>
    </div>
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
}: CardCapturePanelProps) {
  const [phase, setPhase] = React.useState<Phase>("phone");
  const [token, setToken] = React.useState<string | null>(null);
  const [phone, setPhone] = React.useState("");
  const [devBypassActive, setDevBypassActive] = React.useState(false);
  const [review, setReview] = React.useState<{
    fields: WizardExtractedFields;
    flagged: string[];
  } | null>(null);

  const handleSkip = () => {
    setPhase("phone");
    setToken(null);
    setReview(null);
    onSkip?.();
  };

  return (
    <div className="glp1-scope">
      {phase === "phone" ? (
        <PhoneSubA
          onSession={(newToken, bypass, newPhone) => {
            setToken(newToken);
            setDevBypassActive(bypass);
            setPhone(newPhone);
            setPhase("otp");
          }}
        />
      ) : null}

      {phase === "otp" && token ? (
        <PhoneSubB
          token={token}
          devBypassActive={devBypassActive}
          onVerified={() => setPhase("handshake")}
          onBack={handleSkip}
        />
      ) : null}

      {phase === "handshake" && token ? (
        <HandshakeSubC
          token={token}
          phone={phone}
          onAdvance={(result) => {
            onPrefill?.(result.fields);
            setReview(result);
            setPhase("review");
          }}
          onSkip={handleSkip}
        />
      ) : null}

      {phase === "review" && token && review ? (
        <ReviewSubD
          token={token}
          fields={review.fields}
          flagged={review.flagged}
          onConfirmed={(fields) => {
            onComplete?.(fields);
            setPhase("done");
          }}
          onSkip={handleSkip}
        />
      ) : null}

      {phase === "done" ? (
        <div className="handshake-panel" role="status">
          <h3 className="qr-title">You&apos;re all set</h3>
          <p className="qr-instruction">
            Your information was confirmed. Continuing…
          </p>
        </div>
      ) : null}
    </div>
  );
}
