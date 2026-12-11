import { capitalize, collapse, findDate, removeRange, tidy, titleCase } from "./common";

export type Payment = "insurance" | "self_pay";

export type AppointmentData = {
  test: string | null;
  imaging: boolean;
  /** Lipid, glucose and metabolic panels usually need fasting. */
  fasting: boolean;
  date: Date | null;
  hasTime: boolean;
  /** Lab or imaging company, e.g. "Labcorp" or whatever followed "at". */
  company: string | null;
  address: string | null;
  zip: string | null;
  place: string | null;
  payment: Payment | null;
};

type TestDef = { re: RegExp; name: string; fasting?: boolean; imaging?: boolean };

/** Order matters: specific tests before the generic "blood work". Also drives the offline classifier. */
export const TESTS: TestDef[] = [
  { re: /\b(cbc|complete blood count)\b/, name: "Complete blood count (CBC)" },
  { re: /\b(lipid( panel)?|cholesterol)\b/, name: "Lipid panel", fasting: true },
  { re: /\b(hb)?a1c\b|\bhemoglobin a1c\b/, name: "Hemoglobin A1c" },
  { re: /\b(glucose|blood sugar)\b/, name: "Glucose test", fasting: true },
  { re: /\b(cmp|comprehensive metabolic( panel)?)\b/, name: "Comprehensive metabolic panel", fasting: true },
  { re: /\b(bmp|basic metabolic( panel)?)\b/, name: "Basic metabolic panel", fasting: true },
  { re: /\b(thyroid|tsh)\b/, name: "Thyroid panel" },
  { re: /\bvitamin d\b/, name: "Vitamin D test" },
  { re: /\b(std|sti|sexual health)\b/, name: "STD panel" },
  { re: /\b(covid|pcr)\b/, name: "COVID-19 test" },
  { re: /\bdrug (test|screen)\b/, name: "Drug test" },
  { re: /\b(urinalysis|urine test)\b/, name: "Urinalysis" },
  { re: /\bpsa\b/, name: "PSA test" },
  { re: /\bpregnancy test\b/, name: "Pregnancy test" },
  { re: /\b(iron (panel|test|studies)|ferritin)\b/, name: "Iron panel" },
  { re: /\b(vitamin )?b12\b/, name: "Vitamin B12 test" },
  { re: /\b(flu|influenza) (test|swab)\b/, name: "Flu test" },
  { re: /\bstrep\b/, name: "Strep test" },
  { re: /\blyme\b/, name: "Lyme disease test" },
  { re: /\btestosterone\b/, name: "Testosterone test" },
  { re: /\b(female hormone|hormone panel|fsh|estradiol)\b/, name: "Female hormone panel" },
  { re: /\ballergy (panel|test)\b/, name: "Allergy panel" },
  { re: /\bceliac (panel|test)\b/, name: "Celiac panel" },
  { re: /\b(hepatitis|hep [abc]) (panel|test)\b/, name: "Hepatitis panel" },
  { re: /\b(crp|c-reactive protein)\b/, name: "C-reactive protein (CRP)" },
  { re: /\bmri\b/, name: "MRI", imaging: true },
  { re: /\b(ct|cat) scan\b/, name: "CT scan", imaging: true },
  { re: /\bx-?rays?\b/, name: "X-ray", imaging: true },
  { re: /\bultrasound\b/, name: "Ultrasound", imaging: true },
  { re: /\bmammogram\b/, name: "Mammogram", imaging: true },
  { re: /\b(blood ?work|blood tests?|labs?|lab work)\b/, name: "Blood work" },
];

/** Common US lab and imaging companies: parsed from text and offered as suggestions. */
export const COMPANIES: [RegExp, string][] = [
  [/\blab ?corp\b/i, "Labcorp"],
  [/\bsonora quest\b/i, "Sonora Quest"],
  [/\bquest( diagnostics)?\b/i, "Quest Diagnostics"],
  [/\bbio-?reference\b/i, "BioReference"],
  [/\bsimonmed\b/i, "SimonMed Imaging"],
  [/\bradnet\b/i, "RadNet"],
];

