import { type Carrier, matchCarrier } from "@/lib/carriers";
import { parseInsurance } from "./insurance";
import { TESTS } from "./appointment";

export type EligibilityData = {
  carrier: Carrier | null;
  memberId: string | null;
  holder: string | null;
  tests: string[];
};

/** Letters then digits ("W2847 19302", "XYZ123456") or a long number. A 5-digit ZIP is not one. */
// Letters must touch the first digits ("W2847 19302"), so "in 10016" or "cbc 10016" isn't an ID.
const MEMBER_ID_RE = /\b([a-z]{1,3}\d{3,}(?:\s\d{3,})*|\d{6,}(?:\s\d{3,})*)\b/i;

export function parseEligibility(text: string): EligibilityData {
  const lower = text.toLowerCase();
  const memberId = text.match(MEMBER_ID_RE)?.[1]?.toUpperCase().replace(/\s+/g, " ") ?? null;
  return {
    carrier: matchCarrier(text),
    memberId,
    holder: parseInsurance(text).holder,
    tests: TESTS.filter((t) => t.re.test(lower)).map((t) => t.name).slice(0, 4),
  };
}

export const completeEligibility = (d: EligibilityData) => 0.6 + (d.carrier ? 0.2 : 0) + (d.memberId ? 0.2 : 0);
