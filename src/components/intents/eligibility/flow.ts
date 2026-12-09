import { type Carrier, matchCarrier } from "@/lib/carriers";
import type { EligibilityInput } from "@/lib/eligibility";

/** The card's pure logic (screen order, back targets, grid keys, form to check input), kept out of the components so it can be tested. */

export type Screen = "insurance" | "checking" | "stat" | "covered" | "stories" | "labs" | "coverage";

export const STEP_NAMES = ["Your insurance", "What's covered", "Your coverage"] as const;

export const stepOf = (s: Screen): 1 | 2 | 3 => (s === "insurance" || s === "checking" ? 1 : s === "coverage" ? 3 : 2);

const NEXT = { stat: "covered", covered: "stories", stories: "labs", labs: "coverage" } as const;
const BACK: Partial<Record<Screen, Screen>> = { stat: "insurance", covered: "stat", stories: "covered", labs: "stories", coverage: "labs" };

export const nextOf = (s: keyof typeof NEXT): Screen => NEXT[s];

/** Back target: none on insurance and checking. After "see self-pay prices" the coverage page came straight from insurance. */
export const backOf = (s: Screen, selfPayOnly: boolean): Screen | null =>
  s === "coverage" && selfPayOnly ? "insurance" : (BACK[s] ?? null);

/**
 * Which tile a key moves to in the carrier radiogroup, or null for no move.
 * Left/right step by one and wrap; up/down step by a row (`cols` is the current column count) and stop at the edges.
 */
export function moveTile(key: string, index: number, count: number, cols: number): number | null {
  switch (key) {
    case "ArrowRight":
      return (index + 1) % count;
    case "ArrowLeft":
      return (index - 1 + count) % count;
    case "ArrowDown":
      return index + cols < count ? index + cols : null;
    case "ArrowUp":
      return index - cols >= 0 ? index - cols : null;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

export type ManualForm = { carrier: Carrier | null; other: string; holder: string; memberId: string };

/** The selected tile, else the typed "Other" name: a recognised insurer or program takes its tile, anything else is a commercial plan. */
export function carrierFor(tile: Carrier | null, typed: string): Carrier | null {
  if (tile) return tile;
  const name = typed.trim();
  if (!name) return null;
  return matchCarrier(name) ?? { id: "other", name, re: /(?!)/, color: "#6b6963", logo: null, kind: "commercial" };
}

export const canContinueManual = (f: ManualForm) => Boolean(carrierFor(f.carrier, f.other) && f.holder.trim() && f.memberId.trim());

export const manualInput = (f: ManualForm): EligibilityInput => ({
  carrier: carrierFor(f.carrier, f.other),
  memberId: f.memberId.trim().toUpperCase(),
  holder: f.holder.trim(),
});

/** Identifies what was checked, so a failed check's message hides as soon as the carrier or ID changes. */
export const inputKey = ({ carrier, memberId }: EligibilityInput) => `${carrier?.name ?? ""}|${memberId}`;
