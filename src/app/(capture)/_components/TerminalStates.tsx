import {
  AlertTriangle,
  Check,
  Clock,
  Monitor,
  type LucideIcon,
} from "lucide-react";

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

// Each tone is a soft tint of its hue with the icon at text contrast.
const TONES = {
  brand: "bg-lf/8 text-lf",
  positive: "bg-positive/10 text-positive-text",
  caution: "bg-caution/10 text-caution-text",
  neutral: "bg-secondary text-ink-2",
  destructive: "bg-destructive/10 text-destructive",
} as const;

/**
 * The shared layout of every message screen: a tinted icon, a title and one
 * short paragraph, centered a little above the middle of the page. Server
 * safe (no client code), so the terminal pages ship no component JS.
 */
export function StatePanel({
  icon: Icon,
  tone,
  title,
  children,
}: {
  icon: LucideIcon;
  tone: keyof typeof TONES;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="my-auto flex flex-col items-center pb-[8dvh] text-center">
      <span
        className={`mb-5 grid size-14 place-items-center rounded-full ${TONES[tone]}`}
      >
        <Icon aria-hidden="true" className="size-6" />
      </span>
      <h1 className="text-[22px] leading-7 font-[550] tracking-[-0.01em] text-balance">
        {title}
      </h1>
      <p className="mt-2 max-w-[34ch] text-[15px] leading-[22px] text-pretty text-muted-foreground">
        {children}
      </p>
    </div>
  );
}

export function ExpiredPanel() {
  return (
    <StatePanel icon={Clock} tone="caution" title="This code expired">
      Codes work for 15 minutes. On your computer, tap &quot;Get a new
      code&quot; and scan the new one.
    </StatePanel>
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
    <StatePanel
      icon={Check}
      tone="positive"
      title="All set — you're done on this phone"
    >
      Your details were confirmed on your computer. You can close this page.
    </StatePanel>
  );
}

export function CancelledPanel() {
  return (
    <StatePanel
      icon={Monitor}
      tone="neutral"
      title="This session was cancelled"
    >
      You chose to enter your information manually on your computer. Finish up
      there — there&apos;s nothing left to do on your phone.
    </StatePanel>
  );
}

export function ConsumedPanel() {
  return (
    <StatePanel icon={Check} tone="neutral" title="This code was already used">
      Each code works once. If you still need to upload, get a new code on
      your computer and scan it.
    </StatePanel>
  );
}

export function InvalidPanel() {
  return (
    <StatePanel
      icon={AlertTriangle}
      tone="destructive"
      title="This link isn't valid"
    >
      Check that you scanned the code on your computer screen. If it keeps
      failing, get a new code there and try again.
    </StatePanel>
  );
}
