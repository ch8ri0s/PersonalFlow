# One Dedup Engine, One Threshold, Embeddings Decided — Solution Design (Story 52.4)

**Status:** Proposed (design gate — pending human review)
**Date:** 2026-07-08
**Story:** 52.4 — consolidate all dedup scoring onto the 52.3 `FellegiSunterMatcher`, one threshold config, resolve `EmbeddingConfig`.
**Decision on aggressiveness:** user approved the **full engine swap** (accepting the live dedup-accuracy behavior change).

---

## 1. Reality: four scoring engines + two config systems (not one)

Grounding found the divergence is wider than "one composite scorer":

| Engine | Location | Consumed by | Fate |
|---|---|---|---|
| **A** `ContactDeduplicationStrategy.calculateSimilarityFromNormalized` | `deduplication/ContactDeduplicationStrategy.ts:613` | `ComparisonService`→`DeduplicationOrchestrator`→`DeduplicationService`→**background + on-demand review pipeline** | producer swapped to FS |
| **B** `calculateContactSimilarity` (0.4/0.4/0.3/0.2) | `search/duplicateSearch/scoring.ts` (`@deprecated`) | `DuplicateSearchService`→`SearchServiceFacade.findDuplicates`→**creation-time** (`ContactCreationWorkflow.trySimilarityDedup`, thr 0.7) | creation-time re-routed to FS |
| **C** `calculateMultiStrategyConfidence` (email1.0/phone0.9/name0.7/emb0.8) | `duplicateMatchStrategies.ts:159` | `DuplicateScanService` (thr 0.7) — a separate on-demand surface | re-routed to FS |
| **D** `FellegiSunterMatcher` (52.3) | `deduplication/scoring/FellegiSunterMatcher.ts` | nobody yet | the one engine |

**Thresholds** (all plain `score ≥ threshold` cutoffs against 0-1 outputs — safe to re-point): `DeduplicationService` 0.8/0.85/globalDefault 0.8; `DeduplicationOrchestrator.types` local `DEFAULT_CONFIG.threshold` 0.8; creation-time 0.7; scan 0.7; `DuplicateReviewService` 0.85. **Target:** all → `DeduplicationConfig.thresholds` (auto 0.93 / review 0.65).

**Out of scope (flagged):** `src/config/deduplication.config.ts` (`DeduplicationConfigLoader`, vector/LLM tri-state, `vector.similarityThreshold=0.85`) is a *separate* config exercised by `deduplication-tristate-flow.test.ts`. The story names only `DeduplicationConfig.thresholds`; collapsing the tri-state loader too would balloon scope — left for a follow-up, noted here.

## 2. The linchpin: `UnifiedDedupMatcher` adapter

New `deduplication/scoring/UnifiedDedupMatcher.ts` wraps `FellegiSunterMatcher` so every path calls ONE thing. It resolves the two contract mismatches grounding flagged:

- **field_scores [0,1] contract (blocker):** FS `fieldBreakdown[].weight` is log-odds (`-9.6..+9.9`) — feeding it into `duplicate_group_members.field_scores` violates `validateFieldScores` (0-1) and every consumer. The adapter emits `SimilarityScore.fieldScores` as **per-field agreement mapped to [0,1]**: `agree→1, disagree→0, missing→omit`. This keeps `ClusteringService` max-merge + `DuplicateGroupBuilder` + the stored contract **unchanged** (AC4). The rich signed-weight `fieldBreakdown` is carried separately for 52.6.
- **binary → three-band:** the adapter returns `{ overall: normalizedScore, band, isDuplicate, fieldScores, fieldBreakdown }`. Pipeline consumers keep using `overall`/`isDuplicate` (band collapses to `isDuplicate = band !== 'no_match'` at `reviewThreshold`); creation-time uses `band` for the auto-merge decision.

Adapter contract:
```ts
class UnifiedDedupMatcher {
  constructor(deps: { config?: DeduplicationConfig; sourceRecordRepo?: ContactSourceRecordRepository; aggregationRuleService?: AggregationRuleService });
  // Produces the SAME SimilarityScore shape the pipeline already consumes.
  scoreNormalized(a: NormalizedEntity, b: NormalizedEntity): SimilarityScore; // for ComparisonService
  scorePair(a: FsComparisonRecord, b: FsComparisonRecord, ids?: { aId?: string; bId?: string; aSource?: string; bSource?: string }): UnifiedMatchResult; // for creation-time + scan
}
interface UnifiedMatchResult { overall: number; band: FsBand; isDuplicate: boolean; fieldScores: Record<string, number>; fieldBreakdown: FsFieldContribution[]; sameSource: boolean; keepSeparate: boolean; }
```
- `sameSource`: compare the two entities' `source` (or 52.1 `connector` via `sourceRecordRepo` when both persisted). `keepSeparate`: `aggregationRuleService.isKeepSeparate(aId,bId)` when both ids real (creation-time's new side has no id → skipped there, honored by the later background sweep — documented).

