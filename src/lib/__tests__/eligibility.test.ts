import { describe, expect, test } from "bun:test";
import { CARRIER_TILES, matchCarrier } from "@/lib/carriers";
import {
  checkEligibility,
  DEFAULT_TESTS,
  DEMO_UPLOAD_ID,
  type EligibilityResult,
  estimateTests,
  maskMemberId,
} from "@/lib/eligibility";
import { medicarePrice } from "@/lib/prices";

const tile = (name: string) => CARRIER_TILES.find((c) => c.name === name)!;
const aetna = tile("Aetna");

describe("carriers", () => {
  test("twenty unique tiles", () => {
    expect(CARRIER_TILES.length).toBe(20);
    expect(new Set(CARRIER_TILES.map((c) => c.id)).size).toBe(20);
  });

  test("matches carriers in free text", () => {
    expect(matchCarrier("check my aetna eligibility")?.name).toBe("Aetna");
    expect(matchCarrier("anthem eligibility")?.name).toBe("Anthem");
    expect(matchCarrier("blue cross ppo")?.name).toBe("Blue Cross Blue Shield");
    expect(matchCarrier("united healthcare")?.name).toBe("UnitedHealthcare");
    expect(matchCarrier("uhc plan")?.name).toBe("UnitedHealthcare");
    expect(matchCarrier("insurance eligibility")).toBeNull();
  });

  test("government programs never carry a logo", () => {
    const medicare = matchCarrier("medicare");
    expect(medicare?.name).toBe("Medicare");
    expect(medicare?.logo).toBeNull();
    for (const c of CARRIER_TILES) if (c.kind !== "commercial") expect(c.logo).toBeNull();
  });
});

describe("checkEligibility", () => {
  test("the same input gives the same result", () => {
    const input = { carrier: aetna, memberId: "W2847 19302", holder: "Jane Doe" };
    expect(checkEligibility(input)).toEqual(checkEligibility(input));
  });

  test("member ID casing and spaces don't change the result", () => {
    const a = checkEligibility({ carrier: aetna, memberId: "w2847 19302", holder: "" });
    const b = checkEligibility({ carrier: aetna, memberId: "W284719302", holder: "" });
    expect(a).toEqual(b);
  });

  test("outcomes from the member ID", () => {
    expect(checkEligibility({ carrier: aetna, memberId: "W12", holder: "" }).status).toBe("not_found");
    expect(checkEligibility({ carrier: aetna, memberId: "W2847NOTFOUND", holder: "" }).status).toBe("not_found");
    expect(checkEligibility({ carrier: aetna, memberId: "W2847INACTIVE", holder: "" }).status).toBe("inactive");
    expect(checkEligibility({ carrier: aetna, memberId: "W2847 19302", holder: "" }).status).toBe("active");
  });

  test("the upload path checks a demo plan", () => {
    const r = checkEligibility({ carrier: null, memberId: DEMO_UPLOAD_ID, holder: "" });
    expect(r.status).toBe("active");
    expect(r.carrierName).toBe("Your plan");
    expect(r.planName).toBe("Demo plan");
  });

  test("commercial values stay in their ranges", () => {
    for (let i = 0; i < 20; i++) {
      const r = checkEligibility({ carrier: aetna, memberId: `W${100000 + i * 7919}`, holder: "" });
      expect([500, 1000, 1500, 2500, 3000]).toContain(r.deductible!.total);
      expect(r.deductible!.met).toBeGreaterThanOrEqual(0);
      expect(r.deductible!.met).toBeLessThanOrEqual(r.deductible!.total);
      expect(r.outOfPocket!.max).toBeGreaterThanOrEqual(r.deductible!.total);
      expect(r.outOfPocket!.met).toBeLessThanOrEqual(r.outOfPocket!.max);
      expect([0, 0.1, 0.2]).toContain(r.labCoinsurance);
      expect(r.waitMs).toBeGreaterThanOrEqual(1400);
      expect(r.waitMs).toBeLessThanOrEqual(1800);
      expect(r.labsFree).toBe(false);
    }
  });

  test("Medicare and Medicaid cover lab tests at $0", () => {
    const medicare = checkEligibility({ carrier: tile("Medicare"), memberId: "1EG4TE5MK73", holder: "" });
    expect(medicare.labsFree).toBe(true);
    expect(medicare.planName).toBe("Medicare Part B");
    for (const row of estimateTests(medicare, [...DEFAULT_TESTS])) expect(row.youPay).toBe(0);
    const medicaid = checkEligibility({ carrier: tile("Medicaid"), memberId: "AB123456C", holder: "" });
    expect(medicaid.labsFree).toBe(true);
    expect(medicaid.deductible).toBeNull();
  });
});

