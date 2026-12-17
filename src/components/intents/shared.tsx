"use client";

import type { CardIntent } from "@/lib/jev/types";
import { AnimatePresence, motion, useReducedMotion, useSpring, useTransform, type Transition, type Variants } from "motion/react";
import { ArrowRight, ChevronLeft, Plus, type LucideIcon } from "lucide-react";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { easeOut, flow, spring, tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

// LabFinder's purple.
const LF = "#4a2d9c";

/** Lets a card write back into the main input — the text stays the source of truth. */
export const DraftContext = createContext<{
  append: (snippet: string) => void;
  replace: (text: string) => void;
  /** Hand off to a specific card with this text, without waiting for the classifier (new booking flow). */
  go: (intent: CardIntent, text: string) => void;
} | null>(null);

/** Local state seeded from the parsed text: new text re-seeds it, edits in between stay. */
export function useSeeded<T>(value: T) {
  const [state, setState] = useState(value);
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    setPrev(value);
    setState(value);
  }
  return [state, setState] as const;
}

const placeholderClass =
  "inline-flex h-7 items-center gap-1 rounded-full border border-dashed border-line-strong px-2.5 text-[13px] font-medium whitespace-nowrap text-muted-foreground";

/**
 * A dashed chip standing in for a missing field. It is always actionable:
 * with `insert` it types the connecting word into the input ("with", "at", ", "),
 * without it, it must sit inside a trigger (a popover button) that opens an editor.
 */
export function Placeholder({ children, insert, className }: { children: ReactNode; insert?: string; className?: string }) {
  const draft = useContext(DraftContext);
  if (insert && draft) {
    return (
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => draft.append(insert)}
        className={cn(
          placeholderClass,
          "hover:border-muted-foreground hover:text-ink-2 focus-visible:outline-ring transition-[border-color,color,scale] duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-[0.96]",
          className,
        )}
      >
        <Plus className="size-3.5" aria-hidden />
        {children}
      </button>
    );
  }
  return (
    <span className={cn(placeholderClass, className)}>
      <Plus className="size-3.5" aria-hidden />
      {children}
    </span>
  );
}

/** A missing value with nothing to click: plain muted text, not a control. */
export function Missing({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("text-muted-foreground text-[15px] leading-[22px]", className)}>{children}</span>;
}

/** A soft chip for a filled field (date, time, person…). */
export function Chip({ icon: Icon, children, className }: { icon?: LucideIcon; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn("bg-secondary text-ink-2 inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium", className)}
    >
      {Icon && <Icon className="text-muted-foreground size-3.5" aria-hidden />}
      {children}
    </span>
  );
}

/** Fields stagger in 30ms apart; `layout="position"` stops text stretching during the morph. */
export function Field({ index = 0, children, className }: { index?: number; children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      layout="position"
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 6, filter: "blur(4px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={reduce ? tween.fade : { ...spring.settle, delay: 0.04 + index * 0.03 }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/** A number that springs between values, with tabular figures so widths never jitter. */
export function AnimatedNumber({ value, format, className }: { value: number; format: (n: number) => string; className?: string }) {
  const reduce = useReducedMotion();
  const mv = useSpring(value, spring.number);
  const text = useTransform(mv, (n) => format(n));
  useEffect(() => {
    if (reduce) mv.jump(value);
    else mv.set(value);
  }, [value, mv, reduce]);
  return <motion.span className={cn("tabular-nums", className)}>{text}</motion.span>;
}

/** Contextual icon swap: opacity, scale 0.25→1 and blur 4px→0 (better-ui). */
export function IconSwap({
  icon: Icon,
  className,
  iconClassName = "size-4",
}: {
  icon: LucideIcon;
  className?: string;
  iconClassName?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <span className={cn("relative inline-grid place-items-center", className)}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={Icon.displayName ?? Icon.name}
          initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.25, filter: "blur(4px)" }}
          animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.25, filter: "blur(4px)" }}
          transition={reduce ? tween.fade : tween.icon}
          className="grid place-items-center"
        >
          <Icon className={iconClassName} aria-hidden />
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export function HeroNumber({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("text-[32px] leading-9 font-[550] tracking-[-0.02em] tabular-nums", className)}>{children}</div>;
}

export function Meta({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("text-muted-foreground text-[13px] leading-[18px] font-medium", className)}>{children}</div>;
}

