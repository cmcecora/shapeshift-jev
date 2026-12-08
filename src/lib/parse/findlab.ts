import { COMPANIES, parseAppointment, TESTS } from "./appointment";

export type FindLabData = {
  company: string | null;
  test: string | null;
  imaging: boolean;
  zip: string | null;
  place: string | null;
  openNow: boolean;
  /** "Saturday", "Sunday", "weekend"… when asked. */
  day: string | null;
};

/** LabFinder company pages accept ?zip= and list that company's centers near it. */
export const LABFINDER_SLUGS: Record<string, string> = {
  Labcorp: "labcorp-diagnostics",
  "Quest Diagnostics": "quest-diagnostics",
  BioReference: "bioreference-laboratories",
  RadNet: "radnet-comprehensive-radiology-solutions",
};

export const FIND_CUE_RE =
  /\b(near me|nearby|nearest|closest|near|around|find (a |an )?(lab|labs|location|center|imaging)|where (can|do|is|are)|locations?|hours|open (now|today|late|early|on )?(saturday|sunday|weekend|weekends)?|open now|open late|walk-?in)\b/;
export const LAB_WORD_RE = /\b(labs?|lab centers?|testing (center|site)s?|imaging (center|centers)|radiology|draw (site|station)|patient service center|psc)\b/;
export const COMPANY_RE = new RegExp(COMPANIES.map(([re]) => re.source).join("|"), "i");

export function parseFindLab(text: string): FindLabData {
  const a = parseAppointment(text);
  const t = text.toLowerCase();
  const day = t.match(/\b(saturday|sunday|weekends?)\b/)?.[1] ?? null;
  return {
    company: a.company,
    // Only a known test name; the booking parser's free-text fallback would read "find" as a test here.
    test: TESTS.some((x) => x.name === a.test) ? a.test : null,
    imaging: a.imaging || /\b(imaging|radiology)\b/.test(t),
    zip: a.zip,
    place: /^(me|my area|here)$/i.test(a.place ?? "") ? null : a.place,
    openNow: /\bopen (now|today)\b/.test(t),
    day: day ? day[0].toUpperCase() + day.slice(1) : null,
  };
}

export function completeFindLab(d: FindLabData) {
  return 0.5 + (d.zip || d.place ? 0.3 : 0) + (d.company || d.test ? 0.2 : 0);
}

/** One search phrase for the map, e.g. "Labcorp near 10016 open Saturday". */
export function mapQuery(d: FindLabData, where: string) {
  const what = d.company ?? (d.imaging ? `${d.test ?? ""} imaging center`.trim() : d.test ? `${d.test} lab` : "lab testing center");
  return [what, where && `near ${where}`, d.openNow && "open now", d.day && `open ${d.day}`].filter(Boolean).join(" ");
}

export function labfinderUrl(company: string | null, zip: string | null) {
  const slug = company ? LABFINDER_SLUGS[company] : null;
  if (!slug) return "https://www.labfinder.com/";
  return `https://www.labfinder.com/labcompany/${slug}/${zip ? `?zip=${zip}` : ""}`;
}
