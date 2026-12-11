/**
 * Billing codes behind each test in the catalog (TESTS in parse/appointment.ts).
 * Lab tests are priced from Medicare's Clinical Laboratory Fee Schedule; imaging from the
 * Physician Fee Schedule (national, non-facility, global). `qty` is units billed.
 */
export type CodeLine = { code: string; qty?: number };

export const TEST_CODES: Record<string, CodeLine[]> = {
  "Complete blood count (CBC)": [{ code: "85025" }],
  "Lipid panel": [{ code: "80061" }],
  "Hemoglobin A1c": [{ code: "83036" }],
  "Glucose test": [{ code: "82947" }],
  "Comprehensive metabolic panel": [{ code: "80053" }],
  "Basic metabolic panel": [{ code: "80048" }],
  // TSH + free T4
  "Thyroid panel": [{ code: "84443" }, { code: "84439" }],
  "Vitamin D test": [{ code: "82306" }],
  // HIV 1/2 Ag/Ab, syphilis (RPR), chlamydia and gonorrhea NAAT
  "STD panel": [{ code: "87389" }, { code: "86592" }, { code: "87491" }, { code: "87591" }],
  "COVID-19 test": [{ code: "87635" }],
  // Presumptive screen read by a cup or dipstick
  "Drug test": [{ code: "80305" }],
  Urinalysis: [{ code: "81003" }],
  "PSA test": [{ code: "84153" }],
  // Serum hCG, qualitative
  "Pregnancy test": [{ code: "84703" }],
  // Iron, iron-binding capacity, ferritin
  "Iron panel": [{ code: "83540" }, { code: "83550" }, { code: "82728" }],
  "Vitamin B12 test": [{ code: "82607" }],
  // Rapid antigen, influenza A and B
  "Flu test": [{ code: "87804", qty: 2 }],
  "Strep test": [{ code: "87880" }],
  "Lyme disease test": [{ code: "86618" }],
  // Total and free testosterone
  "Testosterone test": [{ code: "84403" }, { code: "84402" }],
  // FSH, LH, estradiol, progesterone
  "Female hormone panel": [{ code: "83001" }, { code: "83002" }, { code: "82670" }, { code: "84144" }],
  // Specific IgE, priced for a 10-allergen panel
  "Allergy panel": [{ code: "86003", qty: 10 }],
  // tTG-IgA plus total IgA
  "Celiac panel": [{ code: "86364" }, { code: "82784" }],
  // Acute hepatitis panel (A, B, C)
  "Hepatitis panel": [{ code: "80074" }],
  "C-reactive protein (CRP)": [{ code: "86140" }],
  // Brain without contrast, the most common MRI
  MRI: [{ code: "70551" }],
  // Abdomen and pelvis with contrast
  "CT scan": [{ code: "74177" }],
  // Chest, two views
  "X-ray": [{ code: "71046" }],
  // Abdomen, complete
  Ultrasound: [{ code: "76700" }],
  // Screening, both sides
  Mammogram: [{ code: "77067" }],
  // Routine blood work: CBC + CMP
  "Blood work": [{ code: "85025" }, { code: "80053" }],
};

/** What the code stands for, shown under the test name. */
export const CODE_NOTE: Record<string, string> = {
  "Thyroid panel": "TSH + free T4",
  "STD panel": "HIV, syphilis, chlamydia, gonorrhea",
  "Iron panel": "Iron, TIBC, ferritin",
  "Flu test": "Rapid flu A and B",
  "Testosterone test": "Total + free",
  "Female hormone panel": "FSH, LH, estradiol, progesterone",
  "Allergy panel": "10 allergens",
  "Celiac panel": "tTG-IgA + total IgA",
  MRI: "Brain, without contrast",
  "CT scan": "Abdomen and pelvis, with contrast",
  "X-ray": "Chest, 2 views",
  Ultrasound: "Abdomen, complete",
  Mammogram: "Screening, both sides",
  "Blood work": "CBC + CMP",
};
