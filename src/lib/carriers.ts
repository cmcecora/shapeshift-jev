export type CarrierKind = "commercial" | "medicare" | "medicaid" | "tricare";

export type Carrier = {
  id: string;
  name: string;
  /** Matched against lowercased text. */
  re: RegExp;
  /** Monogram background when there's no logo. A muted palette, not the carrier's brand color. */
  color: string;
  /** Official logo, kept local only (public/carriers is git-ignored). Government programs never get one. */
  logo: string | null;
  kind: CarrierKind;
};

const PALETTE = ["#4a2d9c", "#2f6f73", "#8a4b2a", "#3b5bdb", "#6b4f9e", "#2e7d4f", "#9c2d5b", "#5c6b2f"];

const LIST: [id: string, name: string, re: RegExp, kind?: CarrierKind][] = [
  ["uhc", "UnitedHealthcare", /\b(united ?health ?care|united health|uhc)\b/],
  ["aetna", "Aetna", /\baetna\b/],
  ["cigna", "Cigna", /\bcigna\b/],
  ["humana", "Humana", /\bhumana\b/],
  // Before Blue Cross Blue Shield, so "anthem blue cross" picks Anthem.
  ["anthem", "Anthem", /\banthem\b/],
  ["bcbs", "Blue Cross Blue Shield", /\b(blue cross( blue shield)?|bcbs|empire blue)\b/],
  ["kaiser", "Kaiser Permanente", /\bkaiser( permanente)?\b/],
  ["ambetter", "Ambetter", /\b(ambetter|centene)\b/],
  ["molina", "Molina Healthcare", /\bmolina\b/],
  ["oscar", "Oscar", /\boscar( health)?\b/],
  ["highmark", "Highmark", /\bhighmark\b/],
  ["florida-blue", "Florida Blue", /\bflorida blue\b/],
  ["blue-shield-ca", "Blue Shield of California", /\bblue shield( of)? (california|ca)\b/],
  ["carefirst", "CareFirst", /\bcare ?first\b/],
  ["health-net", "Health Net", /\bhealth ?net\b/],
  ["wellcare", "WellCare", /\bwell ?care\b/],
  ["emblemhealth", "EmblemHealth", /\b(emblem ?health|emblem|ghi)\b/],
  ["medicare", "Medicare", /\bmedicare\b/, "medicare"],
  ["medicaid", "Medicaid", /\b(medicaid|medi-cal)\b/, "medicaid"],
  ["tricare", "TRICARE", /\btri ?care\b/, "tricare"],
];

/** The 20 insurer tiles, in display order. */
export const CARRIER_TILES: Carrier[] = LIST.map(([id, name, re, kind = "commercial"], i) => ({
  id,
  name,
  re,
  color: PALETTE[i % PALETTE.length],
  logo: kind === "commercial" ? `/carriers/${id}.svg` : null,
  kind,
}));

/** The first tile whose name appears in the text. */
export function matchCarrier(text: string): Carrier | null {
  const t = text.toLowerCase();
  return CARRIER_TILES.find((c) => c.re.test(t)) ?? null;
}

/** Logos render only where NEXT_PUBLIC_CARRIER_LOGOS=1 (Chris's Mac), so public builds never request them. */
export const SHOW_LOGOS = process.env.NEXT_PUBLIC_CARRIER_LOGOS === "1";
