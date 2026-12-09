import { AlertTriangle, CheckCircle2, Clock, Monitor } from "lucide-react";

/**
 * The four terminal-state compositions for `/capture/[token]`
 * (16-UI-SPEC.md "Surface 2"). Four independent sibling components, not
 * branches inside one, so Phase 17 can carry all four forward unchanged
 * while it swaps only ReadyPlaceholder's contents. None renders a button --
 * the phone has no recovery action, and a control that navigates nowhere is
 * worse than none. Amber and grey are load-bearing (not red): expiry,
 * cancellation, and consumption are normal outcomes of a correctly-working
 * system. Red (INVALID) is reserved for the one state that means something
 * is actually wrong.
 */

export function ExpiredPanel() {
  return (
    <div className="flex flex-col items-center text-center">
      <Clock
        aria-hidden="true"
        className="mb-4 h-10 w-10 text-capture-warning"
      />
      <h1 className="mb-2 text-xl font-semibold text-capture-ink">
        This code expired
      </h1>
      <p className="text-base text-capture-ink-muted">
        Codes work for 15 minutes. On your computer, tap &quot;Get a new
        code&quot; and scan the new one.
      </p>
    </div>
  );
}

/**
 * REVW-06 (Phase 20) — the fifth sibling, shown once the desktop has confirmed.
 *
 * This is not decoration: it is the PHI-clearing mechanism. The mirror paints
 * the patient's name, date of birth, address and insurance details on a
 * handheld device, and without a terminal state to swap to, they would stay on
 * screen indefinitely after the flow had already finished somewhere else. A
 * whole-page swap removes them from the DOM rather than hiding them with CSS.
 *
 * Carries no PHI itself, and no control — consistent with the four siblings
 * above: the phone has no recovery action, and green here is correct because a
 * confirmed session is the successful outcome, not an error.
 */
export function CompletedPanel() {
  return (
    <div className="flex flex-col items-center text-center">
      <CheckCircle2
        aria-hidden="true"
        className="mb-4 h-10 w-10 text-capture-accent"
      />
      <h1 className="mb-2 text-xl font-semibold text-capture-ink">
        All set — you&apos;re done on this phone
      </h1>
      <p className="text-base text-capture-ink-muted">
        Your details were confirmed on your computer. You can close this page.
      </p>
    </div>
  );
}

export function CancelledPanel() {
  return (
    <div className="flex flex-col items-center text-center">
      <Monitor
        aria-hidden="true"
        className="mb-4 h-10 w-10 text-capture-ink-muted"
      />
      <h1 className="mb-2 text-xl font-semibold text-capture-ink">
        This session was cancelled
      </h1>
      <p className="text-base text-capture-ink-muted">
        You chose to enter your information manually on your computer. Finish up
        there — there&apos;s nothing left to do on your phone.
      </p>
    </div>
  );
}

export function ConsumedPanel() {
  return (
    <div className="flex flex-col items-center text-center">
      <CheckCircle2
        aria-hidden="true"
        className="mb-4 h-10 w-10 text-capture-ink-muted"
      />
      <h1 className="mb-2 text-xl font-semibold text-capture-ink">
        This code was already used
      </h1>
      <p className="text-base text-capture-ink-muted">
        Each code works once. If you still need to upload, get a new code on
        your computer and scan it.
      </p>
    </div>
  );
}

export function InvalidPanel() {
  return (
    <div className="flex flex-col items-center text-center">
      <AlertTriangle
        aria-hidden="true"
        className="mb-4 h-10 w-10 text-capture-error"
      />
      <h1 className="mb-2 text-xl font-semibold text-capture-ink">
        This link isn&apos;t valid
      </h1>
      <p className="text-base text-capture-ink-muted">
        Check that you scanned the code on your computer screen. If it keeps
        failing, get a new code there and try again.
      </p>
    </div>
  );
}
