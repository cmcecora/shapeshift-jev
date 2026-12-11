# Insurance eligibility card: design

Date: 2026-12-08 · Branch: `feat/eligibility-card` (stacked on #9, `claude/project-thread-41o2w8`) · Status: draft for Chris's approval

Prototypes Chris approved (local, not committed): `.superpowers/brainstorm/77246-1796770256/content/eligibility-step1-swap.html` and `interstitials-v2.html`.

## Why

Before booking, a LabFinder patient wants to know whether their insurance covers a lab test and what they would actually pay, compared with paying cash. Chris wants this to feel premium: modeled on the UX of the Hims intake flow (screen recording in `~/Documents/Hims.mp4`): one thing per screen, a beat after each tap, fade-through transitions, and "in-between" screens with photos and motion between the questions. It must stay LabFinder's brand, not Hims's.

This is phase 1 of 2. Phase 2 (separate design, after this ships) applies the same motion language to the cards from PR #1 to #9.

## Goals

1. Typing "eligibility" or "insurance eligibility" (including the spelling "eligibilty") opens a new **Eligibility** card.
2. The flow: **Your insurance** (upload by default, or enter manually with the top-20 carrier logos, card holder name and member ID) → **simulated eligibility check** → **Stat** → **Covered tests** → **Stories** → **Labs near you** → **Your coverage**.
3. The check returns: coverage status, plan, deductible left, out-of-pocket left, the plan's share for lab work, and for common tests the estimated price with insurance vs the self-pay price, with the cheaper option marked.
4. Motion matches the approved prototypes, with no size jumps, snaps or flicker.
5. Each screen gets only the design elements it needs. Question steps stay plain; in-between screens get the photos and motion.

## Non-goals

- A real eligibility check. No X12 270/271 and no clearinghouse (Stedi, pVerify, Availity). Nothing leaves the page.
- Reading the uploaded card photos (no OCR).
- FAIR Health data. Its consumer site is for personal use; product use needs a data license.
- Restyling other cards (phase 2).
- Storing insurance details beyond the one-line summary the recent stack already keeps for every card.

## Anti-goals (a failure even if it "works")

- Any visible size snap or jump of the card during a screen change. This is the bug found in the prototype.
- Name or member ID sent anywhere. Jev only ever sees the typed text, as today.
- Sample data that looks real: the stories, lab names, prices and the check itself are labeled as sample, estimate or simulated on screen.
- A counting animation on the stat. `$0` shows from the start (Chris's call).

## Constraints

- Next 16.3 (read `node_modules/next/dist/docs/` before using `next/image`), React 19, `motion` 13, Tailwind 4, Bun tests (`bun run check` = typecheck + lint + tests).
- Follow the 3-step pattern of `PaymentCard.tsx`: "Step N of 3 · Name" header with bars and back chevron, full-width purple Continue pill, disabled state with a hint.
- Reduced motion: every change becomes a 150 ms opacity crossfade. No transforms, blur, stagger or effects.
- Ghost preview (`interactive={false}`): shows the first screen, static and not interactive.
- Commit hook rejects AI attribution lines and subjects over 50 characters.
- Medical mode: add `eligibility` to `MEDICAL_INTENTS` in `src/lib/mode.ts`.

## Approaches

| | Approach | Trade-off |
|---|---|---|
| **A (picked)** | One `EligibilityCard` with a screen state machine, like `PaymentCard`'s steps. Pure simulated check in `src/lib/eligibility.ts`. Reusable motion pieces (fade-through, word reveal, black Next pill) go in `intents/shared.tsx` for phase 2. | Follows an existing pattern; smallest diff; phase 2 reuses rather than copies. |
| B | A generic config-driven "flow engine" any card can use | Speculative machinery for cards that don't exist yet. |
| C | One intent per screen | Breaks the one-box model; Esc, ghost and saving would act on separate cards. |

Chris handed over the how; A is Claude's pick.

## Decided with Chris

- Upload is the default on step 1. "Enter insurance info manually" swaps it for the fields; "Upload a photo of your card instead" swaps back.
- Swap transition **A · Fade through** at **½× speed**: out 300 ms (fade + rise 6 px), 100 ms empty beat, blocks fade up 10 px over 520 ms, 90 ms apart, height on spring.morph at half speed (~750 ms). About 1 s in all.
- Section and step changes run at ½×. Taps (press, select, upload pop) stay at normal speed. *(Claude's call, stated to Chris, not objected to.)*
- All four in-between screens, in this order: Stat, Covered tests, Stories, Labs near you. Black **Next →** pill on in-between screens; purple Continue on form steps.
- The eligibility check is **simulated**.
- Stat shows **$0 from the start**, no countdown.
- A new final page shows the coverage info.
- Images: the 13 Gemini 3 Pro images generated on 2026-12-08 for the prototype.
- **Carrier logos stay local.** The fork `cmcecora/shapeshift-jev` is public, so official logos are not committed until each carrier's logo-use rules are checked (Chris's call after the builder check).
- **Footer stays like every other card:** "Esc to clear" and "Add eligibility ↵" always visible, and Enter saves from any screen (Chris's call).

## Design

### 1. Trigger and classification

- `src/lib/jev/types.ts`: add `"eligibility"` to `INTENT_KEYS`.
- `src/lib/jev/mock.ts` (offline classifier): `/\beligib\w*/` adds `eligibility` at weight 8 ("eligibility", "eligibilty", "eligible"). Also "am I covered" / "is my insurance active" / "check my coverage" at weight 7. When eligibility scores ≥ 7, cap `insurance`, `payment`, `price` **and `appointment`** at 3, the same way price already caps its neighbors. (Today "am I covered for a lipid panel" classifies as `appointment` at 0.98.)
- `src/lib/jev/questions.ts`: intent description: "Checking whether health insurance is active or covers a lab test: eligibility, am I covered, is my insurance active, check my coverage".
- `src/lib/parse/eligibility.ts`: `parseEligibility(text)` → `{ carrier, memberId, holder, tests }`. Carrier comes from the 20-tile list in `src/lib/carriers.ts` (its own match patterns, so "anthem" picks the Anthem tile; the Insurance card's `CARRIERS` stays unchanged), falling back to `parseInsurance`. Member ID uses its **own pattern** that also accepts a space-split ID like "W2847 19302" (`parseInsurance` returns nothing for it). Holder comes from `parseInsurance`; tests from `TEST_RE`/`TESTS` in `parse/appointment.ts`. Register it in `parse/index.ts` and `ParsedMap`.
- Registry entry: label "Eligibility", example "insurance eligibility", icon `BadgeCheck`, header label "Insurance eligibility", badge "Demo, simulated" (brand tone), summary `"Eligibility check · {carrier}"` (carrier from the typed text), or "Eligibility check". *(Claude's call.)* The summary **never shows a status**: summaries are built from the typed text only, saved items keep only `{summary, text}`, and the check runs inside the card, so a status there could be wrong. Reopening a saved item restarts at step 1. No change to the shell's shared contracts.
- `MEDICAL_INTENTS`: add `eligibility`.

### 2. Screens

One `screen` state: `insurance → checking → stat → covered → stories → labs → coverage`.

| Step header | Screens |
|---|---|
| Step 1 of 3 · Your insurance | `insurance`, `checking` |
| Step 2 of 3 · What's covered | `stat`, `covered`, `stories`, `labs` |
| Step 3 of 3 · Your coverage | `coverage` |

The back chevron goes to the previous screen, except from `checking` (no back) and back from `stat` to `insurance`.

| Screen | Elements (only these) | Motion |
|---|---|---|
| **insurance**, upload view | Title, two card-shaped upload slots side by side (reuse `UploadSlot` behavior), "Enter insurance info manually" link, purple Continue | Upload preview pops in (normal speed); swap per the decided fade-through |
| **insurance**, manual view | Title; **carrier grid**: 20 logo tiles (4 × 5, logo + name, single-select, selected = purple 1.5 px border + lavender fill), plus "Other" tile opening a text field with the existing `CARRIERS` names as suggestions; card holder name; member ID (mono, uppercase); group number (optional); "Upload a photo of your card instead" link; purple Continue | Tiles cascade in 30 ms apart; select = instant border/fill (normal speed) |
| **checking** | Selected carrier logo, "Checking with {carrier}…", 3 small step lines that tick in order (Finding your plan · Checking lab benefits · Comparing prices) | Ticks land at ~35 %, 70 % and 100 % of a 1.4–1.8 s simulated wait; then fade-through to stat or back to insurance with an error |
| **stat** | Photo `hero-draw` with overlay: `$0` + "for preventive screenings with your {carrier} plan" (Medicare: "for Medicare-covered lab tests"), fine print, black Next | Photo settles 1.06 → 1; line under `$0` word-reveals after the photo; **no number animation** |
| **covered** | Two-tone headline "Your plan likely **covers** these common tests.", 4 rows: name, one-line purpose, purple check, tube photo in a circle; fine print; Next | Rows rise in turn; tubes spin into place (spring); checks pop in turn; headline word-reveals last |
| **stories** | "Sample stories" chip, "Real **savings** start here", carousel of 4 cards: portrait, "Hospital $X" chip (top-left, struck through) and "LabFinder $Y" chip (bottom-right), name, "Saved $Z on …", "Sample story"; arrows, dots; fine print; Next | Strike draws, LabFinder chip pops, savings count up; arrows slide one card on a spring; active dot stretches |
| **labs** | "Based on your plan" chip, "In-network labs **near you**", two explicit balanced columns: map tile (vector, pin + route), storefront, kit, chair, number tile "6", waiting room; status chips on the photos; fine print; Next | Tiles cascade row by row; photos settle; pin drops (bouncy); location ring pulses (CSS loop); "6" is static |
| **coverage** | Status chip (Active / Inactive / Not found), carrier logo + plan name + plan type, masked member ID (`•••• 1302`); **deductible bar** (met / total, "$X left"); **out-of-pocket bar**; "Lab work: you pay N % after deductible" (Medicare: "$0 for covered lab tests"); **price table** for the 4 tests (or the typed tests): *With insurance (est.)* vs *Self pay*, "Cheaper" tag on the lower; fine print "Simulated check. Insurance prices are estimates from Medicare rates." | Bars fill from 0 on a spring after the page settles; rows rise in turn; no counting numbers |

Errors: **Inactive** and **Not found** never reach the in-between screens. `checking` goes back to `insurance` with an inline message under the fields: "We couldn't find an active plan for this member ID. Check the ID, or see self-pay prices." The second option jumps to `coverage` in self-pay-only mode (status chip + price table with self-pay prices only).

Upload path: photos aren't read. Continue runs the check with a demo plan (carrier "Your plan", active), and the stat and coverage pages say "Demo: card photos aren't read."

### 3. Simulated eligibility (`src/lib/eligibility.ts`, pure, no I/O)

`checkEligibility({ carrier, memberId, holder }): EligibilityResult`. It's deterministic: the same input always gives the same result, seeded by a small string hash of `carrier + memberId`.

- **Outcome:** member ID shorter than 5 characters, or containing `NOTFOUND` → `not_found`; containing `INACTIVE` → `inactive`; otherwise `active`. (Test IDs documented in the card's fine print and the PR.)
- **Plan type:** Medicare → "Medicare Part B"; Medicaid → "Medicaid"; TRICARE → "TRICARE Select"; others → PPO / HMO / EPO by hash.
- **Commercial plans:** deductible total from `[500, 1000, 1500, 2500, 3000]`, met = 0–100 % in 10 % steps, OOP max from `[3000, 5000, 7500, 9200]` (≥ deductible), lab coinsurance from `[0, 10, 20]` %, preventive covered 100 % in-network.
- **Medicare:** covered clinical lab tests cost $0 (no deductible or coinsurance for them under Part B). Show the Part B deductible as simulated numbers.
- **Medicaid:** $0 for covered lab tests.
- **Per-test estimate:** `allowed = medicarePrice(test) × multiplier` (commercial 2.0, Medicare and Medicaid 1.0), rounded to dollars. `youPay = preventive ? 0 : min(allowed, deductibleLeft) + coinsurance × max(0, allowed − deductibleLeft)`. Self pay = low end of `SELF_PAY[test]`, or "—" when the catalog has no price. Cheaper = lower of the two.
- **Preventive** for this card: Lipid panel and Hemoglobin A1c count as preventive screenings; CBC and Thyroid panel are diagnostic. This is a simplification, stated in the fine print.
- Default tests: Complete blood count (CBC), Lipid panel, Hemoglobin A1c, Thyroid panel (the catalog names); typed tests replace them, up to 4.
- The simulated wait (1.4–1.8 s, from the hash) lives in the component, not the pure function.

### 4. Motion

- `src/lib/motion.ts`: add half-speed presets next to the existing ones: `spring.morphHalf` (stiffness 95, damping 17, mass 0.9), `spring.settleHalf` (65 / 15 / 1), and `flow` tweens (out 0.3 s, beat 0.1 s, in 0.52 s, stagger 0.09 s, word 0.64 s, word stagger 0.08 s). These are the approved numbers at ½×.
- **Card height:** never set by hand. `MorphContainer` gets an optional `slow` prop that switches its layout transition to `spring.morphHalf`. `Shapeshift.tsx` passes `slow` when the active intent is `eligibility`. Phase 2 decides the default for every card.
- **Screen changes:** `AnimatePresence mode="wait"` keyed by screen. The exit runs first; then the new screen mounts, the shell's `layout` animation resizes it, and the new screen's children stagger in after the 100 ms beat. Shared `FlowScreen` wrapper in `shared.tsx`.
- **`WordReveal`** (shared): splits a string into words and reveals them after the body (start 0.5 s, 80 ms apart, blur 3 → 0, y 4 → 0).
- **`NextPill`** (shared): black, press = scale 0.97 + gray; holds 240 ms before calling `onNext`.
- Carousel: `motion` `animate={{ x }}` on `spring.settleHalf`.
- Effects (covered tubes, checks, stories strike and pop, labs pin, coverage bars) are per-screen `motion` animations with the delays from the prototype at ½×.
- **Verification rule:** sample the shell height every frame across every screen change; after it first reaches its final height it must never move again by more than 2 px.

### 5. Assets

- `public/eligibility/`: the 13 photos, resized to 1000 px wide, JPEG quality ~78 (aim under 200 KB each). Shown with `next/image` and correct `sizes`.
- **Carrier tiles (20):** UnitedHealthcare, Aetna, Cigna, Humana, Anthem, Blue Cross Blue Shield, Kaiser Permanente, Ambetter, Molina Healthcare, Oscar, Highmark, Florida Blue, Blue Shield of California, CareFirst, Health Net, WellCare, EmblemHealth, Medicare, Medicaid, TRICARE.
  - **Committed default (what the public repo shows):** each tile is the carrier's name with a colored initial (monogram) in a brand-neutral palette.
  - **Official logos, local only:** the 17 commercial carriers' official SVG files (never redrawn) go in `public/carriers/`, which is **git-ignored** (add `public/carriers/` to `.gitignore`). Tiles show the logo only when `NEXT_PUBLIC_CARRIER_LOGOS=1` is set in `.env.local`, so public builds never request missing files. *(Claude's call: an env flag instead of image-error fallbacks, which would put 17 404s in the console.)*
  - **Medicare, Medicaid and TRICARE** are government programs: always the name in a neutral tile with a generic icon, never an official seal or mark.
  - **Before committing any logo:** check each carrier's logo-use rules (note in the PR).
- Source: the PNG originals in the main checkout, `/Users/chriscecora/labfinder/shapeshift-jev/.superpowers/brainstorm/gen/originals/lf-*.png` (not in the worktree). Resize them into the worktree's `public/eligibility/`. The PNGs and the generator script stay out of the repo (`.superpowers/`, git-ignored locally).

### 6. Files

New: `src/components/intents/EligibilityCard.tsx` (screens may split into `eligibility/*.tsx` if the file passes ~400 lines), `src/lib/eligibility.ts`, `src/lib/parse/eligibility.ts`, `src/lib/carriers.ts` (20 tiles: name, match pattern, monogram color, logo file, kind), `src/lib/__tests__/eligibility.test.ts`, `public/eligibility/*`. Local only, git-ignored: `public/carriers/*`.

Changed: `.gitignore`, `jev/types.ts`, `jev/mock.ts`, `jev/questions.ts`, `parse/index.ts`, `intents/registry.ts`, `intents/shared.tsx` (FlowScreen, WordReveal, NextPill), `lib/motion.ts`, `lib/mode.ts`, `shapeshift/MorphContainer.tsx`, `shapeshift/Shapeshift.tsx`, and tests in `mock.test.ts` and `parse.test.ts`.

### 7. Testing

- `mock.test.ts`: "eligibility", "insurance eligibility", "insurance eligibilty", "am I covered for a lipid panel" → `eligibility`. "aetna member id W123456" stays `insurance`; "pay with insurance" stays `payment`; "how much is a cbc" stays `price`.
- `eligibility.test.ts`: same input → same result; `NOTFOUND` / short ID → `not_found`; `INACTIVE` → `inactive`; Medicare → $0 for every lab test; a commercial plan with deductible left > allowed → you pay the full allowed; preventive → $0; cheaper flag picks the lower price; a test missing a self-pay price → no cheaper flag.
- `parse.test.ts`: `parseEligibility` reads carrier, member ID and tests from "check my aetna eligibility W2847 19302 for a lipid panel".
- Manual, in the app on `:3006`: walk every screen at normal and reduced motion; Esc from every screen; ghost preview; the inactive and not-found paths; the upload path; frame-sample the shell height per the verification rule.
- `bun run check` passes.

## Left to the builder

- Exact copy within the meanings above.
- Splitting components across files.
- Fine-tuning animation values within ±20 % of the approved numbers if something reads wrong in the real app, reported in the PR.
- Logo sourcing details, within the rules in section 5.
