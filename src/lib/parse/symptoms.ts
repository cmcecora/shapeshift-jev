import { TEST_RE } from "./appointment";

/**
 * Symptom and condition search: maps what people feel or worry about to the lab tests
 * commonly ordered for it. General information only, never a diagnosis.
 * ponytail: a hand-curated list; swap for LabFinder's catalog API when there is one.
 */

export type SuggestedTest = { name: string; checks: string; fasting?: boolean };

export type Topic = {
  id: string;
  label: string;
  /** Words that point here. Symptoms and condition names, lowercase. */
  re: RegExp;
  why: string;
  tests: SuggestedTest[];
};

const T = {
  cbc: { name: "Complete blood count (CBC)", checks: "Red and white cells, hemoglobin, platelets" },
  cmp: { name: "Comprehensive metabolic panel", checks: "Blood sugar, kidney and liver function, electrolytes", fasting: true },
  bmp: { name: "Basic metabolic panel", checks: "Kidney function, electrolytes, blood sugar", fasting: true },
  lipid: { name: "Lipid panel", checks: "Total, LDL and HDL cholesterol, triglycerides", fasting: true },
  a1c: { name: "Hemoglobin A1c", checks: "Average blood sugar over about 3 months" },
  glucose: { name: "Glucose test", checks: "Blood sugar right now", fasting: true },
  thyroid: { name: "Thyroid panel", checks: "TSH and free T4" },
  iron: { name: "Iron panel", checks: "Iron, ferritin and iron-binding capacity" },
  b12: { name: "Vitamin B12 test", checks: "B12 level, linked to energy and nerves" },
  vitd: { name: "Vitamin D test", checks: "25-hydroxy vitamin D" },
  std: { name: "STD panel", checks: "Common STIs such as HIV, syphilis, chlamydia and gonorrhea" },
  ua: { name: "Urinalysis", checks: "Signs of infection, blood or sugar in urine" },
  covid: { name: "COVID-19 test", checks: "Current COVID-19 infection" },
  flu: { name: "Flu test", checks: "Influenza A and B" },
  strep: { name: "Strep test", checks: "Strep throat" },
  lyme: { name: "Lyme disease test", checks: "Antibodies to Lyme bacteria" },
  preg: { name: "Pregnancy test", checks: "hCG hormone" },
  testo: { name: "Testosterone test", checks: "Total and free testosterone" },
  female: { name: "Female hormone panel", checks: "FSH, LH, estradiol and progesterone" },
  psa: { name: "PSA test", checks: "Prostate-specific antigen" },
  allergy: { name: "Allergy panel", checks: "IgE antibodies to common allergens" },
  celiac: { name: "Celiac panel", checks: "tTG-IgA antibodies to gluten" },
  hep: { name: "Hepatitis panel", checks: "Hepatitis A, B and C" },
  crp: { name: "C-reactive protein (CRP)", checks: "Inflammation in the body" },
} satisfies Record<string, SuggestedTest>;