const ADDRESS_RE =
  /\b\d{1,5}\s+(?:[a-z0-9.']+\s+){0,4}?(?:st|street|ave|avenue|rd|road|blvd|boulevard|broadway|dr|drive|ln|lane|way|pl|place|pkwy|parkway)\b\.?/i;

export const TEST_RE = new RegExp(TESTS.map((t) => t.re.source).join("|"));

const FILLER =
  /\b(book|booking|schedule|make|get|getting|need|i|me|my|to|a|an|the|please|appointment|appt|for|test|testing|lab|done|visit|panel|near|zip|at)\b/gi;

export function parseAppointment(text: string, ref?: Date): AppointmentData {
  let rest = ` ${collapse(text)} `;

  let address: string | null = null;
  const am = rest.match(ADDRESS_RE);
  if (am && am.index !== undefined) {
    address = titleCase(am[0].replace(/\.$/, ""));
    rest = removeRange(rest, am.index, am[0].length);
  }

  // Pull the ZIP early so chrono never reads it as a year.
  let zip: string | null = null;
  const zm = rest.match(/\s(\d{5})\b/);
  if (zm && zm.index !== undefined) {
    zip = zm[1];
    rest = removeRange(rest, zm.index, zm[0].length);
  }

  let payment: Payment | null = null;
  const selfPay = /\b(self[- ]?pay(ing)?|cash|no insurance|without insurance|out of pocket|uninsured)\b/i;
  const insured = /\b(with |using |my |through )?(insurance|insured|aetna|cigna|united ?healthcare|bcbs|blue cross|medicare|medicaid|humana)\b/i;
  for (const [re, value] of [[selfPay, "self_pay"], [insured, "insurance"]] as const) {
    const m = rest.match(re);
    if (m && m.index !== undefined) {
      payment = value;
      rest = removeRange(rest, m.index, m[0].length);
      break;
    }
  }

  const date = findDate(rest, ref);
  if (date) rest = removeRange(rest, date.index, date.text.length);

  let company: string | null = null;
  for (const [re, name] of COMPANIES) {
    const m = rest.match(re);
    if (m && m.index !== undefined) {
      company = name;
      rest = removeRange(rest, m.index, m[0].length);
      break;
    }
  }
  if (!company) {
    const cm = rest.match(/\sat\s+([a-z][\w'& ]{1,30}?)(?=\s+(?:on|for|with|and|near|in)\s|\s*$)/i);
    if (cm && cm.index !== undefined) {
      company = titleCase(cm[1].trim());
      rest = removeRange(rest, cm.index, cm[0].length);
    }
  }

  let place: string | null = null;
  const pm = rest.match(/\s(?:near|in|around)\s+([a-z][\w' ]{1,30}?)(?=\s+(?:on|for|with|and)\s|\s*$)/i);
  if (pm && pm.index !== undefined) {
    place = titleCase(pm[1].trim());
    rest = removeRange(rest, pm.index, pm[0].length);
  }

  const lower = rest.toLowerCase();
  const def = TESTS.find((t) => t.re.test(lower));
  const leftover = capitalize(tidy(rest.replace(FILLER, " ")));
  const test = def?.name ?? (leftover ? (/\btest\b/i.test(text) ? `${leftover} test` : leftover) : null);

  return {
    test,
    imaging: def?.imaging ?? false,
    fasting: def?.fasting ?? false,
    date: date?.start ?? null,
    hasTime: date?.hasTime ?? false,
    company,
    address,
    zip,
    place,
    payment,
  };
}

export function completeAppointment(d: AppointmentData) {
  return (d.test ? 0.35 : 0) + (d.date ? 0.2 : 0) + (d.hasTime ? 0.15 : 0) + (d.company ? 0.15 : 0) + (d.address || d.zip || d.place ? 0.15 : 0);
}
