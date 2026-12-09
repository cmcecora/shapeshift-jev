/**
 * USPS state vocabulary for the id-capture pipeline — the single source of
 * truth for the abbreviation <-> full-name mapping.
 *
 * The extraction engine (extraction.ts) persists the two-letter abbreviation
 * a document actually prints ("NY", "OH"); the wizard mapper
 * (map-extracted.ts) converts it to the full name the review form's STATES
 * dropdown renders ("New York"). Both sides import from here, and
 * StepManualAddress derives its STATES array from this map's values, so the
 * two vocabularies can never drift — the drift is exactly what made state
 * prefill unsafe before (a value matching no <option> makes React silently
 * render the first option).
 *
 * Exact-match-or-empty: anything outside the 50-state map — DC, territories
 * (PR/GU/VI), military APO/FPO, abbreviated spellings like "Calif." — is
 * dropped (server) or mapped to "" (wizard) so the select rests on
 * "Select..." and the user picks manually. Never guessed.
 *
 * Pure module: no imports, no logging (PHI-adjacent pipeline — T-18-03).
 */

/**
 * USPS two-letter code -> full state name. Insertion order is alphabetical
 * by FULL NAME (Alabama..Wyoming) because StepManualAddress renders
 * `Object.values()` of this map as the dropdown's option order.
 */
export const US_STATE_NAME_BY_ABBR: Readonly<Record<string, string>> =
  Object.freeze({
    AL: "Alabama",
    AK: "Alaska",
    AZ: "Arizona",
    AR: "Arkansas",
    CA: "California",
    CO: "Colorado",
    CT: "Connecticut",
    DE: "Delaware",
    FL: "Florida",
    GA: "Georgia",
    HI: "Hawaii",
    ID: "Idaho",
    IL: "Illinois",
    IN: "Indiana",
    IA: "Iowa",
    KS: "Kansas",
    KY: "Kentucky",
    LA: "Louisiana",
    ME: "Maine",
    MD: "Maryland",
    MA: "Massachusetts",
    MI: "Michigan",
    MN: "Minnesota",
    MS: "Mississippi",
    MO: "Missouri",
    MT: "Montana",
    NE: "Nebraska",
    NV: "Nevada",
    NH: "New Hampshire",
    NJ: "New Jersey",
    NM: "New Mexico",
    NY: "New York",
    NC: "North Carolina",
    ND: "North Dakota",
    OH: "Ohio",
    OK: "Oklahoma",
    OR: "Oregon",
    PA: "Pennsylvania",
    RI: "Rhode Island",
    SC: "South Carolina",
    SD: "South Dakota",
    TN: "Tennessee",
    TX: "Texas",
    UT: "Utah",
    VT: "Vermont",
    VA: "Virginia",
    WA: "Washington",
    WV: "West Virginia",
    WI: "Wisconsin",
    WY: "Wyoming",
  });

/** Reverse lookup, built once: lowercased full name -> canonical abbreviation. */
const ABBR_BY_LOWERCASE_NAME: ReadonlyMap<string, string> = new Map(
  Object.entries(US_STATE_NAME_BY_ABBR).map(([abbr, name]) => [
    name.toLowerCase(),
    abbr,
  ]),
);

/**
 * Server-side cleaning for the extracted `state` field (cleanFieldValue
 * dispatch): an exact two-letter code (any case) or an exact full state name
 * (any case) becomes the canonical USPS abbreviation; anything else returns
 * null so the caller drops AND flags the field — the sex/dob philosophy,
 * never a guess. "DC", "PR", "Calif.", and free text all return null.
 */
export function normalizeStateAbbr(raw: string): string | null {
  const value = raw.trim();
  if (value.length === 2) {
    const abbr = value.toUpperCase();
    return abbr in US_STATE_NAME_BY_ABBR ? abbr : null;
  }
  return ABBR_BY_LOWERCASE_NAME.get(value.toLowerCase()) ?? null;
}

/**
 * Wizard-side mapping: extracted abbreviation -> the exact full name the
 * review form's STATES dropdown renders, or "" (exact-match-or-empty) so the
 * select rests on "Select..." and required-field validation makes the user
 * pick. By construction every non-empty return value is a STATES entry.
 */
export function toWizardStateName(raw: string | null | undefined): string {
  if (!raw) return "";
  return US_STATE_NAME_BY_ABBR[raw.trim().toUpperCase()] ?? "";
}
