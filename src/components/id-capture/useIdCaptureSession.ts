/**
 * SYNC-01 (D-14..D-18) — the wizard-free session polling hook.
 *
 * Owns the entire observation loop for an id-capture session: capture token
 * in, typed session state out. Polls the shipped status endpoint on the
 * locked 2→4→8→16→20s backoff ladder with ±25% jitter, stops permanently on
 * terminal states and 401s, survives tab visibility changes, and exposes
 * the retry resume path (P-07). Replaces PhoneSubC's inline fixed 2.5s poll
 * (StepPhoneVerify.tsx:459-516) in 19-05 and stays reusable in Phase 20
 * (F-6) — no wizard imports (P-01), no storage access (19-06 owns the
 * write-through effect).
 *
 * Threat model: the capture token travels only in the URL path — never in
 * query params, storage, logs, or error messages (T-19-04-01); the ladder
 * caps at 20s ± jitter with 401/terminal hard stops (T-19-04-02); the
 * optional BroadcastChannel assist is a bare wake-up signal, no payload
 * parsed, no cross-tab state trusted (T-19-04-03). Zero-log guardrail: no
 * payload content is ever logged.
 */
import * as React from "react";

import type {
  ExtractionJobStatusPayload,
  UploadStatusData,
  UploadStatusResult,
} from "../../lib/id-capture/types";

const MIN_DELAY = 2000; // ladder rung 0 — also the D-14 reset-to-2s target
const MAX_DELAY = 20000; // ladder cap (D-14)

/** D-15 terminal stop set: the four session statuses + the failed job. */
const TERMINAL_STATUSES: ReadonlySet<string> = new Set([
  "confirmed",
  "abandoned_for_manual",
  "expired",
  "review",
]);

export type IdCaptureTerminalReason =
  "confirmed" | "abandoned_for_manual" | "expired" | "review" | "job_failed";

export interface UseIdCaptureSessionOptions {
  /** D-18: optional BroadcastChannel name — bare "state changed, re-poll" assist. */
  broadcastChannel?: string;
}

export interface UseIdCaptureSessionResult {
  status: string | null;
  /**
   * SYNC-04: server truth for "this session cleared OTP", used to reopen the
   * wizard's OTP gate after a refresh. Fail-closed — false whenever the server
   * does not positively say otherwise.
   */
  otpVerified: boolean;
  documentCount: number;
  documentRequired: number;
  extractionJob: ExtractionJobStatusPayload | null;
  /** D-16: 401 hard-stop marker — the caller renders the verbatim envelope. */
  unauthorized: boolean;
  /** D-15: why polling stopped, or null while the loop is live. */
  terminalReason: IdCaptureTerminalReason | null;
  /** P-07: clear the terminal latch, reset the ladder to 2s, poll immediately. */
  resume: () => void;
  /** Manual refresh: poll immediately without clearing terminal state or resetting the ladder. */
  refresh: () => void;
}

function isTerminal(data: UploadStatusData): boolean {
  return (
    TERMINAL_STATUSES.has(data.status) ||
    data.extractionJob?.status === "failed"
  );
}

function terminalReasonFor(data: UploadStatusData): IdCaptureTerminalReason {
  if (TERMINAL_STATUSES.has(data.status)) {
    return data.status as IdCaptureTerminalReason;
  }
  return "job_failed";
}

/**
 * The SYNC-01 polling hook (D-14..D-18).
 *
 * @param token the capture session token — URL-path only, never stored or logged
 * @param options optional hook options (BroadcastChannel assist name, D-18)
 */
