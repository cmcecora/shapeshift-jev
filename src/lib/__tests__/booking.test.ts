import { describe, expect, test } from "bun:test";
import { dobOk, formatPhone, passwordOk } from "@/lib/booking/account";
import { firstRedFlag, medsDone, searchSymptoms, symptomsInText, symptomsDone, symptomsFor, EMPTY_ANSWERS } from "@/lib/booking/questions";
import { booking, checkoutPhrase, questionnairePhrase } from "@/lib/booking/store";
import { parseFindLab } from "@/lib/parse/findlab";

describe("questionnaire", () => {
  test("diabetes tests show diabetes symptoms, lookup names included", () => {
    expect(symptomsFor("Hemoglobin A1c")).toContain("Increased thirst");
    expect(symptomsFor("Hemoglobin A1c (HbA1c)")).toContain("Increased thirst");
    expect(symptomsFor("Lipid panel")).toContain("High cholesterol");
    expect(symptomsFor(null).length).toBeGreaterThan(0);
  });
  test("chest pain is a red flag", () => {
    expect(firstRedFlag(["Feeling tired often", "Chest pain"])).toBe("Chest pain");
    expect(firstRedFlag(["Feeling tired often"])).toBeNull();
  });
  test("search skips picked symptoms", () => {
    expect(searchSymptoms("thir")).toEqual(["Increased thirst"]);
    expect(searchSymptoms("thir", ["Increased thirst"])).toEqual([]);
  });
  test("each screen needs an answer", () => {
    expect(symptomsDone(EMPTY_ANSWERS)).toBe(false);
    expect(symptomsDone({ ...EMPTY_ANSWERS, noSymptoms: true })).toBe(true);
    expect(medsDone({ ...EMPTY_ANSWERS, takingMeds: true })).toBe(false);
    expect(medsDone({ ...EMPTY_ANSWERS, takingMeds: true, medications: ["Metformin 500 mg"] })).toBe(true);
    expect(medsDone({ ...EMPTY_ANSWERS, takingMeds: false })).toBe(true);
  });
});

describe("handoff", () => {
  test("context follows the exact handoff text", () => {
    const ctx = { test: "Hemoglobin A1c", company: "Labcorp", where: "10016" };
    const phrase = questionnairePhrase(ctx);
    expect(phrase).toBe("health questions for a hemoglobin a1c at Labcorp near 10016");
    booking.set(phrase, ctx);
    expect(booking.get(` ${phrase} `)).toEqual(ctx);
    expect(booking.get(`${phrase}x`)).toBeNull();
    expect(checkoutPhrase(ctx)).toBe("checkout for a hemoglobin a1c at Labcorp near 10016");
  });
  test("search Book phrase reads as a near-me lab search", () => {
    expect(parseFindLab("hemoglobin a1c lab near me")).toMatchObject({ test: "Hemoglobin A1c", place: null });
  });
});

describe("account", () => {
  test("password needs 8+ with a letter and a number", () => {
    expect(passwordOk("short1")).toBe(false);
    expect(passwordOk("longpassword")).toBe(false);
    expect(passwordOk("longpass1")).toBe(true);
  });
  test("phone formats as typed", () => {
    expect(formatPhone("2125550123")).toBe("(212) 555-0123");
    expect(formatPhone("1 212 555")).toBe("(212) 555");
  });
  test("adults only", () => {
    const now = new Date("2026-12-17T12:00:00");
    expect(dobOk("1990-05-01", now)).toBe(true);
    expect(dobOk("2015-05-01", now)).toBe(false);
    expect(dobOk("", now)).toBe(false);
  });
});

describe("search symptoms", () => {
  test("named symptoms carry into health questions", () => {
    expect(symptomsInText("always tired and cold")).toEqual(["Feeling tired often", "Feeling cold often"]);
    expect(symptomsInText("test for diabetes")).toEqual([]);
  });
});

test("a cold is not feeling cold", () => {
  expect(symptomsInText("i have a cold")).toEqual([]);
});
