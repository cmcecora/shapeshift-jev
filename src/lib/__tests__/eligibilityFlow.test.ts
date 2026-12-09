import { describe, expect, test } from "bun:test";
import {
  backOf,
  canContinueManual,
  carrierFor,
  inputKey,
  manualInput,
  moveTile,
  nextOf,
  type Screen,
  stepOf,
} from "@/components/intents/eligibility/flow";
import { CARRIER_TILES } from "@/lib/carriers";

const aetna = CARRIER_TILES.find((c) => c.id === "aetna")!;

describe("screens", () => {
  test("step numbers", () => {
    const steps: [Screen, 1 | 2 | 3][] = [
      ["insurance", 1],
      ["checking", 1],
      ["stat", 2],
      ["covered", 2],
      ["stories", 2],
      ["labs", 2],
      ["coverage", 3],
    ];
    for (const [screen, step] of steps) expect(stepOf(screen)).toBe(step);
  });

  test("back: none on insurance and checking, stat goes to insurance, the rest to the previous screen", () => {
    expect(backOf("insurance", false)).toBeNull();
    expect(backOf("checking", false)).toBeNull();
    expect(backOf("stat", false)).toBe("insurance");
    expect(backOf("covered", false)).toBe("stat");
    expect(backOf("stories", false)).toBe("covered");
    expect(backOf("labs", false)).toBe("stories");
    expect(backOf("coverage", false)).toBe("labs");
  });

  test("self-pay jumps straight from insurance to coverage, so back returns there", () => {
    expect(backOf("coverage", true)).toBe("insurance");
  });

  test("next walks the in-between screens in order", () => {
    expect(nextOf("stat")).toBe("covered");
    expect(nextOf("covered")).toBe("stories");
    expect(nextOf("stories")).toBe("labs");
    expect(nextOf("labs")).toBe("coverage");
  });
});

describe("carrier grid keyboard", () => {
  // 20 tiles; 4 columns = 5 rows, 3 columns = 7 rows (the last holds two).
  test("left and right move by one and wrap", () => {
    expect(moveTile("ArrowRight", 3, 20, 4)).toBe(4);
    expect(moveTile("ArrowLeft", 3, 20, 4)).toBe(2);
    expect(moveTile("ArrowRight", 19, 20, 4)).toBe(0);
    expect(moveTile("ArrowLeft", 0, 20, 4)).toBe(19);
  });

  test("up and down move by a row of the current column count and stop at the edges", () => {
    expect(moveTile("ArrowDown", 1, 20, 4)).toBe(5);
    expect(moveTile("ArrowDown", 1, 20, 3)).toBe(4);
    expect(moveTile("ArrowUp", 5, 20, 4)).toBe(1);
    expect(moveTile("ArrowUp", 2, 20, 4)).toBeNull();
    expect(moveTile("ArrowDown", 17, 20, 3)).toBeNull();
    expect(moveTile("ArrowDown", 16, 20, 3)).toBe(19);
  });

  test("Home and End jump to the ends; other keys do nothing", () => {
    expect(moveTile("Home", 9, 20, 4)).toBe(0);
    expect(moveTile("End", 9, 20, 4)).toBe(19);
    expect(moveTile("a", 9, 20, 4)).toBeNull();
    expect(moveTile("Tab", 9, 20, 4)).toBeNull();
  });
});

describe("manual form", () => {
  const form = { carrier: aetna, other: "", holder: "Jane Doe", memberId: "W2847 19302" };

  test("a tile wins; the Other text is used only without one", () => {
    expect(carrierFor(aetna, "Oxford")).toBe(aetna);
    expect(carrierFor(null, "  ")).toBeNull();
    expect(carrierFor(null, "Oxford")).toMatchObject({ name: "Oxford", kind: "commercial", logo: null });
  });

  test("an Other name that is a known insurer or program takes that tile, so Medicare stays Medicare", () => {
    expect(carrierFor(null, "medicare")?.kind).toBe("medicare");
    expect(carrierFor(null, "Aetna")).toBe(aetna);
  });

  test("continue needs a carrier (tile or Other), a holder and a member ID", () => {
    expect(canContinueManual(form)).toBe(true);
    expect(canContinueManual({ ...form, carrier: null })).toBe(false);
    expect(canContinueManual({ ...form, carrier: null, other: "Oxford" })).toBe(true);
    expect(canContinueManual({ ...form, holder: "  " })).toBe(false);
    expect(canContinueManual({ ...form, memberId: "" })).toBe(false);
  });

  test("the check input is trimmed", () => {
    expect(manualInput({ ...form, holder: " Jane Doe ", memberId: " W2847 19302 " })).toEqual({
      carrier: aetna,
      holder: "Jane Doe",
      memberId: "W2847 19302",
    });
  });

  test("the member ID is uppercased at check time, not while typing", () => {
    expect(manualInput({ ...form, memberId: "w2847 19302" }).memberId).toBe("W2847 19302");
  });

  test("the input key changes when the carrier or the ID does", () => {
    const base = inputKey(manualInput(form));
    expect(inputKey(manualInput({ ...form, holder: "Someone else" }))).toBe(base);
    expect(inputKey(manualInput({ ...form, memberId: "W2847 19303" }))).not.toBe(base);
    expect(inputKey(manualInput({ ...form, carrier: CARRIER_TILES[0] }))).not.toBe(base);
  });
});
