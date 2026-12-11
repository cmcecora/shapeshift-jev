import { describe, expect, test } from "bun:test";
import { mockClassify, MOCK_QUESTION_COUNT } from "@/lib/jev/mock";
import { QUESTION_COUNT } from "@/lib/jev/questions";
import { rawState } from "@/lib/decide";
import { intentResultSchema } from "@/lib/jev/types";
import { restrict } from "@/lib/mode";

const EXAMPLES: [string, string][] = [
  ["dinner with priya friday 8pm", "event"],
  ["remind me to call mom tomorrow", "reminder"],
  ["buy milk, eggs, bread and coffee", "todo"],
  ["25 min focus", "timer"],
  ["timer 10 minutes", "timer"],
  ["meditate every morning", "habit"],
  ["gym 3x a week", "habit"],
  ["#ff6b35", "color"],
  ["a warm sunset orange", "color"],
  ["minecraft diamond", "color"],
  ["tiffany blue", "color"],
  ["discord blurple", "color"],
  ["the color of the ocean", "color"],
  ["split 2400 between 3", "split"],
  ["spent 450 on uber", "expense"],
  ["5 miles in km", "convert"],
  ["72f to c", "convert"],
  ["18% of 3450", "calc"],
  ["(120+80)*3", "calc"],
  ["flight to goa next weekend", "travel"],
  ["pizza or burgers for friday?", "poll"],
  ["rahul 98200 12345 rahul@mail.com", "contact"],
  ["https://vercel.com/blog check later", "link"],
  ["i keep thinking about how quiet the city felt this morning", "note"],
  ["days until christmas", "countdown"],
  ["how many days till my birthday on dec 12", "countdown"],
  ["3pm pst in ist", "timezone"],
  ["what time is it in tokyo", "timezone"],
  ["roll 2d6", "random"],
  ["flip a coin", "random"],
  ["random number 1-100", "random"],
  ["read 12 books this year, 4 done", "goal"],
  ["4 of 10 workouts", "goal"],
  ["book a cbc test friday 9am near 10007", "appointment"],
  ["lipid panel tomorrow morning", "appointment"],
  ["schedule an mri next week", "appointment"],
  ["blood work friday self pay", "appointment"],
  ["book a lab appointment", "appointment"],
  ["book", "appointment"],
  ["appointment", "appointment"],
  ["schedule", "appointment"],
  ["schedule a call with priya friday", "event"],
  ["book a table for dinner friday", "event"],
  ["self pay", "payment"],
  ["self-pay $95", "payment"],
  ["pay with insurance", "payment"],
  ["checkout", "payment"],
  ["insurance", "insurance"],
  ["aetna", "insurance"],
  ["blue cross member id XYZ123456", "insurance"],
  ["cigna policy holder jane doe", "insurance"],
  ["upload id", "documents"],
  ["upload doctor's order", "documents"],
  ["upload doctor script", "documents"],
  ["upload insurance", "insurance"],
  ["upload insurance card", "insurance"],
  ["prescription", "documents"],
  ["always tired", "symptoms"],
  ["test for diabetes", "symptoms"],
  ["check my cholesterol", "symptoms"],
  ["fever and sore throat", "symptoms"],
  ["hair falling out and always cold", "symptoms"],
  ["i think i have a uti", "symptoms"],
  ["std testing", "symptoms"],
  ["annual checkup", "symptoms"],
  ["chest pain", "symptoms"],
  ["book a thyroid panel friday", "appointment"],
  ["lab near me", "findlab"],
  ["labcorp near 10016", "findlab"],
  ["quest open saturday", "findlab"],
  ["where can i get an mri near brooklyn", "findlab"],
  ["nearest lab", "findlab"],
  ["imaging center near 10022", "findlab"],
  ["book a lipid panel tomorrow near 10007", "appointment"],
  ["how much is a cbc", "price"],
  ["how much is a cbc without insurance", "price"],
  ["vitamin d test cost", "price"],
  ["mri price", "price"],
  ["cbc and a1c price", "price"],
  ["eligibility", "eligibility"],
  ["insurance eligibility", "eligibility"],
  ["insurance eligibilty", "eligibility"],
  ["am I covered for a lipid panel", "eligibility"],
  ["is my insurance active", "eligibility"],
  ["is my aetna insurance active", "eligibility"],
  ["aetna member id W123456789", "insurance"],
  ["self pay $95", "payment"],
];

describe("mock classifier", () => {
  test("question count matches schema", () => expect(MOCK_QUESTION_COUNT).toBe(QUESTION_COUNT));
  for (const [text, intent] of EXAMPLES) {
    test(`${text} → ${intent} (committed)`, () => {
      const r = mockClassify(text);
      expect(intentResultSchema.parse(r)).toBeTruthy();
      expect(r.intent.value).toBe(intent as never);
      expect(rawState(r)).toEqual({ kind: "committed", intent } as never);
    });
  }
  test("medical mode hides non-healthcare cards", () => {
    expect(rawState(restrict(mockClassify("dinner with priya friday 8pm"), "medical"))).toEqual({ kind: "input" });
    expect(rawState(restrict(mockClassify("25 min focus"), "medical"))).toEqual({ kind: "input" });
  });
  for (const t of ["book a lipid panel tomorrow near 10007", "self pay $95", "aetna member id W123456789", "upload my id", "remind me to fast before my blood test", "insurance eligibility"]) {
    test(`medical mode keeps: ${t}`, () => expect(rawState(restrict(mockClassify(t), "medical")).kind).toBe("committed"));
  }
  test("short text → none", () => expect(mockClassify("a").intent.value).toBe("none"));
  test("on zoom → video_call", () => expect(mockClassify("dinner with priya friday 8pm on zoom").signals.eventMode.value).toBe("video_call"));
  test("urgent → high urgency", () => expect(mockClassify("remind me to pay rent tomorrow urgent").signals.urgency.score).toBeGreaterThan(1.2));
});
