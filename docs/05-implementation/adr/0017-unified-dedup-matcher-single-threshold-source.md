# ADR-0017: One dedup scoring engine (UnifiedDedupMatcher) and a single threshold source

**Status:** Accepted
**Date:** 2026-07-08
**PR:** #610

## Context

Grounding for Story 52.4 found deduplication scoring had diverged into **four** disjoint engines feeding **three** call paths, each with its own hardcoded threshold:

- **A** — `ContactDeduplicationStrategy.calculateSimilarityFromNormalized` → `ComparisonService` → the background/on-demand review pipeline (thresholds 0.8/0.85).
- **B** — `calculateContactSimilarity` (`@deprecated`, 0.4/0.4/0.3/0.2 weights) → `SearchServiceFacade.findDuplicates` → creation-time (`ContactCreationWorkflow`, 0.7).
- **C** — `calculateMultiStrategyConfidence` → `DuplicateScanService` on-demand scan (0.7).
- **D** — the Story 52.3 `FellegiSunterMatcher`, consumed by nobody.

Thresholds were scattered across `DeduplicationService`, `DeduplicationOrchestrator.types`, creation-time, and scan — so the same pair could be judged a duplicate on one path and not another, and there was no single knob to tune. A separate dead `EmbeddingConfig` decoy in `DeduplicationConfig` implied an embeddings decision that no code executed.

## Decision

Route **all three paths through one adapter**, `UnifiedDedupMatcher` (`src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher.ts`), wrapping the 52.3 `FellegiSunterMatcher`:

- The adapter emits the **same `SimilarityScore` shape** the pipeline already consumes, mapping FS per-field agreement to a [0,1] `fieldScores` map (`agree→1`, `disagree→0`, `missing→omit`) so `duplicate_group_members.field_scores`, `ClusteringService`, and the review contract are unchanged.
- It resolves the two inputs FS can't derive alone: `sameSource` (from explicit source strings or `ContactSourceRecordRepository` connectors — Story 52.1) and `keepSeparate` (from `AggregationRuleService.isKeepSeparate` — Story 52.2), applied as hard rules.
- **One threshold source:** every path now reads `DeduplicationConfig.thresholds` (review `0.65` / auto `0.93`); the 0.8/0.85/0.7 literals are removed. A single-source test proves changing the one config moves all routed paths.
- **Embeddings decided:** the dead `EmbeddingConfig` decoy is deleted; the real on-demand cosine is folded into the matcher as an *executed* `fellegiSunter.embedding` FS field.
- Company dedup stays on its own strategy (out of scope).

## Consequences

- Detection behavior changes (user-approved full swap): the default duplicate cutoff drops from 0.8/0.85 to the 0.65 review boundary; auto-merge stays 0.93. SC004/SC005 hash-based regression stayed green — no false-positive regression surfaced.
- Tuning dedup aggressiveness is now a single config edit, not a code hunt across four call sites.
- `sameSource` can only ever downgrade a band (review-only), never auto-join — fixing UU-2 (same-source records never silently auto-merge).
- Consumers of `FellegiSunterMatcher` must map its log-odds `fieldBreakdown[].weight` to [0,1] before storing it — the raw weight is not a score.
- Two follow-ups deferred to bound the mutation-coverage shift: retire the now-unused `ContactDeduplicationStrategy` composite scorer, and collapse the separate tri-state `DeduplicationConfigLoader` (`src/config/deduplication.config.ts`).

## Alternatives considered

- **Replace each engine in place without an adapter** — rejected: the FS matcher's log-odds/three-band output doesn't match the pipeline's [0,1] `SimilarityScore`/binary contract, so every caller and the stored `field_scores` would need to change. The adapter isolates the shape translation to one place.
- **Store raw FS log-odds weights as `field_scores`** — rejected: violates the [0,1] `validateFieldScores` contract and breaks every downstream max-merge/clustering consumer.
- **Pure removal of the embedding signal (3b)** vs folding it in as an executed FS field (3a) — chose 3a to keep the working cosine signal under one executed config rather than deleting a real signal alongside the dead decoy.