export function useIdCaptureSession(
  token: string | null,
  options?: UseIdCaptureSessionOptions,
): UseIdCaptureSessionResult {
  const [data, setData] = React.useState<UploadStatusData | null>(null);
  const [unauthorized, setUnauthorized] = React.useState(false);
  const [terminalReason, setTerminalReason] =
    React.useState<IdCaptureTerminalReason | null>(null);

  const cancelledRef = React.useRef(false);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const delayRef = React.useRef(MIN_DELAY);
  const lastSigRef = React.useRef("");

  /** Always-current poll for timer callbacks (avoids stale-token closures). */
  const pollRef = React.useRef<() => void>(() => {});

  /** Schedule the next tick at the current ladder rung × jitter (D-14). */
  const schedule = React.useCallback(() => {
    if (cancelledRef.current || document.visibilityState === "hidden") {
      return; // paused while hidden (D-17) — no tick may fire in a hidden tab
    }
    const jitter = 0.75 + Math.random() * 0.5; // ±25% (D-14)
    timerRef.current = setTimeout(() => {
      pollRef.current();
    }, delayRef.current * jitter);
    delayRef.current = Math.min(delayRef.current * 2, MAX_DELAY);
  }, []);

  const poll = React.useCallback(async () => {
    if (
      !token ||
      cancelledRef.current ||
      document.visibilityState === "hidden"
    ) {
      return; // null token → zero fetches, zero timers (P-06)
    }
    let res: Response;
    try {
      res = await fetch(
        `/api/id-capture/sessions/${encodeURIComponent(token)}/status`,
        { cache: "no-store" },
      );
    } catch {
      schedule(); // network failure — same as non-401: keep last-known, continue ladder
      return;
    }
    if (cancelledRef.current) return;
    if (res.status === 401) {
      setUnauthorized(true); // D-16: terminal hard-stop, never retry
      return;
    }
    const body: UploadStatusResult | null = await res.json().catch(() => null);
    if (cancelledRef.current) return;
    if (!body?.ok) {
      schedule(); // D-16: non-401 failure keeps the last-known payload and the ladder
      return;
    }
    const next = body.data;
    // D-14 reset-to-2s: any observed change in the (status, documentCount,
    // extractionJob.status) signature resets the next delay to ladder rung 0.
    const sig = [
      next.status,
      next.documentCount,
      next.extractionJob?.status ?? null,
    ].join("|");
    if (sig !== lastSigRef.current) {
      lastSigRef.current = sig;
      delayRef.current = MIN_DELAY;
    }
    setData(next);
    if (isTerminal(next)) {
      setTerminalReason(terminalReasonFor(next)); // D-15: stop permanently
      return;
    }
    setTerminalReason(null);
    schedule();
  }, [token, schedule]);

  // Latest-ref sync. Must be an effect, not a render-phase write
  // (react-hooks/refs): the only reader is the setTimeout callback in
  // `schedule`, which always fires after commit, so post-commit assignment is
  // equivalent. Declared before the lifecycle effect below so that on a `poll`
  // identity change this lands first, then that effect tears down the in-flight
  // timer and re-ticks.
  React.useEffect(() => {
    pollRef.current = poll;
  }, [poll]);

  const resume = React.useCallback(() => {
    if (!token || cancelledRef.current) return; // null token → no-op
    setTerminalReason(null); // P-07: clear the terminal latch
    delayRef.current = MIN_DELAY; // P-07: ladder back to 2s
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    poll(); // immediate poll — a subsequent terminal state stops again
  }, [token, poll]);

  const refresh = React.useCallback(() => {
    if (!token || cancelledRef.current) return;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    poll();
  }, [token, poll]);

  React.useEffect(() => {
    cancelledRef.current = false;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    // The first tick is deferred one microtask so no setState runs
    // synchronously inside the effect (react-hooks set-state-in-effect).
    // poll() awaits before any state update, so behavior is unchanged.
    queueMicrotask(poll); // D-15: first tick fires immediately on mount

    const onVisibilityChange = () => {
      if (document.visibilityState !== "hidden") {
        delayRef.current = MIN_DELAY; // D-17: re-tick resets the ladder
        if (timerRef.current) {
          clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        poll();
      }
    };
    const onPageshow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        delayRef.current = MIN_DELAY; // D-17: bfcache restore fires pageshow only
        if (timerRef.current) {
          clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        poll();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pageshow", onPageshow);

    // D-18 assist (optional, feature-checked): bare "state changed, re-poll
    // now" signal — no payload parsed, no cross-tab state trusted.
    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined" && options?.broadcastChannel) {
      channel = new BroadcastChannel(options.broadcastChannel);
      channel.onmessage = () => {
        if (timerRef.current) {
          clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        poll();
      };
    }

    return () => {
      cancelledRef.current = true; // cancelled-flag cleanup (repo idiom — no controller)
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pageshow", onPageshow);
      channel?.close();
    };
  }, [poll, options?.broadcastChannel]);

  return {
    status: data?.status ?? null,
    // SYNC-04 OTP gate. Strict === true so anything else — absent field, older
    // server, null payload — reads as NOT verified (fail-closed).
    otpVerified: data?.otpVerified === true,
    documentCount: data?.documentCount ?? 0,
    documentRequired: data?.documentRequired ?? 0,
    extractionJob: data?.extractionJob ?? null,
    unauthorized,
    terminalReason,
    resume,
    refresh,
  };
}
