# P1–P11 Handoff — Remaining TODOs

> Checkpoint written 2026-12-09 after shipping the medical fork to
> `feat/eligibility-card` (PR #11). This document is the resumable state:
> everything that works, everything learned, everything still to do.

## What shipped (P1–P11)

1. Live Neon medical DB wired into shapeshift-jev (`/api/tests`, symptoms → all mapped tests)
2. Lay-name layer: migration 0021 (`common_name` + `aliases`), 3,183 test names generated
3. id-capture QR flow ported from wellthii (phone → upload 4 cards → extraction → prefill → auto-advance)
4. Eligibility flow: QR-first insurance step, black Next buttons, no Add-eligibility footer
5. Standalone InsuranceCard extraction with live status indicator
6. Structured address (street/city/state/ZIP) + group number extraction
7. All verified: 318 tests, tsc, eslint clean; real-phone end-to-end; PR #11 open

## Learnings that shape the remaining work

1. **Next 16.3 origin validation**: Server Actions are rejected unless the
   request Origin/Host is in `serverActions.allowedOrigins` (+ `allowedDevOrigins`
   for dev resources). The phone QR flow needed the LAN IP, the bare host, AND
   `"null"` (in-app webview posts send `Origin: null`). Production needs the
   deployed domain — already added. **Any new host/port requires a config edit + restart.**
2. **Dev server state can lie**: stale route manifests, first-hit type-render
   responses, and 201-byte HTTP/1.1 truncations are compile artifacts, not bugs.
   Retry before chasing. The real phone bug was invisible: the capture layout
   renders a 500 as a blank white page (no error UI).
3. **Anthropic credentials**: the shell's `ANTHROPIC_BASE_URL`/`AUTH_TOKEN` is a
   DeepSeek gateway (via `claude-ds`), not Anthropic — "the API works" was a
   false signal; the first 3,183 lay names came from DeepSeek (user chose to keep).
   `.env.local` keys are dead; the fresh key lives only in the worktree env file.
   The Batches API + `models.list` are unavailable through the gateway — the name
   CLI uses a concurrent `messages.create` loop instead.
4. **Model pins retire**: date-suffixed IDs (`claude-sonnet-4-5-20250929`,
   `claude-haiku-4-5-20251001`) 404 now. Current pins in use: `claude-sonnet-5-5`
   (extraction), `claude-haiku-5-5` (names). **wellthii's production pin is still
   the dead Sonnet — see B4.**
5. **Extraction schema budget**: each null-union doubles the constrained-grammar
   state space; the API rejects "too complex" schemas. New fields must be
   required-strings with empty-string fallback (city/zip/group pattern), and
   confidence values stay required numbers.
6. **Graph edges are noisy**: `symptoms_tests`/`diseases_tests` were seeded
   transitively via shared body parts (confidence 0.65, no stored per-edge
   confidence). Common symptoms (e.g. Fatigue) rank OUTSIDE the top-2000 symptom
   set because their degree is low — so their cards still show clinical names.
7. **`redirect()` throws NEXT_REDIRECT** — never wrap a server-action body in a
   try/catch that swallows it (already bit us once in instrumentation).
8. **DB shared across environments**: one Neon DATABASE_URL for dev/preview/prod
   of wellthii. shapeshift-jev writes only `id_capture_*` rows + reads the graph.
9. **The `gsd` CLI exists** (`gsd headless …`) but its LLM commands need `gsd config`;
   repo docs remain the dependable checkpoint.

## Remaining TODOs

### A. Build the telehealth booking page (task 4)
- [ ] Fetch the live labfinder.com book-telehealth page (screenshot was unreadable) and carbon-copy it as `/book-telehealth` in shapeshift-jev
- [ ] Wire the eligibility coverage screen's Next into it (already routes to the stub)
- [ ] Build the logged-out vs existing-user split — **no auth system exists in shapeshift-jev**; needs a decision: localStorage flag, or wait for auth. Currently everyone routes to `/book-telehealth`

### B. Data-quality fixes
- [ ] B1. Per-edge confidence: `symptoms_tests` has no confidence column — add one (or a filtered edge table) so the card can confidence-filter at query time (the agreed substitute for the skipped HPO-A re-derive)
- [ ] B2. HPO-A re-derive decision revisited: script exists (`scripts/etl/hpoa-rederive-diseases-symptoms.ts`) but hard-deletes all 3M `diseases_symptoms` rows (doc comment lies — it demotes nothing). If revived: patch to demote into `relationship_candidates` first, back up the table
- [ ] B3. Symptom ranking artifact: consumer symptoms like Fatigue rank outside the top-2000; the name batches should be widened (see C) or the ranking re-weighted
- [ ] B4. **wellthii production**: body-part-dir's `TIER2_MODEL` (`claude-sonnet-4-5-20250929`) is dead and its `.env.local` key 401s — production extraction on wellthii is broken until both are fixed. Also its `.env.local` ANTHROPIC_API_KEY is a bearer-format token (wrong key type)
- [ ] B5. `DEFAULT_TESTS` in `src/lib/eligibility.ts` still hardcodes the 4 tests on the coverage screen — swap for the DB-driven list from `/api/tests`

### C. Name-generation extension
- [ ] Symptoms batch: `generate-names.ts --family symptoms --limit 2000` (ranked by `disease_deg + 2*test_deg + bp_deg`)
- [ ] Diseases batch: `--family diseases --limit 1000`
- [ ] Optional widen: all junctioned tests (~30-40K rows; multi-hour run) to kill remaining clinical names on cards
- [ ] Quality check the first 3,183 test names (DeepSeek-generated) against the current batch

### D. Deployment (PR #11)
- [ ] Set Vercel env vars on the project: `DATABASE_URL`, `ANTHROPIC_API_KEY` (fresh), `TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET`, `TWILIO_VERIFY_SERVICE_SID`, `ID_CAPTURE_SESSION_SECRET`, `ID_CAPTURE_PUBLIC_BASE_URL=https://shapeshiftui.vercel.app`, `BLOB_READ_WRITE_TOKEN_UPLOADS`, `CRON_SECRET`, `NEXT_PUBLIC_SITE_URL`
- [ ] Merge PR #11 → main deploys to shapeshiftui.vercel.app
- [ ] Prod smoke test: QR flow on the deployed domain (origin config already covers it)

### E. Hygiene
- [ ] body-part-dir drizzle journal is out of sync with on-disk migrations (0019/0020 never journaled; migration 0021 applied via psql) — `drizzle-kit generate` will keep producing broken diffs until reconciled
- [ ] Orphan test row: `id_capture_sessions` #127 (phone +15551234567) — retention cron sweeps it
- [ ] `allowedDevOrigins` holds the current Mac LAN IP — a DHCP change breaks local phone testing until the config is updated
- [ ] `/api/extract-insurance-card` rate limit is in-process (30/min) — resets per serverless instance; DB-backed limit if abuse appears
- [ ] InsuranceCard back-slot upload is still demo-only (extraction wired on the front only)
- [ ] No tests ported for the id-capture libs (wellthii's vitest suites weren't ported) — add at least the token/handoff happy paths before prod
