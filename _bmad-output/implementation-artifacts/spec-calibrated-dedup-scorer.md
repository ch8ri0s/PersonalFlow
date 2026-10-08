---
title: 'Calibrated local dedup scorer with split-conformal review band'
type: 'feature'
created: '2026-10-08'
status: 'draft'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/src/services/kg/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The dedup band split (auto-merge `0.93` / review `0.65`) is hand-set and its error rate is unknown. Every pair in between costs a human review, even though the user's own merge and dismiss decisions are stored as labelled pairs in `aggregation_rules`.

**Approach:** Build a fully local pipeline with three parts. (1) A script exports human-labelled pairs and recomputes their Fellegi-Sunter field breakdown. (2) It fits an L2 logistic regression over those features and derives split-conformal thresholds for a target false-merge rate α and missed-duplicate rate β. (3) The matcher uses the resulting model JSON to choose the band. This happens only when a compile-time flag is on and a model file exists; otherwise behaviour is unchanged.

## Boundaries & Constraints

**Always:**
- Pure TypeScript with no new runtime or dev dependencies. Training runs in the repo's TypeScript tooling and calls the real `FellegiSunterMatcher.computeFieldBreakdown`, so features cannot drift from production.
- The model JSON is trained on personal data. It is written outside the repo (default `<userData>/dedup-calibration.json`, overridable with `--out`) and is never committed.
- Hard rules survive calibrated mode unchanged: `keepSeparate` → `no_match`, `sameSource` never `auto`, and `applyEvidenceGate` still runs after the band is chosen.
- Calibration only re-decides pairs whose `normalizedScore >= config.thresholds.reviewThreshold`. Lower pairs stay `no_match` because humans never labelled that region, so it is out of distribution.
- Flag off (the default), missing model, or invalid model → bit-identical to today. `thresholdSingleSource.test.ts` and all existing dedup unit suites pass untouched.
- Labels come from `aggregation_rules` with source `manual_merge` (positive) or `dismiss` (negative). `auto` and `migration` rows are not human labels and are excluded.

**Never:**
- No schema migration, no writes to user data, no change to `DEFAULT_DEDUP_CONFIG` values.
- No Python or sklearn, no network, no cloud provider.
- No renderer or UI changes (52-6 panel untouched).
- Don't emit a model when either class has fewer than 30 labelled pairs; exit non-zero with a clear message instead.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Train happy path | ≥30 pos and ≥30 neg labels | Model JSON `{version:1, features, weights, bias, alpha, beta, tauHigh, tauLow, nTrain, nCal, trainedAt}` plus a printed report (counts, Brier, empirical false-merge rate on the calibration split) | N/A |
| Too few labels | <30 in either class | No file written; message names the counts | exit code 1 |
| Entity row missing | Labelled id has no `entities` row (hard-deleted) | Pair skipped and counted in the report as `skipped` | continue |
| Conformal index out of range | Calibration negatives too few for α (`⌈(n+1)(1-α)⌉ > n`) | `tauHigh = Infinity` → calibrated mode never auto-merges | warn in report |
| Lower index < 1 | `⌊(n+1)β⌋ < 1` | `tauLow = -Infinity` → nothing in the band is sent to no_match | warn |
| Runtime classify | flag on, model valid, score ≥ reviewThreshold | p > tauHigh → `auto` (unless sameSource); p < tauLow → `no_match`; else `review` | N/A |
| Bad model file | unparsable / wrong version / feature list mismatch | Loader returns `null` → fixed thresholds | log warn once |

</frozen-after-approval>

## Code Map

- `src/services/kg/workflows/deduplication/scoring/FellegiSunterMatcher.ts` -- `match()` :417 composes `computeFieldBreakdown` :277 → `normalizeScore` :357 → `classify` :369 → `applyEvidenceGate` :393. Constructor :158 takes `{config}`. Hook point: `match()`. Do not change `classify` semantics.
- `.../scoring/UnifiedDedupMatcher.ts` -- builds the FS matcher at :133 from `deps`; pass the calibration through here.
- `.../deduplication/HistoricalDedupSweep.ts` -- `toFsRecord` :427 and module-level `extractContactFields` :152 turn a contact row into an `FsComparisonRecord`. Extract them into an exported helper and reuse it, without changing behaviour.
- `src/repositories/AggregationRuleRepository.ts` -- pairwise labels; `record_a<record_b`. Add a read method. The repo-coverage gate requires a test.
- `src/shared/featureFlags.ts` -- compile-time `export const` booleans only (pattern: `CLOUD_AI_PROVIDERS_ENABLED`).
- Composition sites constructing `UnifiedDedupMatcher`: `src/electron/serviceInitialization.ts:175`, `src/electron/initialization/workflow-services.ts:101`, `src/core/composition/CoreServiceRegistry.ts:336`, `src/mcp/headlessInit.ts:79`.
- `scripts/db-info.cjs` -- example of the userData path resolution and `better-sqlite3` opening pattern.
- Tests live in `tests/unit/services/kg/workflows/deduplication/**` (no colocated tests).

