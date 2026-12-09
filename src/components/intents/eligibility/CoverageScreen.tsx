"use client";

import type { Carrier } from "@/lib/carriers";
import type { EligibilityResult } from "@/lib/eligibility";

// Placeholder with the final props: Task 5 wires the card against it, Task 7 fills it in.

export type CoverageScreenProps = {
  /** null when the check failed and the patient chose self-pay prices. */
  result: EligibilityResult | null;
  selfPayOnly: boolean;
  uploadDemo: boolean;
  tests: string[];
  memberId: string;
  /** null on the upload path, where the card isn't read. */
  carrier: Carrier | null;
};

export function CoverageScreen({ result, selfPayOnly }: CoverageScreenProps) {
  return <p>{selfPayOnly ? "Self-pay prices" : (result?.planName ?? "Your coverage")}</p>;
}
