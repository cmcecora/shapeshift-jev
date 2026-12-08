import { CODE_NOTE, TEST_CODES } from "./codes";
import { MEDICARE_RATES, MEDICARE_SOURCE } from "./medicare";

export { MEDICARE_SOURCE };

export type MedicarePrice = { amount: number; codes: string[]; note: string | null };

/** Medicare's national rate for a catalog test: the sum of its billing codes times units. */
export function medicarePrice(test: string): MedicarePrice | null {
  const lines = TEST_CODES[test];
  if (!lines) return null;
  let cents = 0;
  for (const l of lines) {
    const r = MEDICARE_RATES[l.code];
    if (!r) return null;
    cents += Math.round(r.rate * 100) * (l.qty ?? 1);
  }
  return {
    amount: cents / 100,
    codes: lines.map((l) => (l.qty && l.qty > 1 ? `${l.code} ×${l.qty}` : l.code)),
    note: CODE_NOTE[test] ?? null,
  };
}

export function formatDollars(n: number) {
  return Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`;
}
