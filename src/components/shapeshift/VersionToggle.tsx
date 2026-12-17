"use client";

import { useVersion, versionStore, type Version } from "@/lib/version";
import { cn } from "@/lib/utils";

const OPTIONS: [Version, string][] = [
  ["original", "Original"],
  ["new", "New flow"],
  ["insurance", "New + insurance"],
];

/** Nav-bar switch between the app as it was (Original) and the updated booking flow (New flow). */
export function VersionToggle() {
  const version = useVersion();
  return (
    <div role="radiogroup" aria-label="App version" className="flex h-8 items-center rounded-md border bg-background p-0.5 text-[13px] font-medium shadow-xs">
      {OPTIONS.map(([value, label]) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={version === value}
          onClick={() => versionStore.set(value)}
          className={cn(
            "h-full rounded-[5px] px-2.5 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            version === value ? "text-white" : "text-muted-foreground hover:text-foreground",
          )}
          style={version === value ? { background: "#4a2d9c" } : undefined}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