/** N-step progress, styled like LabFinder's checkout tabs. */
export function Steps({ names, step, onBack }: { names: readonly string[]; step: number; onBack: (() => void) | null }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex min-h-6 items-center gap-2 text-[13px] font-medium">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to the previous step"
            className="text-ink-2 hover:bg-secondary -ms-1 grid size-6 place-items-center rounded-full"
          >
            <ChevronLeft className="size-4" aria-hidden />
          </button>
        )}
        <span style={{ color: LF }}>
          Step {step} of {names.length} · {names[step - 1]}
        </span>
      </div>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${names.length}, minmax(0, 1fr))` }} aria-hidden>
        {names.map((n, i) => (
          <span key={n} className="bg-secondary h-1 rounded-full" style={i < step ? { background: LF } : undefined} />
        ))}
      </div>
    </div>
  );
}

/** Full-width purple pill; when disabled it shows `hint` underneath. */
export function ContinueButton({
  disabled,
  onClick,
  hint,
  children = "Continue",
  dark,
}: {
  disabled: boolean;
  onClick: () => void;
  hint: string;
  children?: ReactNode;
  dark?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        className="h-12 rounded-full text-[16px] font-medium text-white transition-opacity disabled:opacity-50"
        style={{ background: dark ? "#111111" : LF }}
      >
        {children}
      </button>
      {disabled && <span className="text-muted-foreground text-center text-[12px]">{hint}</span>}
    </div>
  );
}

const flowScreen: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: flow.stagger, delayChildren: flow.beat } },
  exit: { opacity: 0, y: -6, transition: { duration: flow.out, ease: easeOut } },
};
const flowItem: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: flow.in, ease: easeOut } },
};
// Reduced motion: the screen alone crossfades; items ride along, so there is no stagger.
const flowScreenReduced: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: tween.fade },
  exit: { opacity: 0, transition: tween.fade },
};

/**
 * One screen of a multi-screen card. Wrap the screens in `<AutoHeight>` and
 * `<AnimatePresence mode="wait" initial={false}>` keyed by screen: the exit plays first, then the
 * card resizes, then `FlowItem` children stagger in after a short beat.
 */
export function FlowScreen({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  const flowFocus = useContext(FlowFocus);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!flowFocus?.claim()) return;
    // Only when focus was lost with the old screen: never take it from the main input or another control.
    if (document.activeElement === null || document.activeElement === document.body) ref.current?.focus({ preventScroll: true });
  }, [flowFocus]);
  return (
    <motion.div
      ref={ref}
      tabIndex={-1}
      variants={reduce ? flowScreenReduced : flowScreen}
      initial="hidden"
      animate="show"
      exit="exit"
      className={cn("outline-none", className)}
    >
      {children}
    </motion.div>
  );
}

/**
 * A card that swaps screens marks each navigation; `claim()` returns true once per mark. The next
 * FlowScreen to mount claims it and takes keyboard focus, so focus never falls to <body> when the
 * pressed button unmounts with the old screen.
 */
export const FlowFocus = createContext<{ claim: () => boolean } | null>(null);

// Room for focus rings at the clipped edges: the box is this much larger than its content on every side.
const AUTO_HEIGHT_PAD = 4;

/**
 * Springs its height to fit its content whenever the content resizes. A card that swaps its own
 * screens needs this: MorphContainer's layout animation only runs when the shell itself re-renders,
 * so a card's internal state change would otherwise snap the card to its new size in one frame.
 * It always animates toward the latest measured height, so it can't snap back mid-transition.
 */
export function AutoHeight({ children, transition }: { children: ReactNode; transition: Transition }) {
  const reduce = useReducedMotion();
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | "auto">("auto");
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHeight(el.offsetHeight + 2 * AUTO_HEIGHT_PAD));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <motion.div
      initial={false}
      animate={{ height }}
      transition={reduce ? { duration: 0 } : transition}
      className="overflow-hidden"
      style={{ margin: -AUTO_HEIGHT_PAD, padding: AUTO_HEIGHT_PAD }}
    >
      <div ref={inner}>{children}</div>
    </motion.div>
  );
}

/** A child of `FlowScreen` that staggers in. */
export function FlowItem({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div variants={reduce ? undefined : flowItem} className={className}>
      {children}
    </motion.div>
  );
}

/** Words that reveal one after another once the screen body has settled. `accent` renders bold, in LabFinder purple. */
export function WordReveal({ text, accent, className }: { text: string; accent?: string; className?: string }) {
  const reduce = useReducedMotion();
  const from = accent ? text.indexOf(accent) : -1;
  const words = [...text.matchAll(/\S+/g)].map((m) => ({
    word: m[0],
    accented: from >= 0 && m.index < from + (accent?.length ?? 0) && m.index + m[0].length > from,
  }));
  return (
    <span className={className}>
      {words.map(({ word, accented }, i) => (
        <span key={i}>
          {i > 0 && " "}
          <motion.span
            className={cn("inline-block", accented && "font-bold")}
            style={accented ? { color: LF } : undefined}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 4, filter: "blur(3px)" }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, filter: "blur(0px)" }}
            transition={reduce ? tween.fade : { duration: flow.word, delay: flow.wordDelay + i * flow.wordStagger, ease: easeOut }}
          >
            {word}
          </motion.span>
        </span>
      ))}
    </span>
  );
}

/** Black pill with an arrow. Press scales to 0.97 and grays; `onNext` fires after a short hold, once. */
export function NextPill({ onNext, children = "Next" }: { onNext: () => void; children?: ReactNode }) {
  const reduce = useReducedMotion();
  const [held, setHeld] = useState(false);
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const press = () => {
    if (busy.current) return;
    busy.current = true;
    setHeld(true);
    timer.current = setTimeout(() => {
      busy.current = false;
      setHeld(false);
      onNext();
    }, flow.hold * 1000);
  };

  return (
    <motion.button
      type="button"
      onClick={press}
      animate={{ scale: held && !reduce ? 0.97 : 1 }}
      transition={reduce ? tween.fade : spring.snappy}
      className={cn(
        "inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 text-[16px] font-medium text-white transition-colors duration-150 ease-out",
        held ? "bg-[#6b6963]" : "bg-black",
      )}
    >
      {children}
      <ArrowRight className="size-4" aria-hidden />
    </motion.button>
  );
}

export function formatWhen(date: Date, hasTime: boolean, now = new Date()) {
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(date) - startOf(now)) / 86_400_000);
  const day =
    days === 0
      ? "Today"
      : days === 1
        ? "Tomorrow"
        : days > 1 && days < 7
          ? date.toLocaleDateString("en-US", { weekday: "long" })
          : date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  const time = hasTime ? date.toLocaleTimeString("en-US", { hour: "numeric", minute: date.getMinutes() ? "2-digit" : undefined }) : null;
  return { day, time };
}
