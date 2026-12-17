import { TESTS } from "@/lib/parse/appointment";

/**
 * Pre-visit questions, following the "LabFinder symptom questionnaire wireframes"
 * (Symptoms → red-flag check → Medications → Checkout).
 *
 * Each test shows the symptoms common for it; anything else is a search away. A symptom
 * in RED_FLAGS asks one follow-up, and "sudden or severe" stops the booking and sends
 * the person to emergency care instead.
 *
 * ponytail: the per-test lists are placeholders. Swap SYMPTOMS_BY_TEST for the clinical
 * source once it's chosen; the card renders whatever symptomsFor returns.
 */

export const ALL_SYMPTOMS = [
  "Feeling tired often",
  "Increased thirst",
  "Frequent urination",
  "Blurred vision",
  "Slow-healing cuts or sores",
  "Tingling or numbness in hands or feet",
  "Unexplained weight loss",
  "Weight gain",
  "High cholesterol",
  "High blood pressure",
  "Chest pain",
  "Shortness of breath",
  "Feeling cold often",
  "Hair loss",
  "Dry skin",
  "Pale skin",
  "Dizziness",
  "Headaches",
  "Muscle or joint pain",
  "Fever",
  "Sore throat",
  "Cough",
  "Rash",
  "Swelling in legs or ankles",
  "Pain when urinating",
  "Unusual discharge",
] as const;

const BY_TEST: [RegExp, readonly string[]][] = [
  [/a1c|glucose|diabet|blood sugar/i, ["Increased thirst", "Frequent urination", "Feeling tired often", "Blurred vision", "Slow-healing cuts or sores", "Tingling or numbness in hands or feet"]],
  [/lipid|cholesterol/i, ["High cholesterol", "High blood pressure", "Feeling tired often", "Chest pain", "Weight gain", "Shortness of breath"]],
  [/thyroid|tsh/i, ["Feeling tired often", "Feeling cold often", "Weight gain", "Hair loss", "Dry skin", "Unexplained weight loss"]],
  [/iron|ferritin|b12|cbc|blood count/i, ["Feeling tired often", "Pale skin", "Dizziness", "Shortness of breath", "Headaches", "Feeling cold often"]],
  [/std|sti|urin/i, ["Pain when urinating", "Unusual discharge", "Rash", "Fever", "Frequent urination", "Sore throat"]],
];
const GENERAL = ["Feeling tired often", "Fever", "Headaches", "Dizziness", "Muscle or joint pain", "Shortness of breath"];

/** Common symptoms for this test (by display name or lookup name), or a general set. */
export function symptomsFor(test: string | null): readonly string[] {
  if (!test) return GENERAL;
  const name = TESTS.find((t) => t.name === test)?.name ?? TESTS.find((t) => t.re.test(test.toLowerCase()))?.name ?? test;
  return BY_TEST.find(([re]) => re.test(name))?.[1] ?? GENERAL;
}

const IN_TEXT: [RegExp, string][] = [
  [/\b(tired|fatigue|exhausted|no energy|low energy)\b/, "Feeling tired often"],
  [/\bthirst/, "Increased thirst"],
  [/\b(peeing|urinat)/, "Frequent urination"],
  [/\bblurr/, "Blurred vision"],
  [/\b(numb|tingl)/, "Tingling or numbness in hands or feet"],
  [/\b(losing weight|weight loss)\b/, "Unexplained weight loss"],
  [/\bweight gain|gaining weight\b/, "Weight gain"],
  // "always tired and cold", but not "a cold" or "common cold".
  [/(?<!\b(a|common) )\bcold\b/, "Feeling cold often"],
  [/\bhair (loss|falling)/, "Hair loss"],
  [/\bdry skin\b/, "Dry skin"],
  [/\bpale\b/, "Pale skin"],
  [/\bdizz/, "Dizziness"],
  [/\bheadache/, "Headaches"],
  [/\b(joint|muscle) (pain|ache)/, "Muscle or joint pain"],
  [/\bfever\b/, "Fever"],
  [/\bsore throat\b/, "Sore throat"],
  [/\bcough/, "Cough"],
  [/\brash\b/, "Rash"],
  [/\bswollen|swelling\b/, "Swelling in legs or ankles"],
  [/\bchest pain\b/, "Chest pain"],
  [/\b(short(ness)? of breath|can'?t breathe)\b/, "Shortness of breath"],
  [/\bhigh (blood pressure|bp)\b/, "High blood pressure"],
  [/\bhigh cholesterol\b/, "High cholesterol"],
];

/** Symptoms already named in the search ("always tired and cold"), so health questions can start with them ticked. */
export function symptomsInText(text: string): string[] {
  const t = text.toLowerCase();
  return IN_TEXT.filter(([re]) => re.test(t)).map(([, s]) => s);
}

/** Symptoms that get one more question before booking. */
export const RED_FLAGS: Record<string, string> = {
  "Chest pain": "chest pain",
  "Shortness of breath": "shortness of breath",
};

export function firstRedFlag(selected: readonly string[]): string | null {
  return selected.find((s) => s in RED_FLAGS) ?? null;
}

export function searchSymptoms(q: string, exclude: readonly string[] = []): string[] {
  const t = q.trim().toLowerCase();
  if (!t) return [];
  return ALL_SYMPTOMS.filter((s) => s.toLowerCase().includes(t) && !exclude.includes(s)).slice(0, 6);
}

export type Answers = {
  symptoms: string[];
  /** "none" when the person said none of these apply. */
  noSymptoms: boolean;
  takingMeds: boolean | null;
  medications: string[];
};

export const EMPTY_ANSWERS: Answers = { symptoms: [], noSymptoms: false, takingMeds: null, medications: [] };

export const symptomsDone = (a: Answers) => a.noSymptoms || a.symptoms.length > 0;
export const medsDone = (a: Answers) => a.takingMeds === false || (a.takingMeds === true && a.medications.length > 0);
