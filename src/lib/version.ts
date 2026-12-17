import { useSyncExternalStore } from "react";

/**
 * "original" is the app as it worked on 2026-12-17 (feat/eligibility-card); "new" is the
 * updated booking flow: test search → lab near me → health questions → checkout with
 * account. Remembered per browser, switched from the nav bar.
 */
export type Version = "original" | "new";

const KEY = "shapeshift-version";
const listeners = new Set<() => void>();

export const versionStore = {
  get: (): Version => (localStorage.getItem(KEY) === "new" ? "new" : "original"),
  set(version: Version) {
    localStorage.setItem(KEY, version);
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export function useVersion(): Version {
  return useSyncExternalStore(versionStore.subscribe, versionStore.get, () => "original");
}
