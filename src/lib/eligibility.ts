import type { Carrier, CarrierKind } from "@/lib/carriers";
import { SELF_PAY } from "@/lib/parse/price";
import { medicarePrice } from "@/lib/prices";

/**
 * A simulated insurance eligibility check. Nothing is sent anywhere: the result is made up,
 * deterministically, from a hash of the carrier and member ID, so the same input always gives
 * the same answer. Shaped like the parts of a real X12 271 response a patient cares about.
 * ponytail: replace checkEligibility with a clearinghouse call (Stedi, pVerify, Availity)
 * behind a BAA when LabFinder needs real answers.
 */

export type EligibilityStatus = "active" | "inactive" | "not_found";
export type EligibilityInput = { carrier: Carrier | null; memberId: string; holder: string };
export type EligibilityResult = {
  status: EligibilityStatus;
  carrierName: string;
  planName: string;
  kind: CarrierKind;
  deductible: { total: number; met: number } | null;
  outOfPocket: { max: number; met: number } | null;
  /** The plan's coinsurance on lab work after the deductible, 0..1. */
  labCoinsurance: number;
  /** Covered clinical lab tests cost nothing (Medicare Part B, Medicaid). */
  labsFree: boolean;
  /** How long the "Checking…" screen runs, 1400..1800 ms. */
  waitMs: number;
};
export type TestEstimate = {
  test: string;
  preventive: boolean;
  allowed: number | null;
  youPay: number | null;
  selfPay: number | null;
  cheaper: "insurance" | "self_pay" | null;
};

export const DEFAULT_TESTS = ["Complete blood count (CBC)", "Lipid panel", "Hemoglobin A1c", "Thyroid panel"] as const;
/** A simplification for the card: these two count as preventive screenings, the rest as diagnostic. */
export const PREVENTIVE = new Set(["Lipid panel", "Hemoglobin A1c"]);
/** The upload path can't read the card, so it checks a demo plan. */
export const DEMO_UPLOAD_ID = "DEMOPLAN1";

/** "•••• " plus the last 4 non-space characters, for showing a member ID without exposing it. */
export function maskMemberId(id: string): string {
  return `•••• ${id.replace(/\s+/g, "").slice(-4)}`;
}

/** FNV-1a, 32-bit, unsigned. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function checkEligibility({ carrier, memberId }: EligibilityInput): EligibilityResult {
  const id = memberId.replace(/\s+/g, "").toUpperCase();
  const kind = carrier?.kind ?? "commercial";
  const carrierName = carrier?.name ?? "Your plan";
  const h = hashString(`${carrier?.id ?? "upload"}:${id}`);
  const base = { carrierName, kind, waitMs: 1400 + (h % 401) };

  const status: EligibilityStatus = id.length < 5 || id.includes("NOTFOUND") ? "not_found" : id.includes("INACTIVE") ? "inactive" : "active";
  if (status !== "active") return { ...base, status, planName: "", deductible: null, outOfPocket: null, labCoinsurance: 0, labsFree: false };

  if (kind === "medicaid") return { ...base, status, planName: "Medicaid", deductible: null, outOfPocket: null, labCoinsurance: 0, labsFree: true };
  if (kind === "medicare") {
    const total = [250, 275, 300][h % 3];
    const met = Math.round((total * ((h >>> 6) % 11)) / 10);
    return { ...base, status, planName: "Medicare Part B", deductible: { total, met }, outOfPocket: null, labCoinsurance: 0, labsFree: true };
  }

  const total = kind === "tricare" ? [150, 300][h % 2] : [500, 1000, 1500, 2500, 3000][(h >>> 3) % 5];
  const met = Math.round((total * ((h >>> 6) % 11)) / 10);
  const max = Math.max(total, [3000, 5000, 7500, 9200][(h >>> 9) % 4]);
  const planName = kind === "tricare" ? "TRICARE Select" : carrier ? `${carrierName} ${["PPO", "HMO", "EPO"][h % 3]}` : "Demo plan";
  return {
    ...base,
    status,
    planName,
    deductible: { total, met },
    outOfPocket: { max, met: Math.min(max, met + ((h >>> 12) % 5) * 100) },
    labCoinsurance: kind === "tricare" ? 0.2 : [0, 0.1, 0.2][(h >>> 14) % 3],
    labsFree: false,
  };
}

/** Insurance estimate vs self-pay price per test. `result` null = self-pay prices only. */
export function estimateTests(result: EligibilityResult | null, tests: string[]): TestEstimate[] {
  return tests.map((test) => {
    const preventive = PREVENTIVE.has(test);
    const selfPay = SELF_PAY[test]?.[0] ?? null;
    const medicare = medicarePrice(test);
    if (!result || !medicare) return { test, preventive, allowed: null, youPay: null, selfPay, cheaper: null };

    const multiplier = result.kind === "commercial" || result.kind === "tricare" ? 2 : 1;
    const allowed = Math.round(medicare.amount * multiplier);
    let youPay = 0;
    if (!preventive && !result.labsFree) {
      const left = result.deductible ? Math.max(0, result.deductible.total - result.deductible.met) : 0;
      youPay = Math.min(allowed, left) + Math.round(result.labCoinsurance * Math.max(0, allowed - left));
    }
    const cheaper = selfPay === null || selfPay === youPay ? null : youPay < selfPay ? "insurance" : "self_pay";
    return { test, preventive, allowed, youPay, selfPay, cheaper };
  });
}
