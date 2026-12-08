"use client";

import { modeStore, type Mode } from "@/lib/mode";
import { cn } from "@/lib/utils";

const OPTIONS: [Mode, string][] = [
  ["medical", "Medical tests"],
  ["full", "Full"],
];

/** Switch between the LabFinder medical-test version and the original full set of cards. Remembered per browser. */
export function ModeToggle({ mode }: { mode: Mode }) {
  return (
    <div
      role="radiogroup"
      aria-label="Card set"
      className="fixed start-[max(1rem,env(safe-area-inset-left))] top-[max(1rem,env(safe-area-inset-top))] z-30 flex h-8 items-center rounded-md border bg-background p-0.5 text-[13px] font-medium shadow-xs"
    >
      {OPTIONS.map(([value, label]) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={mode === value}
          onClick={() => modeStore.set(value)}
          className={cn(
            "h-full rounded-[5px] px-2.5 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            mode === value ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
