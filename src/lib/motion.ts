import type { Transition } from "motion/react";

export const spring = {
  morph: { type: "spring", stiffness: 380, damping: 34, mass: 0.9 },
  settle: { type: "spring", stiffness: 260, damping: 30 },
  snappy: { type: "spring", stiffness: 520, damping: 38 },
  /** Half-speed variants for step/section changes (stiffness / 4, damping / 2). */
  morphHalf: { type: "spring", stiffness: 95, damping: 17, mass: 0.9 },
  settleHalf: { type: "spring", stiffness: 65, damping: 15 },
  snappyHalf: { type: "spring", stiffness: 130, damping: 19 },
  bouncyHalf: { type: "spring", stiffness: 80, damping: 8 },
  number: { stiffness: 180, damping: 26 },
} as const satisfies Record<string, Transition | { stiffness: number; damping: number }>;

/** Strong ease-out for UI (same curve as the CSS `--ease-out` / Tailwind `ease-out`). */
export const easeOut = [0.23, 1, 0.32, 1] as const;

/**
 * Shared tweens. Exits are faster than enters and always ease-out; reduced motion keeps
 * a short opacity fade so state changes still read.
 */
export const tween = {
  /** Reduced-motion stand-in for any spring. */
  fade: { duration: 0.15, ease: easeOut },
  /** Content leaving (cards, chips, rows). */
  exit: { duration: 0.12, ease: easeOut },
  /** Swatch / placeholder crossfades. */
  crossfade: { duration: 0.24, ease: easeOut },
  /** Contextual icon swaps (better-ui): spring, no bounce. */
  icon: { type: "spring", duration: 0.3, bounce: 0 },
} as const satisfies Record<string, Transition>;

/** Half-speed screen-change timing, in seconds: exit, beat, enter, stagger, word reveal, Next hold. */
export const flow = {
  out: 0.3,
  beat: 0.1,
  in: 0.52,
  stagger: 0.09,
  wordDelay: 0.5,
  word: 0.64,
  wordStagger: 0.08,
  hold: 0.24,
} as const;