## 3. Embeddings decision (AC3) — fold the real cosine as an FS field (3a) + delete the decoy (3b)

- **Delete** the fully-dead `EmbeddingConfig` interface + `embedding` block in `DeduplicationConfig.ts` and the two self-referential validator hits (confirmed: nothing executes it) + the `embedding` toggles in `createFastConfig`/`createThoroughConfig`.
- **Keep the working signal, unified:** the real on-demand cosine (`duplicateMatchStrategies.checkEmbeddingSimilar` over `entities.embedding` BLOBs, `cosineSimilarity`, thr 0.85) becomes an **optional FS comparison field** `embedding_similarity` in the matcher, gated by a `fellegiSunter.embedding` config (`enabled`, `m`, `u`, `cosineThreshold`) that is *actually executed*. When both entities have embeddings and cosine ≥ threshold → `agree`. This is honest 3a: one config, one executed path, no decoy. `grep EmbeddingConfig` → nothing after.

## 4. Path-by-path routing

- **A / pipeline (`ComparisonService.ts:104,219`):** replace `strategy.calculateSimilarityFromNormalized` with `unified.scoreNormalized`. Inject `UnifiedDedupMatcher` (+ repos) into `ComparisonService` via the two composition roots. `DeduplicationService`/orchestrator thresholds → `DeduplicationConfig.thresholds.reviewThreshold`. `field_scores` + review flow unchanged.
- **B / creation-time (`ContactCreationWorkflow.trySimilarityDedup`):** route through `unified.scorePair` (via `DeduplicationService` or the adapter directly), band-driven: `auto`→auto-merge, else create (+ flag on `review`). Drop the 0.7 literal + the `@deprecated` `calculateContactSimilarity` fuzzy branch for contacts.
- **C / scan (`DuplicateScanService`):** replace `findMatchReasons`+`calculateMultiStrategyConfidence` with `unified.scorePair`; the embedding signal is now an FS field. Threshold from config.

## 5. Consumers to update (binary→band) — bounded
`MatchingService.matchPair` (`isDuplicate = score ≥ threshold`) keeps working (threshold = reviewThreshold). Creation-time + scan switch to `result.band`. No schema change.

## 6. Tests
- SC004/SC005 are **hash-based** — unaffected (verified). `deduplication-tristate-flow.test.ts` exercises the *separate* loader config — out of scope (flag).
- Update `MatchingService`/`ComparisonService`/`DeduplicationService` unit tests that assert the old producer/0.8 literal.
- Add **single-source-of-truth test** (AC2): changing `DeduplicationConfig.thresholds` moves all routed paths.
- Adapter unit tests: 0-1 fieldScores mapping; band; sameSource/keepSeparate; embedding field.
- Review-flow regression (AC4): groups still build, `field_scores` still 0-1 populated.
- Full dedup regression suite; mind Stryker (49.88%, break=44) — `ContactDeduplicationStrategy` stays present (engine A internals unused once producer swapped, but not deleted in this story to avoid a larger mutation-coverage shift; retire in a cleanup follow-up).

## 7. Phasing
1. **Adapter** (`UnifiedDedupMatcher` + embedding FS field + `EmbeddingConfig` deletion + config threshold accessors + unit tests) — linchpin.
2. **Engine A** pipeline swap + threshold collapse + repo wiring + regression.
3. **Engines B + C** creation-time + scan routing + single-source test + consumer band updates.

## Out of scope
- ❌ Survivorship / value decisions (52.5) — the creation-time spread-merge stale-wins *value* bug stays.
- ❌ Collapsing the separate `DeduplicationConfigLoader` tri-state config (follow-up).
- ❌ Deleting `ContactDeduplicationStrategy`/composite scorer code (retire in a cleanup follow-up to bound the Stryker/mutation shift).

## Open items for the reviewer
- Accepting the live detection-behavior change (FS 0.93/0.65 vs composite 0.85). User approved the full swap.
- field_scores agreement→[0,1] mapping (vs storing raw log-odds — would break the contract).
- Embeddings as an FS field (3a) vs pure removal (3b).
- Leaving the tri-state `DeduplicationConfigLoader` + `ContactDeduplicationStrategy` code as documented follow-ups.