describe("estimateTests", () => {
  const commercial = (met: number): EligibilityResult => ({
    status: "active",
    carrierName: "Aetna",
    planName: "Aetna PPO",
    kind: "commercial",
    deductible: { total: 1000, met },
    outOfPocket: { max: 5000, met },
    labCoinsurance: 0.2,
    labsFree: false,
    waitMs: 1500,
  });
  const cbcAllowed = Math.round(medicarePrice("Complete blood count (CBC)")!.amount * 2);

  test("insurance price is Medicare's rate times two for commercial plans", () => {
    const [cbc] = estimateTests(commercial(0), ["Complete blood count (CBC)"]);
    expect(cbc.allowed).toBe(cbcAllowed);
  });

  test("before the deductible is met you pay the whole allowed amount", () => {
    const [cbc] = estimateTests(commercial(0), ["Complete blood count (CBC)"]);
    expect(cbc.preventive).toBe(false);
    expect(cbc.youPay).toBe(cbcAllowed);
  });

  test("after the deductible you pay the coinsurance", () => {
    const [cbc] = estimateTests(commercial(1000), ["Complete blood count (CBC)"]);
    expect(cbc.youPay).toBe(Math.round(0.2 * cbcAllowed));
  });

  test("preventive screenings cost $0 and beat self pay", () => {
    const [lipid] = estimateTests(commercial(0), ["Lipid panel"]);
    expect(lipid.preventive).toBe(true);
    expect(lipid.youPay).toBe(0);
    expect(lipid.selfPay).toBe(39);
    expect(lipid.cheaper).toBe("insurance");
  });

  test("self-pay only mode has no insurance price and no tag", () => {
    const [lipid] = estimateTests(null, ["Lipid panel"]);
    expect(lipid.youPay).toBeNull();
    expect(lipid.selfPay).toBe(39);
    expect(lipid.cheaper).toBeNull();
  });

  test("missing prices show nothing rather than a number", () => {
    const [drug, unknown] = estimateTests(commercial(0), ["Drug test", "Mystery test"]);
    expect(drug.selfPay).toBeNull();
    expect(drug.cheaper).toBeNull();
    expect(unknown.allowed).toBeNull();
    expect(unknown.youPay).toBeNull();
    expect(unknown.cheaper).toBeNull();
  });

  test("the lower of the two prices gets the tag", () => {
    // Deductible not met, so you pay the full allowed amount (2 × Medicare).
    // CBC: $16 vs $29 self pay. Thyroid panel: $52 vs $49 self pay.
    const [cbc, thyroid] = estimateTests(commercial(0), ["Complete blood count (CBC)", "Thyroid panel"]);
    expect(cbc.youPay).toBe(16);
    expect(cbc.cheaper).toBe("insurance");
    expect(thyroid.youPay).toBe(52);
    expect(thyroid.cheaper).toBe("self_pay");
  });
});

describe("maskMemberId", () => {
  test("shows the last four non-space characters", () => {
    expect(maskMemberId("W2847 19302")).toBe("•••• 9302");
    expect(maskMemberId("  ab cd ef  ")).toBe("•••• cdef");
  });

  test("a short ID shows all of it", () => {
    expect(maskMemberId("abc")).toBe("•••• abc");
    expect(maskMemberId("")).toBe("•••• ");
  });
});
