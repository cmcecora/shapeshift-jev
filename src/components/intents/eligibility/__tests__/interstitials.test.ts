import { describe, expect, test } from "bun:test";
import { matchCarrier } from "@/lib/carriers";
import { checkEligibility, DEFAULT_TESTS, DEMO_UPLOAD_ID } from "@/lib/eligibility";
import { purposeFor, seedPlayed, statCopy, tubeFor, visibleCards } from "../Interstitials";

const check = (carrier: string, memberId = "W2847 19302") => checkEligibility({ carrier: matchCarrier(carrier), memberId, holder: "" });

describe("statCopy", () => {
  test("Medicare and Medicaid read as covered lab tests", () => {
    expect(statCopy(check("medicare"), false).line).toBe("for Medicare-covered lab tests");
    expect(statCopy(check("medicaid"), false).line).toBe("for Medicaid-covered lab tests");
  });

  test("a commercial plan names its carrier", () => {
    expect(statCopy(check("aetna"), false).line).toBe("for preventive screenings with your Aetna plan");
  });

  test("the upload demo says just 'your plan'", () => {
    const demo = checkEligibility({ carrier: null, memberId: DEMO_UPLOAD_ID, holder: "" });
    expect(statCopy(demo, true).line).toBe("for preventive screenings with your plan");
  });
});

describe("covered rows", () => {
  test("the four default tests get their own tube and purpose", () => {
    expect(DEFAULT_TESTS.map((t, i) => tubeFor(t, i))).toEqual(["tube-cbc", "tube-lipid", "tube-a1c", "tube-tsh"]);
    expect(DEFAULT_TESTS.map(purposeFor)).toEqual([
      "Red and white cells, platelets",
      "Cholesterol and heart health",
      "Your 3-month blood sugar average",
      "Energy, weight and metabolism",
    ]);
  });

  test("any other test alternates lipid and tsh tubes and reads 'Lab test'", () => {
    expect(["Vitamin D", "Ferritin", "PSA"].map((t, i) => tubeFor(t, i))).toEqual(["tube-lipid", "tube-tsh", "tube-lipid"]);
    expect(purposeFor("Vitamin D")).toBe("Lab test");
  });
});

describe("visibleCards", () => {
  // 232px cards, 12px gap
  test("fits as many whole cards as the width allows, at least one", () => {
    expect(visibleCards(520)).toBe(2);
    expect(visibleCards(476)).toBe(2);
    expect(visibleCards(475)).toBe(1);
    expect(visibleCards(300)).toBe(1);
    expect(visibleCards(0)).toBe(2);
  });
});

describe("seedPlayed", () => {
  test("only the cards in view play on mount; the rest wait to slide in", () => {
    expect(Object.keys(seedPlayed({}, 1))).toEqual(["0"]);
    expect(Object.keys(seedPlayed({}, 2))).toEqual(["0", "1"]);
  });

  test("widening the viewport adds the newly visible card and keeps existing delays", () => {
    const one = seedPlayed({}, 1);
    expect(seedPlayed(one, 2)).toEqual({ ...one, 1: one[0] });
    expect(seedPlayed({ 1: 0.4 }, 2)[1]).toBe(0.4);
  });

  test("returns the same object when nothing is missing", () => {
    const two = seedPlayed({}, 2);
    expect(seedPlayed(two, 2)).toBe(two);
    expect(seedPlayed(two, 1)).toBe(two);
  });
});
