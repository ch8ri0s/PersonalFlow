# Explainable Fellegi-Sunter Matcher — Solution Design (Story 52.3)

**Status:** Proposed (design gate — pending human review)
**Date:** 2026-07-08
**Story:** 52.3 — Explainable Fellegi-Sunter Matcher
**Builds on:** 52.1 (source records), 52.2 (aggregation rules). Consumed by 52.4 (engine unification) + 52.6 (review panel).

---

## 1. Scope decision — additive matcher, not a pipeline replacement

The story itself states 52.3 "does not make creation/background/on-demand all use this matcher — that unification is Story 52.4… it produces the single matcher that 52.4 will point all three paths at." So 52.3 ships the **matcher + blocking infrastructure as new, isolated, tested modules**, and does **not** rip out the existing (mutation-gated, heavily-tested) composite scorer. This keeps the Stryker baseline (49.88%, `break=44`) safe and the change reviewable.

Two deliberate deferrals, documented for the reviewer:
- **Legacy `doubleMetaphone` swap (AC5).** The hand-rolled `doubleMetaphone` in `ContactDeduplicationStrategy.ts` is module-private and only feeds the *composite* scorer's `calculateNameSimilarity`. The **new** FS matcher uses `natural` v8's `DoubleMetaphone` (satisfying FR-AR38 for the new path + the `name_dm` blocking key). Replacing the legacy one in isolation would change composite-scorer behavior and risk its tests with no offsetting benefit before 52.4 retires that path — so the legacy retirement rides with **52.4** (Open Question 3 recommends exactly this). `natural` is added as a dependency now.
- **Live pipeline wiring (AC8).** 52.3 does not route `DetectionPipeline` through the FS matcher (that is 52.4's "one engine"). AC8 is satisfied by being **additive** (the existing `DetectionPipeline → DuplicateGroupBuilder → review` contract is untouched) plus proving the FS breakdown is `field_scores`-shaped (0-1, mergeable into `duplicate_group_members.field_scores`).

## 2. Fellegi-Sunter scorer (AC2, AC3, AC6)

For each comparison field: `m = P(agree | match)`, `u = P(agree | non-match)`. Agreement contributes `log2(m/u)` (+), disagreement `log2((1−m)/(1−u))` (−), missing contributes 0. Sum = match weight.

- New module `deduplication/scoring/FellegiSunterMatcher.ts` producing a typed `MatchResult`:
  ```ts
  interface FsFieldContribution { field: string; valueA: string|null; valueB: string|null; agreement: 'agree'|'disagree'|'missing'; weight: number; }
  interface FsMatchResult { totalScore: number; normalizedScore: number; band: 'auto'|'review'|'no_match'; fieldBreakdown: FsFieldContribution[]; sameSource: boolean; keepSeparate: boolean; }
  ```
- Fields compared: `email` (email_norm exact), `phone` (phone_e164 exact), `name` (name_dm phonetic + string similarity), `company` (company_domain), `linkedin_url` (linkedin_url_norm exact). Identity keys (email/phone/linkedin) decisive; name-only strong-agreement required; company corroborating (AC6 priors).
- **Config (AC6):** extend `DeduplicationConfig` with `fellegiSunter: { fields: { [field]: { m: number; u: number } }, … }`, each documented with rationale. **Reuse the existing `thresholds` (auto 0.93 / review 0.65)** — no second threshold default. The FS `totalScore` (log-odds) is mapped to a 0-1 `normalizedScore` (logistic) compared against those thresholds. Doc-comment the Splink+DuckDB offline recalibration path.

## 3. Classification (AC3, AC4)

- Three-band from `normalizedScore` vs `thresholds`: `≥ autoMerge` → auto; `[reviewThreshold, autoMerge)` → review; `< reviewThreshold` → no_match.
- **Same-source review-only (AC4):** if both records share a `connector` (via `ContactSourceRecordRepository.getByEntity(a/b).connector` intersection), force `band = 'review'` even at auto score. Hard project rule.
- **`keep_separate` hard negative (AC4):** if `AggregationRuleService.isKeepSeparate(a,b)` → `band = 'no_match'`, `keepSeparate=true` (never surfaced). Consulted before banding.

## 4. Indexed blocking keys (AC1)

New dedicated table (Open Q1 recommendation — no `entities` schema churn):
```sql
CREATE TABLE contact_blocking_keys (
  entity_id        TEXT PRIMARY KEY,
  email_norm       TEXT,
  phone_e164       TEXT,
  name_dm          TEXT,      -- natural DoubleMetaphone primary code
  company_domain   TEXT,
  linkedin_url_norm TEXT,
  updated_at       INTEGER NOT NULL,
  FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
);
CREATE INDEX idx_cbk_email_norm ON contact_blocking_keys(email_norm);
CREATE INDEX idx_cbk_phone_e164 ON contact_blocking_keys(phone_e164);
CREATE INDEX idx_cbk_name_dm ON contact_blocking_keys(name_dm);
CREATE INDEX idx_cbk_company_domain ON contact_blocking_keys(company_domain);
CREATE INDEX idx_cbk_linkedin_url_norm ON contact_blocking_keys(linkedin_url_norm);
```
- Migration `20260709000000-add-contact-blocking-keys.ts` (> 20260708000000).
- `BlockingKeyRepository` (`IDatabaseAccess`): `upsert(entityId, keys)`, `getCandidates(keys)` (index-backed `WHERE email_norm=? OR phone_e164=? OR …` — or per-key UNION for index use), `deleteByEntity`, `getByEntity`.
- `BlockingKeyService.computeKeys(entity)` — reuses `EmailNormalizer.normalize`, `PhoneNormalizer.normalize` (E.164), `NameNormalizer` + `natural` DoubleMetaphone for `name_dm`, `normalizeCompanyName`→domain, `normalizeLinkedInUrl`. **Reuse, never reimplement.**
- **AC1 EXPLAIN test:** a test populates rows and asserts `EXPLAIN QUERY PLAN` uses `idx_cbk_*` (no `SCAN`).
- **Live population (light additive tap):** populate `contact_blocking_keys` on contact create via a non-fatal tap in `ContactWorkflowFacade` (mirroring 52.1's source-record tap), so the table isn't inert. Historical backfill rides with 52.7.

## 5. `natural` v8 (AC5, FR-AR38)

`npm install natural` (pure-JS, no native build). Verify the installed API before wiring (`natural.DoubleMetaphone.process(word)` → `[primary, secondary]` across majors). Used only in the new FS matcher + `name_dm`. Not in Stryker allowlist (new module) — no mutation regression.

## 6. Files

**CREATE:** `deduplication/scoring/FellegiSunterMatcher.ts` (+types), `20260709000000-add-contact-blocking-keys.ts`, `BlockingKeyRepository.ts`, `deduplication/blocking/BlockingKeyService.ts`, `src/types/` FS + blocking-key types, tests.
**UPDATE:** `DeduplicationConfig.ts` (add `fellegiSunter` + recalibration doc), `package.json` (`natural`), `ContactWorkflowFacade.ts` (non-fatal blocking-key population tap).
**UNTOUCHED (deferred to 52.4):** `ContactDeduplicationStrategy.ts` legacy `doubleMetaphone`, `DetectionPipeline`/`ClusteringService` scoring path.

## 7. Tests (AC2–AC7)

Scorer: per-field weights sum to total; agree/disagree/missing; band boundaries. Same-source → review (not auto). `keep_separate` → not surfaced. `EXPLAIN QUERY PLAN` index-usage (AC1/NFR-AR5). `natural` DoubleMetaphone behavior + `name_dm` generation. field_scores-shape compatibility (AC8). Blocking-key repo upsert/candidate/delete + service computeKeys via reused normalizers. Migration up/down.

## Out of scope
- ❌ Unifying the three engines / retiring the composite scorer (52.4).
- ❌ Replacing the legacy `doubleMetaphone` in `ContactDeduplicationStrategy` (52.4).
- ❌ Review-panel UI (52.6); per-field survivorship (52.5); embeddings decision (52.4).

## Open items for the reviewer
- Additive-matcher scope (matcher built; 52.4 wires it) vs full pipeline replacement now.
- Deferring the legacy `doubleMetaphone` retirement to 52.4.
- Dedicated `contact_blocking_keys` table vs indexed columns on `entities`.
- Adding `natural` (bundle size) now vs at 52.4.
