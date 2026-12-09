/**
 * REVW-01 / D-01 / D-07 (Phase 20) — the pure mapper from the server's extracted
 * field payload to the shape the GLP-1 wizard's review form renders.
 *
 * SECURITY GUARDRAIL: this module emits zero log output. Never add a logger.
 * Every value passing through it is patient PHI — name, date of birth, home
 * address, insurance carrier and member ID.
 *
 * DEPENDENCY DIRECTION: types plus the pure us-states module, and deliberately
 * NO wizard import. The wizard depends on id-capture; id-capture never depends
 * on the wizard. Same shape as derive-sync.ts, and the same reason: this stays
 * unit-testable without rendering anything, and the mobile mirror (REVW-06)
 * can reuse it.
 */
import { toWizardStateName } from "./us-states";
import type { ExtractedIdFields } from "./types";

/**
 * Structural mirror of the wizard's `GuestState["extracted"]`.
 *
 * Declared here rather than imported so the dependency arrow stays one-way. The
 * wizard's reducer assigns the result of `toWizardExtracted` straight into
 * `state.extracted`, so if the two ever drift, `tsc` fails at that assignment —
 * which is the check we want, at the seam where it matters.
 *
 * Note every field is a NON-NULL string, unlike `ExtractedIdFields`. That is the
 * whole point of this mapper: the review form's eight controls are controlled
 * inputs, and a `null` value would flip them to uncontrolled mid-session and
 * make React drop the user's edits.
 *
 * `state` is already mapped to the review form's vocabulary here: the exact
 * STATES full name ("Oregon"), or "" when the extracted abbreviation matches
 * no entry (exact-match-or-empty — see us-states.ts).
 */
export type WizardExtractedFields = {
  firstName: string;
  lastName: string;
  sex: string;
  dob: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  insCompany: string;
  insMemberId: string;
  insGroupNumber: string;
};

/**
 * The extractor emits `"M"` / `"F"` / `null` (a deliberate, tested EXTR
 * contract — it refuses to guess anything else). The review form's `<select>`
 * offers `male` / `female` / `other`. Those two vocabularies have ZERO overlap,
 * which is a live correctness bug the demo seed was masking: React renders a
 * `<select>` whose value matches no `<option>` by displaying the FIRST option,
 * so an extracted `"F"` would show "Male" on screen while state held `"F"`.
 *
 * Mapping happens here, on the client, rather than changing the server: the
 * `"M"`/`"F"` contract is already persisted in extraction-job rows and is shared
 * with the mobile mirror, so changing it would invalidate stored data and its
 * tests. A three-line mapper does not.
 */
const SEX_BY_EXTRACTED_CODE: Readonly<Record<string, string>> = Object.freeze({
  M: "male",
  F: "female",
});

