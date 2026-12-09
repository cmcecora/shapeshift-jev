"use client";

import type { EligibilityResult } from "@/lib/eligibility";

// Placeholders with the final props: Task 5 wires the card against them, Task 6 fills them in.

export type StatScreenProps = { result: EligibilityResult; uploadDemo: boolean; onNext: () => void };
export type CoveredScreenProps = { tests: string[]; onNext: () => void };
export type NextOnlyProps = { onNext: () => void };

export function StatScreen({ onNext }: StatScreenProps) {
  return <Placeholder name="Stat" onNext={onNext} />;
}

export function CoveredScreen({ onNext }: CoveredScreenProps) {
  return <Placeholder name="Covered tests" onNext={onNext} />;
}

export function StoriesScreen({ onNext }: NextOnlyProps) {
  return <Placeholder name="Stories" onNext={onNext} />;
}

export function LabsScreen({ onNext }: NextOnlyProps) {
  return <Placeholder name="Labs near you" onNext={onNext} />;
}

function Placeholder({ name, onNext }: { name: string; onNext: () => void }) {
  return (
    <div className="flex items-center justify-between">
      <span>{name}</span>
      <button type="button" onClick={onNext}>
        Next
      </button>
    </div>
  );
}
