import { titleCase } from "./common";

export type Relationship = "self" | "spouse" | "parent" | "other";

export type InsuranceData = {
  carrier: string | null;
  memberId: string | null;
  group: string | null;
  holder: string | null;
  relationship: Relationship | null;
};

/** LabFinder's "popular insurance" list, most common first. Also drives the offline classifier. */
export const CARRIERS: [RegExp, string][] = [
  [/\baetna\b/, "Aetna"],
  [/\b(blue cross( blue shield)?|bcbs|anthem|empire blue)\b/, "Blue Cross Blue Shield"],
  [/\bcigna\b/, "Cigna"],
  [/\boxford\b/, "Oxford"],
  [/\b(united ?health ?care|uhc|united health)\b/, "United Healthcare"],
  [/\bempire plan\b/, "Empire Plan"],
  [/\bemblem ?health\b/, "EmblemHealth GHI"],
  [/\bghi\b/, "GHI"],
  [/\bmagnacare\b/, "MagnaCare"],
  [/\bmedicare\b/, "Medicare"],
  [/\bmedicaid\b/, "Medicaid"],
  [/\b(multiplan|phcs)\b/, "Multiplan PHCS"],
  [/\bmvp\b/, "MVP Health Care"],
  [/\bhumana\b/, "Humana"],
  [/\b(kaiser|kaiser permanente)\b/, "Kaiser Permanente"],
  [/\b1199 ?(seiu|national)\b/, "1199SEIU"],
  [/\bpomco\b/, "POMCO"],
  [/\baxa\b/, "AXA Equitable"],
];

export const CARRIER_RE = new RegExp(CARRIERS.map(([re]) => re.source).join("|"));

const RELATIONS: [RegExp, Relationship][] = [
  [/\b(my )?(wife|husband|spouse|partner)('s)?\b/, "spouse"],
  [/\b(my )?(mom|mother|dad|father|parent)('s)?\b/, "parent"],
];

export function parseInsurance(text: string): InsuranceData {
  const t = ` ${text.toLowerCase()} `;
  const carrier = CARRIERS.find(([re]) => re.test(t))?.[1] ?? null;

  const group = t.match(/\bgroup\s*(?:#|no\.?|number)?\s*:?\s*([a-z0-9-]{3,})/)?.[1]?.toUpperCase() ?? null;
  const withoutGroup = group ? t.replace(/\bgroup\s*(?:#|no\.?|number)?\s*:?\s*[a-z0-9-]{3,}/, " ") : t;
  // A member ID mixes letters and digits, or is a long number; a 5-digit ZIP is not one.
  const memberId =
    withoutGroup.match(/\b(?:member\s*id|id|member\s*#|policy\s*(?:#|number))\s*:?\s*([a-z0-9-]{5,})/)?.[1]?.toUpperCase() ??
    withoutGroup.match(/\b(?=[a-z0-9]*\d)(?=[a-z0-9]*[a-z])[a-z0-9]{6,}\b|\b\d{8,}\b/)?.[0]?.toUpperCase() ??
    null;

  let holder: string | null = null;
  const hm = text.match(/\b(?:policy ?holder|holder|insured|subscriber)(?: is|:)?\s+([A-Za-z]+(?: [A-Za-z]+)?)/i);
  if (hm && !/^(is|me|myself|self)$/i.test(hm[1])) holder = titleCase(hm[1].toLowerCase());

  let relationship: Relationship | null = /\b(my own|myself|i'?m the (policy ?)?holder|holder is me)\b/.test(t) ? "self" : null;
  if (!relationship) relationship = RELATIONS.find(([re]) => re.test(t))?.[1] ?? null;
  if (!relationship && holder) relationship = "other";

  return { carrier, memberId, group, holder, relationship };
}

export function completeInsurance(d: InsuranceData) {
  return (d.carrier ? 0.4 : 0) + (d.memberId ? 0.3 : 0) + (d.holder || d.relationship === "self" ? 0.2 : 0) + (d.group ? 0.1 : 0);
}