## Tasks & Acceptance

**Execution:**
- [ ] `src/shared/featureFlags.ts` -- add `DEDUP_CALIBRATION_ENABLED = false` with a doc comment -- gate.
- [ ] `src/services/kg/workflows/deduplication/calibration/logisticRegression.ts` -- pure `fitLogistic(rows, {l2, maxIter})` (Newton/IRLS, deterministic) and `predict(model, x)` -- model.
- [ ] `.../calibration/conformal.ts` -- pure `splitConformalThresholds({negScores, posScores, alpha, beta})` returning `{tauHigh, tauLow}` per the matrix, with `tauLow` clamped ≤ `tauHigh`; plus `seededStratifiedSplit(rows, calFraction=0.3, seed)` -- thresholds.
- [ ] `.../calibration/features.ts` -- `toFeatureVector(fieldBreakdown)`: a fixed ordered field list, signed `weight` per field (0 when missing), plus `sameSource`. Export `FEATURE_NAMES` -- single feature contract shared by training and runtime.
- [ ] `.../calibration/DedupCalibration.ts` -- type + `parseCalibrationModel(json)` (validates version/features) + `classifyCalibrated(model, breakdown, normalizedScore, opts, reviewThreshold)` -- runtime decision.
- [ ] `.../calibration/loadDedupCalibration.ts` -- `loadDedupCalibration(path)` returns `null` unless the flag is on and the file is valid -- the only I/O at runtime.
- [ ] `FellegiSunterMatcher.ts` + `UnifiedDedupMatcher.ts` -- optional `calibration` constructor option; in `match()`, use `classifyCalibrated` when present, else `classify` -- hook.
- [ ] 4 composition sites -- pass `calibration: loadDedupCalibration(<userData>/dedup-calibration.json)` -- wiring.
- [ ] `HistoricalDedupSweep.ts` -- move the row→record logic into exported `contactRowToFsRecord` (new `.../deduplication/contactRowToFsRecord.ts`) -- reuse.
- [ ] `AggregationRuleRepository.ts` -- `listBySources(sources)` -- label read.
- [ ] `.../calibration/buildTrainingSet.ts` -- labels + entity rows → `{x, y}` rows, counting skipped pairs -- export.
- [ ] `scripts/train-dedup-calibration.ts` (run with `ts-node`; `npm run dedup:calibrate`) -- `--db`, `--out`, `--alpha 0.01`, `--beta 0.05`, `--seed 42`; prints the report -- CLI.
- [ ] Unit tests under `tests/unit/services/kg/workflows/deduplication/calibration/` cover the matrix: fit on separable synthetic data, the conformal guarantee on synthetic data (empirical false-merge ≤ α + tolerance over seeds), infinite-threshold edges, parse rejection, flag-off identity in `match()`, and hard rules in calibrated mode. Add a repository test for `listBySources`.

**Acceptance Criteria:**
- Given the flag is false, when any dedup suite runs, then results equal today's.
- Given a valid model and the flag on, when a `sameSource` pair has p > tauHigh, then the band is `review`.
- Given a `keepSeparate` pair, then the band is `no_match` in both modes.
- Given 2000 synthetic exchangeable pairs and α=0.05, when thresholds are computed and applied to a held-out set, then the false-merge rate is ≤ 0.07 on average across 20 seeds.

## Design Notes

Split-conformal thresholds are computed on the calibration split's probabilities p. `tauHigh` is the ⌈(n_neg+1)(1−α)⌉-th smallest negative score, so a new non-duplicate exceeds it with probability ≤ α. `tauLow` is the ⌊(n_pos+1)β⌋-th smallest positive score. The guarantee is marginal over pairs *like those humans reviewed*: reviewed pairs were pre-selected by the old thresholds. That is why calibration is confined to `normalizedScore ≥ reviewThreshold`. The report must state this caveat.

## Verification

**Commands:**
- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no new errors
- `npx vitest run tests/unit/services/kg/workflows/deduplication tests/unit/repositories` -- expected: all pass
- `npm run check:circular && npm run check:repo-coverage` -- expected: pass

## Implementation Notes

## Spec Change Log

## Review Triage Log