export const TOPICS: Topic[] = [
  {
    id: "fatigue",
    label: "Tiredness",
    re: /\b(tired|exhausted|fatigue|fatigued|no energy|low energy|always sleepy|worn out|weak(ness)?)\b/,
    why: "Ongoing tiredness is often checked for anemia, thyroid, blood sugar and vitamin levels.",
    tests: [T.cbc, T.thyroid, T.iron, T.b12, T.vitd],
  },
  {
    id: "diabetes",
    label: "Diabetes",
    re: /\b(diabet\w*|pre-?diabet\w*|blood sugar|always thirsty|very thirsty|thirsty all the time|peeing a lot|pee a lot|urinating a lot|frequent urination|blurry vision)\b/,
    why: "Diabetes and prediabetes are usually screened with A1c and a fasting glucose.",
    tests: [T.a1c, T.glucose, T.cmp],
  },
  {
    id: "thyroid",
    label: "Thyroid",
    re: /\b(thyroid|hypothyroid\w*|hyperthyroid\w*|hashimoto\w*|graves|always cold|cold all the time|hair (loss|falling out|thinning)|losing (my )?hair|weight gain|gaining weight|can'?t lose weight)\b/,
    why: "Feeling cold, hair thinning and weight changes are classic reasons to check the thyroid.",
    tests: [T.thyroid, T.cbc],
  },
  {
    id: "anemia",
    label: "Anemia",
    re: /\b(anemi\w*|anaemi\w*|low iron|iron deficien\w*|pale|dizzy|dizziness|lightheaded|short of breath on stairs)\b/,
    why: "Anemia is checked with a blood count and iron levels.",
    tests: [T.cbc, T.iron, T.b12],
  },
  {
    id: "heart",
    label: "Heart health",
    re: /\b(cholesterol|heart (health|disease|risk)|high blood pressure|hypertension|family history of heart|cardiac risk)\b/,
    why: "Heart risk is usually assessed with cholesterol, blood sugar and inflammation markers.",
    tests: [T.lipid, T.a1c, T.crp, T.cmp],
  },
  {
    id: "sti",
    label: "Sexual health",
    re: /\b(std|stds|sti|stis|sexual health|unprotected|new partner|hiv|herpes|syphilis|chlamydia|gonorrh\w*|discharge)\b/,
    why: "A standard STI panel covers the most common infections in one visit.",
    tests: [T.std, T.hep, T.ua],
  },
  {
    id: "uti",
    label: "Urinary and kidney",
    re: /\b(uti|urinary tract|burn(s|ing)? when (i )?(pee|urinat\w*)|painful urination|kidney\w*|blood in (my )?urine)\b/,
    why: "Urinary symptoms are checked with a urinalysis, and kidney function with a metabolic panel.",
    tests: [T.ua, T.bmp],
  },
  {
    id: "vitamins",
    label: "Vitamins",
    re: /\b(vitamin deficien\w*|low vitamin|b12|vitamin d|tingling|numbness|bone pain|brittle nails)\b/,
    why: "Low B12 and vitamin D are common and simple to check.",
    tests: [T.vitd, T.b12, T.cbc],
  },
  {
    id: "liver",
    label: "Liver",
    re: /\b(liver|fatty liver|jaundice|yellow (skin|eyes)|hepatitis|drink(ing)? (a lot|too much))\b/,
    why: "Liver health is checked with a metabolic panel, and hepatitis with its own panel.",
    tests: [T.cmp, T.hep],
  },
  {
    id: "respiratory",
    label: "Cold, flu or COVID",
    re: /\b(fever|cough(ing)?|sore throat|runny nose|congest\w*|body aches|chills|covid|flu|strep|lost (my )?(sense of )?(taste|smell))\b/,
    why: "Fever, cough and sore throat are usually tested for COVID-19, flu and strep.",
    tests: [T.covid, T.flu, T.strep],
  },
  {
    id: "lyme",
    label: "Tick bite",
    re: /\b(tick bite|bitten by a tick|lyme|bullseye rash|bull'?s-?eye rash)\b/,
    why: "After a tick bite, a Lyme test is usually done a few weeks later.",
    tests: [T.lyme],
  },
  {
    id: "pregnancy",
    label: "Pregnancy",
    re: /\b(pregnan\w*|missed (my )?period|late period|period is late)\b/,
    why: "A blood hCG test confirms pregnancy earlier than most home tests.",
    tests: [T.preg],
  },
  {
    id: "mens",
    label: "Men's health",
    re: /\b(low (t|testosterone)|testosterone|low libido|low sex drive|erectile|prostate)\b/,
    why: "Men's health checks usually include testosterone and, from middle age, PSA.",
    tests: [T.testo, T.psa, T.lipid],
  },
  {
    id: "womens",
    label: "Women's health",
    re: /\b(irregular periods?|menopaus\w*|perimenopaus\w*|pcos|fertility|trying to conceive|hot flashes)\b/,
    why: "Cycle and fertility questions are usually checked with a female hormone panel.",
    tests: [T.female, T.thyroid, T.preg],
  },
  {
    id: "allergy",
    label: "Allergies",
    re: /\b(allerg\w*|hives|sneezing|itchy eyes|hay fever)\b/,
    why: "An allergy blood panel checks for reactions to common allergens.",
    tests: [T.allergy, T.cbc],
  },
  {
    id: "gut",
    label: "Digestion",
    re: /\b(bloat\w*|gluten|celiac|coeliac|stomach (pain|ache)|diarrh\w*|ibs)\b/,
    why: "Bloating after gluten is often checked with a celiac panel; inflammation with CRP.",
    tests: [T.celiac, T.cbc, T.crp],
  },
  {
    id: "checkup",
    label: "Annual checkup",
    re: /\b(check-?up|annual (exam|labs?|blood ?work)|physical|wellness|routine (labs?|blood ?work)|general health|full panel)\b/,
    why: "A routine checkup usually covers blood count, metabolic panel, cholesterol and A1c.",
    tests: [T.cbc, T.cmp, T.lipid, T.a1c],
  },
];

/** Symptoms that need care now, not a lab test. */
export const EMERGENCY_RE =
  /\b(chest pain|chest pressure|heart attack|can'?t breathe|cannot breathe|trouble breathing|hard to breathe|stroke|face (is )?droop\w*|slurred speech|passed out|fainted|unconscious|severe bleeding|bleeding (a lot|heavily)|seizure|overdos\w*|suicid\w*|kill myself|want to die)\b/;
export const CRISIS_RE = /\b(suicid\w*|kill myself|want to die)\b/;

export const TOPIC_RE = new RegExp(TOPICS.map((t) => t.re.source).join("|"));
/** Phrasings that mean "which test should I get?" rather than "book this test". */
export const SEARCH_CUE_RE =
  /\b(test(s|ing)? for|check (my|for|on)|screen(ing)? for|symptoms?|i think i have|do i have|worried about|i feel|feeling|always|keep (getting|having)|what tests?|which tests?|i have|i'?ve been|been having|search|low|high|testing|screening)\b/;

export type SymptomsData = {
  topics: Topic[];
  tests: SuggestedTest[];
  emergency: boolean;
  crisis: boolean;
};

export function parseSymptoms(text: string): SymptomsData {
  const t = text.toLowerCase();
  const emergency = EMERGENCY_RE.test(t);
  const topics = TOPICS.filter((x) => x.re.test(t));
  const seen = new Set<string>();
  const tests = topics.flatMap((x) => x.tests).filter((x) => !seen.has(x.name) && seen.add(x.name));
  return { topics, tests: tests.slice(0, 6), emergency, crisis: CRISIS_RE.test(t) };
}

export function completeSymptoms(d: SymptomsData) {
  return d.emergency || d.topics.length ? 1 : 0.2;
}

/** Score for the offline classifier: symptom words count on their own; words that are also test names need a search cue. */
export function symptomScore(t: string) {
  if (EMERGENCY_RE.test(t)) return 9;
  const cue = SEARCH_CUE_RE.test(t);
  const beyondTests = TOPIC_RE.test(t.replace(new RegExp(TEST_RE.source, "g"), " "));
  if (beyondTests) return cue ? 8 : 6.5;
  if (TOPIC_RE.test(t) && cue) return 7.5;
  return 0;
}