/** Trim, and treat a whitespace-only value as absent. */
function clean(value: string | null | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Map one extracted `sex` code to a review-form option value.
 *
 * Case is normalized (a lowercase `"m"` is the same code, not a different
 * answer), but nothing is GUESSED: any token that is not M or F — including
 * `"U"`, `"X"`, a full word, or an empty read — becomes `""`, which renders as
 * the empty placeholder option and is then caught by REVW-03's required-field
 * validation. Silently coercing an unrecognized code would record a sex the
 * document did not state.
 */
export function toWizardSex(sex: string | null | undefined): string {
  const code = clean(sex).toUpperCase();
  return SEX_BY_EXTRACTED_CODE[code] ?? "";
}

/**
 * Convert the polled extraction payload into the wizard's review-form shape.
 *
 * `null` input (the job was not `complete`, so the server withheld the fields
 * behind its single-shot PII gate) yields an all-empty record rather than a
 * throw: the review form then renders empty EDITABLE inputs, REVW-03 blocks
 * Confirm, and REVW-05's manual-entry link is the way out. Degrading to blank
 * is honest; degrading to a seeded value would invite the user to confirm data
 * that was never extracted.
 *
 * `dob` passes through as the extractor's canonical `YYYY-MM-DD`, which is
 * exactly what the review form's `type="date"` input requires.
 */
export function toWizardExtracted(
  fields: ExtractedIdFields | null | undefined,
): WizardExtractedFields {
  return {
    firstName: clean(fields?.firstName),
    lastName: clean(fields?.lastName),
    sex: toWizardSex(fields?.sex),
    dob: clean(fields?.dob),
    address: clean(fields?.address),
    city: clean(fields?.city),
    state: toWizardStateName(fields?.state),
    zip: clean(fields?.zip),
    insCompany: clean(fields?.insCompany),
    insMemberId: clean(fields?.insMemberId),
    insGroupNumber: clean(fields?.insGroupNumber),
  };
}

/** The structured address the wizard stores, mirroring `GuestState["address"]`. */
export type SplitAddress = {
  street: string;
  apt: string;
  city: string;
  state: string;
  zip: string;
};

const EMPTY_ADDRESS: SplitAddress = {
  street: "",
  apt: "",
  city: "",
  state: "",
  zip: "",
};

/** US ZIP, 5-digit or ZIP+4, anchored to the end of a token. */
const ZIP_AT_END = /\b(\d{5}(?:-\d{4})?)$/;

/**
 * D-14 — split the extractor's single free-text address line into the structured
 * shape the wizard stores.
 *
 * WHY THIS EXISTS AT ALL: `state.extracted.address` is one line, but
 * `state.address` is {street, apt, city, state, zip}, and confirming the review
 * sets `mobileUploadCompleted`, which DROPS the manual-address step from the
 * wizard sequence entirely. So this panel is the only place a shipping address
 * for home-delivered medication is ever captured on the capture path — and
 * before this, the whole line went into `street` and city/state/zip shipped
 * empty.
 *
 * WHAT THIS DELIBERATELY IS NOT: a US address parser. That is a swamp, and a
 * parser that is right 90% of the time is worse here than one that is obviously
 * approximate, because the user is looking straight at the result and can fix
 * it. The rules are intentionally boring:
 *
 *   * Only the exact three-comma-part shape ("street, city, ST 12345") is
 *     distributed. Anything else — 0, 1, 2, or 4+ parts — puts the WHOLE line in
 *     `street` and leaves the rest blank. A wrong guess costs the user more than
 *     a blank does, because a blank is obviously unfilled while a wrong city
 *     looks authoritative.
 *   * `state` is never populated FROM THE LINE. It arrives via the dedicated
 *     extracted `state` field instead (a USPS abbreviation the server already
 *     normalized, mapped exact-or-empty to the STATES full name in
 *     us-states.ts — a deliberate reversal of D-40/N-65). This parser still
 *     refuses to infer it from the tail: "CA" vs "Calif." vs a city fragment
 *     is exactly the guessing D-40 forbade, and an unmapped value degrades to
 *     a blank, required, validated select the user fills with one tap.
 *   * `apt` is never populated. No ID reliably carries one, so it renders blank
 *     and optional for the user to add. It is included precisely because
 *     omitting it from a delivery address is a failed delivery.
 */
export function splitAddressLine(
  address: string | null | undefined,
  city: string | null | undefined = "",
  zip: string | null | undefined = "",
): SplitAddress {
  const line = clean(address);
  if (!line) return { ...EMPTY_ADDRESS };

  const c = clean(city);
  const z = clean(zip);
  if (c || z) {
    // Structured extraction: the model split the address already. Strip a
    // trailing city/ZIP tail from the street line if the model repeated it.
    let street = line;
    for (const p of [c, z].filter(Boolean)) {
      const escaped = p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      street = street
        .replace(new RegExp(`,?\\s*${escaped}\\s*$`, "i"), "")
        .replace(/,\s*$/, "")
        .trim();
    }
    return { street, apt: "", city: c, state: "", zip: z };
  }

  // Legacy fallback for pre-structured extractions (no city/ZIP fields yet).
  const parts = line
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  // Anything but the canonical three-part shape stays whole. See above.
  if (parts.length !== 3) return { ...EMPTY_ADDRESS, street: line };

  const [street, cityFallback, tail] = parts;
  const zipMatch = ZIP_AT_END.exec(tail)?.[1] ?? "";

  return { street, apt: "", city: cityFallback, state: "", zip: zipMatch };
}
