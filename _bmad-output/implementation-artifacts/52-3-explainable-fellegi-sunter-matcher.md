# Story 52.3: Explainable Fellegi-Sunter Matcher

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user reviewing duplicate suggestions,
I want to see exactly why two records matched,
so that I can decide merges quickly and confidently.

**Epic context:** Epic 52 story 3. With the raw source records (52.1) and the reversible rule store (52.2) in place, 52.3 replaces the current opaque composite scorer with an **explainable Fellegi-Sunter (probabilistic record-linkage) matcher**: each field comparison contributes a log-odds weight, and every candidate pair result carries the per-field breakdown ("why flagged"). That breakdown is what Story 52.6's review panel renders and what Story 52.4's unified engine consumes. This story also replaces the hand-rolled Double Metaphone with `natural` v8's implementation and puts candidate generation on indexed blocking-key columns.

**Audience:** Backend. This is the scoring/matching core. It does not by itself unify the three engines/thresholds (that's 52.4) — but it produces the single matcher that 52.4 will point all three paths at.

**Depends on:** Epic 50 stories **50.1** (canonical `linkedin_url` normalization) and **50.2** (`linkedin_url` as dedupe/blocking key) feed the `linkedin_url_norm` blocking key. Both are currently `backlog`. If 50.1/50.2 have not landed when this story starts, the matcher must degrade gracefully — treat `linkedin_url_norm` as an optional blocking key/comparison that is simply absent, and land the other four keys (`email_norm`, `phone_e164`, `name_dm`, `company_domain`). Do not block on Epic 50; do not silently drop the key when it _is_ available.

## Acceptance Criteria

1. **AC1 — Indexed blocking-key columns generate candidates (NFR-AR5).** Candidate pairs are generated from indexed blocking keys: `email_norm`, `phone_e164`, `name_dm` (name Double-Metaphone code), `company_domain`, and `linkedin_url_norm` (from Epic 50; optional if not yet available — see epic dependency note). Candidate generation is **index-backed** and verified with `EXPLAIN QUERY PLAN` showing index usage (no full-table `json_extract` scan). Whether these are new indexed columns on `entities`, indexed generated columns, or a dedicated blocking-key table is a design decision (recommend a dedicated indexed `contact_blocking_keys` table or indexed columns; today keys live un-indexed inside `properties.dedupe_keys` JSON — `DedupeKeyService`).

2. **AC2 — Fellegi-Sunter per-field log-odds scoring (FR-AR36).** Each compared field contributes a log-odds weight (agreement → +m/u weight, disagreement → −weight), and the pair's total score is the sum. The pair result object includes a **per-field breakdown**: for each field, the raw values compared, whether it agreed/disagreed/was-missing, and the signed weight it contributed. This breakdown is a stable, typed structure (it is the contract Story 52.6 renders and 52.4 consumes).

3. **AC3 — Three-band classification from one threshold pair.** Scores ≥ auto threshold aggregate automatically (subject to AC4); scores in the suggest band (between review and auto) go to the review queue; below review threshold are ignored. Thresholds are read from a single config source. (52.3 introduces the matcher's own threshold read; 52.4 is what guarantees _all_ call sites use this one config — 52.3 must not invent a second competing default.)

4. **AC4 — Never auto-join two records from the same source (review-only).** A candidate pair whose two records originate from the same source (same connector, per 52.1's source records) is **never auto-merged**, regardless of score — it goes to review only. Cross-source pairs at/above auto threshold may auto-aggregate. This is a hard rule (project-context: "Never auto-join two records from the same source"). `keep_separate` rules from 52.2 are honored as hard negatives — a `keep_separate` pair is never surfaced.

5. **AC5 — Replace hand-rolled Double Metaphone with `natural` v8 (FR-AR38), no mutation-test regression (NFR-AR7).** The hand-rolled `doubleMetaphone()` in `ContactDeduplicationStrategy.ts` (~lines 57–187) and any phonetic use in `PhoneticCalculator.ts` / `shared/matching/normalize/Name.ts` are replaced by `natural` v8's `DoubleMetaphone`. `natural` is added to `package.json` dependencies (it is **not currently installed** — verify and add). The Stryker mutation baseline on the dedup domain (**49.84%, `break=45`** — project-context) must not regress; coverage-on-new-code gate (ADR-014) applies. `name_dm` (AC1) uses the `natural` code.

6. **AC6 — Hand-set weights documented with rationale + offline recalibration path.** Initial per-field m/u (or log-odds) weights are hand-set config values, each documented with rationale following Android-tier priors: **identity keys (email, phone, linkedin_url) and exact email/phone are decisive; name-only agreement must be strong (high) to matter; company is corroborating, not decisive.** The config documents a concrete **offline recalibration path**: export a labeled corpus and re-estimate m/u with Splink + DuckDB, then update the config values. (Recalibration itself is offline/out-of-band — the story ships the hand-set config + the documented procedure, not an in-app trainer.)

7. **AC7 — Explainability is testable end to end.** A test feeds two records and asserts the per-field breakdown: which fields agreed, the signed weight each contributed, the total, and the resulting band. A same-source pair at a high score asserts `review` (not auto) per AC4. A `keep_separate` pair asserts "not surfaced."

8. **AC8 — Existing review flow keeps working.** The matcher's output still flows into `DuplicateGroupRepository` / the duplicate-review pipeline unchanged in shape (52.6 enriches the _display_; 52.3 must not break the current `DetectionPipeline` → `DuplicateGroupBuilder` → review contract). Field-score data already has a home: `duplicate_group_members.field_scores JSON` — the per-field breakdown can populate it.

## Tasks / Subtasks

- [ ] **Task 1 — Indexed blocking keys (AC: 1)**
  - [ ] 1.1 Decide storage (recommend indexed columns or a `contact_blocking_keys` table). Migration via `npm run migration:create`. Populate `email_norm`, `phone_e164`, `name_dm`, `company_domain`, `linkedin_url_norm` (optional).
  - [ ] 1.2 Reuse existing normalizers: `shared/matching/normalize/` (`EmailNormalizer`, `PhoneNormalizer` → E.164, `NameNormalizer`), `utils/normalizationUtils` (`normalizeCompanyName`), and the Epic 50 `linkedin_url` normalizer (`utils/contactHelpers.ts` / 50.1). Do NOT reimplement normalization.
  - [ ] 1.3 Index-backed candidate query; capture `EXPLAIN QUERY PLAN` in a test asserting index usage (NFR-AR5).

- [ ] **Task 2 — `natural` Double Metaphone swap (AC: 5)**
  - [ ] 2.1 Add `natural` (v8) to `package.json`; `npm install`. (Confirm it's not already present — grep showed it is not.)
  - [ ] 2.2 Replace `doubleMetaphone()` in `ContactDeduplicationStrategy.ts` and phonetic use in `PhoneticCalculator.ts` / `shared/matching/normalize/Name.ts` with `natural`'s `DoubleMetaphone`. Feed `name_dm` from it.
  - [ ] 2.3 Run Stryker on the dedup domain; confirm no regression below 49.84% / `break=45`. Add tests to hold new code coverage (ADR-014).

- [ ] **Task 3 — Fellegi-Sunter scorer (AC: 2, 3, 6)**
  - [ ] 3.1 Implement the matcher (new module under `deduplication/scoring/` — e.g. `FellegiSunterMatcher.ts`) producing a typed `MatchResult` with `totalScore`, `band`, and `fieldBreakdown[]` (`field`, `valueA`, `valueB`, `agreement: 'agree'|'disagree'|'missing'`, `weight`).
  - [ ] 3.2 Hand-set m/u weights in `DeduplicationConfig` (extend the config; document each with rationale per AC6). Add the Splink+DuckDB recalibration note as a doc comment / design doc.
  - [ ] 3.3 Read thresholds from the single config source (align with `DeduplicationConfig.thresholds` auto 0.93 / review 0.65 — do NOT introduce a new default; 52.4 unifies fully).

- [ ] **Task 4 — Classification rules (AC: 3, 4)**
  - [ ] 4.1 Three-band split. Same-source → force `review` (AC4), using 52.1 source-record connector to detect same-source.
  - [ ] 4.2 Consult 52.2's `AggregationRuleRepository.isKeepSeparate(a,b)` — hard-negative filter before surfacing.

- [ ] **Task 5 — Wire into existing review flow + field_scores (AC: 8)**
  - [ ] 5.1 Feed the matcher through `DetectionPipeline` / `DuplicateGroupBuilder`; persist the per-field breakdown into `duplicate_group_members.field_scores`.
  - [ ] 5.2 Keep the current output contract; regression test the review pipeline.

- [ ] **Task 6 — Tests (AC: 2–7)**
  - [ ] 6.1 Scorer unit tests: per-field weights sum to total; agreement/disagreement/missing; band boundaries.
  - [ ] 6.2 Same-source review-only test; `keep_separate` not-surfaced test.
  - [ ] 6.3 `EXPLAIN QUERY PLAN` index-usage test (NFR-AR5).
  - [ ] 6.4 Metaphone parity/behavior tests for the `natural` swap; Stryker non-regression.

## Dev Notes

### Previous Story Intelligence (52.1, 52.2)

- **52.1 (source records):** the matcher detects "same source" from `contact_source_records.connector`. AC4's review-only rule reads this. Records to compare are the source records (or the aggregate persons) — align with 52.2's pair-identity choice (entity ids recommended).
- **52.2 (aggregation rules):** the matcher MUST consult `isKeepSeparate(a,b)` as a hard negative (AC4) and MUST NOT re-surface a dismissed pair. 52.2 documented the `keep_together`/`keep_separate` precedence — the matcher only proposes; user rules always win. Do not reimplement rule storage; call the 52.2 service.
- **Repo/config patterns** established in 52.1/52.2 (IDatabaseAccess, snake_case rows, single-config discipline) carry forward.

### Current state you are replacing (read first)

- `src/services/kg/workflows/deduplication/ContactDeduplicationStrategy.ts` — hand-rolled `doubleMetaphone()` (~57–187), fuzzball Jaro-Winkler, composite scoring. UU-10: "hand-rolled Double Metaphone carries ~30% of the name score."
- `src/services/kg/workflows/deduplication/config/DeduplicationConfig.ts` — thresholds (auto 0.93 / review 0.65 / noMatch 0.65), `contactWeights` (email .35 / phone .25 / fullName .20 / company .10 / address .10), `similarity` (phonetic boost 0.1), `blocking` (`email_domain`, `phone_area`, `lastname_initial`, `soundex`). The FS weights extend this file.
- `src/services/kg/workflows/deduplication/DedupeKeyService.ts` — current keys are SHA-256 email/phone hashes inside `properties.dedupe_keys` JSON, queried with `json_extract` (NOT index-backed — this is what AC1 fixes). Blocking-key generation currently un-indexed.
- `src/services/kg/workflows/deduplication/scoring/CompositeScorer.ts`, `MatchClassifier.ts` — current scoring/classification; FS replaces/augments.
- `src/services/kg/workflows/deduplication/orchestration/BlockingService.ts`, `ComparisonService.ts`, `MatchingService.ts` — the 5-stage pipeline candidate flow.
- `src/services/kg/workflows/duplicateReview/DetectionPipeline.ts`, `DuplicateGroupBuilder.ts` — output contract to preserve; `duplicate_group_members.field_scores JSON` is the persistence home for the breakdown.
- `src/shared/matching/normalize/` — `EmailNormalizer`, `PhoneNormalizer`, `NameNormalizer` (and `Name.ts` metaphone). Reuse for the norm columns.

### Fellegi-Sunter in one paragraph (so the implementation is correct)

For each comparison field, define `m` = P(agree | true match) and `u` = P(agree | not a match). Agreement contributes `log2(m/u)` (positive), disagreement contributes `log2((1−m)/(1−u))` (negative). Sum across fields = match weight; two thresholds cut it into no-match / possible-match (review) / match (auto). The **explainability win** is that each field's signed contribution is inspectable — that is exactly the per-field breakdown AC2/52.6 need. Hand-set `m`/`u` per AC6 priors; the Splink+DuckDB path re-estimates them from labeled data offline.

### `natural` v8 note

`natural` bundles `DoubleMetaphone` (`natural.DoubleMetaphone.process(word)` → `[primary, secondary]`). Add it as a runtime dep. It is a pure-JS library (no native build) — safe under the native-module-free unit-test rule. Verify the exact v8 API against the installed version's types before wiring (Context7 / the package types), since the class/method surface has shifted across `natural` majors.

### What this story does NOT do

- ❌ It does not, by itself, make creation-time/background/on-demand all use this matcher — that unification is Story 52.4. 52.3 must not add a _second_ threshold default; it reads the canonical config.
- ❌ It does not decide the embeddings question (52.4) — but if you add an embedding comparison field, gate it behind the same config so 52.4 can flip it.
- ❌ No review-panel UI — 52.6 renders the breakdown this story produces.
- ❌ No per-field survivorship — matching decides _grouping_, not displayed values (52.5).

### Project Structure Notes

CREATE: `deduplication/scoring/FellegiSunterMatcher.ts` (+ types), blocking-key migration, blocking-key repository/columns, tests. UPDATE: `DeduplicationConfig.ts` (FS weights + recalibration doc), `ContactDeduplicationStrategy.ts` / `PhoneticCalculator.ts` / `Name.ts` (natural swap), `DetectionPipeline.ts`/`DuplicateGroupBuilder.ts` (wire breakdown → `field_scores`), `package.json` (`natural`).

### References

- Epic: `_bmad-output/planning-artifacts/epics.md` § "Story 52.3" (lines ~532–547) — FR-AR36, FR-AR38, NFR-AR5, NFR-AR7; Epic 50 (50.1/50.2) dependency; Epic 45 embedding substrate (used by 52.4).
- Architecture Review: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` → UU-10 (two engines / three thresholds / hand-rolled Metaphone / no linkedin_url), O-1 (linkedin_url as identity key).
- Project context: `_bmad-output/project-context.md` → "Never auto-join two records from the same source", dedup thresholds canonical in `DeduplicationConfig.ts`, Stryker baseline 49.84% `break=45`, SonarCloud `.sort()` comparator rule (S2871) for any sorting of scores.
- MEMORY.md → "Break a cycle / import a single shared symbol from its leaf", "Dup-matching normalizers must not route through validators" (use matching normalizers, not the validator layer), "GitNexus impact() over-reports for barrel symbols".
- Previous stories: `52-1-raw-source-record-layer.md`, `52-2-aggregation-exceptions-link-store-merge-as-a-reversible-rule.md`.

## Open Questions for Architect

1. **Blocking-key storage** — indexed columns on `entities` vs a dedicated `contact_blocking_keys` table vs indexed generated columns. Recommend a dedicated table (clean indexes, no `entities` schema churn). Confirm.
2. **Epic 50 timing** — is `linkedin_url_norm` (50.1/50.2) available when this starts? If not, ship four keys and add the fifth when 50 lands (matcher must not hard-depend).
3. **FS vs keep-the-composite-scorer** — full FS replacement, or FS as the primary with the composite scorer retired? Retiring reduces the "two engines" problem 52.4 must otherwise solve. Recommend retire the composite path here to make 52.4 smaller.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
