import { medicarePrice, type MedicarePrice } from "@/lib/prices";
import { TEST_RE, TESTS } from "./appointment";

/**
 * Typical self-pay prices at the national direct-to-consumer labs (Quest Health, Labcorp
 * OnDemand), as published in December 2026. Estimates only; the exact price shows at checkout.
 * ponytail: a hand-kept table. Replace with LabFinder's own prices when there is an API.
 * Sources: test-well.com/prices/quest-diagnostics, test-well.com/prices/labcorp,
 * labtestinsight.com Labcorp guide, labtestmenu.org, thepricer.org (Labcorp OnDemand).
 */
export const SELF_PAY: Record<string, [number, number]> = {
  "Complete blood count (CBC)": [29, 29],
  "Comprehensive metabolic panel": [49, 49],
  "Lipid panel": [39, 59],
  "Hemoglobin A1c": [35, 39],
  "Thyroid panel": [49, 89],
  "Vitamin D test": [75, 99],
  "STD panel": [99, 489],
};

export const PRICE_RE = /\b(how much|price|prices|pricing|cost|costs|cheap(est)?|afford(able)?|expensive|fee|fees)\b/;

export type PriceLine = { name: string; range: [number, number] | null; medicare: MedicarePrice | null };
export type PriceData = { tests: PriceLine[]; total: [number, number] | null; medicareTotal: number | null };

export function parsePrice(text: string): PriceData {
  const t = text.toLowerCase();
  const names = TESTS.filter((d) => d.re.test(t)).map((d) => d.name);
  // "Blood work" is the catch-all; drop it when a specific test is also named.
  const specific = names.length > 1 ? names.filter((n) => n !== "Blood work") : names;
  const tests = specific.map((name) => ({ name, range: SELF_PAY[name] ?? null, medicare: medicarePrice(name) }));
  const priced = tests.filter((x) => x.range);
  const total: [number, number] | null =
    priced.length > 1 && priced.length === tests.length
      ? [priced.reduce((a, x) => a + x.range![0], 0), priced.reduce((a, x) => a + x.range![1], 0)]
      : null;
  const medicareTotal =
    tests.length > 1 && tests.every((x) => x.medicare) ? Math.round(tests.reduce((a, x) => a + x.medicare!.amount * 100, 0)) / 100 : null;
  return { tests, total, medicareTotal };
}

export function completePrice(d: PriceData) {
  return d.tests.length ? 1 : 0.3;
}

export function formatRange([lo, hi]: [number, number]) {
  return lo === hi ? `$${lo}` : `$${lo}–$${hi}`;
}

/** Score for the offline classifier. */
export function priceScore(t: string) {
  if (!PRICE_RE.test(t)) return 0;
  return TEST_RE.test(t) || /\b(lab|labs|test|tests|testing|blood ?work|scan|imaging)\b/.test(t) ? 8 : 0;
}
