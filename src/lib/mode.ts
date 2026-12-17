import { useSyncExternalStore } from "react";
import { type CardIntent, INTENT_KEYS, type IntentKey, type IntentResult } from "@/lib/jev/types";

/** "full" is the original shapeshift; "medical" is the LabFinder test-booking version. */
export type Mode = "full" | "medical";

export const MEDICAL_INTENTS: readonly CardIntent[] = ["appointment", "payment", "insurance", "documents", "symptoms", "findlab", "price", "eligibility", "reminder", "questionnaire"];

export function allowedIn(mode: Mode, intent: CardIntent) {
  return mode === "full" || MEDICAL_INTENTS.includes(intent);
}

/**
 * Hide intents the mode doesn't offer. Their probability moves to "none" rather than
 * being spread over the rest, so "dinner friday" in medical mode stays a plain input
 * instead of inflating into a weak booking card.
 */
export function restrict(result: IntentResult, mode: Mode): IntentResult {
  if (mode === "full") return result;
  const probs = { ...result.intent.probabilities };
  let moved = 0;
  for (const k of INTENT_KEYS) {
    if (k === "none" || allowedIn(mode, k)) continue;
    moved += probs[k] ?? 0;
    delete probs[k];
  }
  if (!moved) return result;
  probs.none = (probs.none ?? 0) + moved;
  const top = (Object.keys(probs) as IntentKey[]).reduce((a, b) => ((probs[b] ?? 0) > (probs[a] ?? 0) ? b : a));
  return { ...result, intent: { value: top, confidence: probs[top] ?? 0, probabilities: probs } };
}

const KEY = "shapeshift-mode";
const listeners = new Set<() => void>();

export const modeStore = {
  get: (): Mode => (localStorage.getItem(KEY) === "full" ? "full" : "medical"),
  set(mode: Mode) {
    localStorage.setItem(KEY, mode);
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

/** Defaults to medical: this fork is the LabFinder version. */
export function useMode(): Mode {
  return useSyncExternalStore(modeStore.subscribe, modeStore.get, () => "medical");
}
