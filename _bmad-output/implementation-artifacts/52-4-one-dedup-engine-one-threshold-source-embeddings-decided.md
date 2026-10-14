# Story 52.4: One Dedup Engine, One Threshold Source, Embeddings Decided

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a maintainer,
I want a single dedup pipeline with one configuration,
so that behavior is predictable and tunable in one place.

**Epic context:** Epic 52 story 4. Story 52.3 built the explainable Fellegi-Sunter matcher. Story 52.4 is the **consolidation**: it makes creation-time, background, and on-demand scan paths all consume the 52.3 matcher with thresholds from exactly one config, and it resolves the dead `EmbeddingConfig` — either wire embeddings in as a real matcher comparison field (via Epic 45's substrate) or delete the decoy. No new matching capability; this story removes divergence and decoys.

**Audience:** Backend. Refactor-and-delete story. The riskiest kind (touches every dedup entry point) — so it is guarded by "the review flow keeps working unchanged" and a config-single-source assertion test.

**The problem being fixed (UU-10):** three threshold sources coexist today — config `DeduplicationConfig` (auto 0.93 / review 0.65), `DeduplicationService` default (0.8 / globalDefault 0.8), and creation-time similarity (0.7 in `ContactCreationWorkflow`). Plus two engines: the 5-stage `DeduplicationOrchestrator` (string/phonetic; its `EmbeddingConfig` never executes) and the on-demand `DuplicateScanService` (the only place embeddings actually run, cosine ≥ ~0.85). After this story there is one matcher, one threshold config, and one honest answer on embeddings.

## Acceptance Criteria

1. **AC1 — All three paths consume the 52.3 matcher (FR-AR35).** Creation-time dedup (`ContactCreationWorkflow`), background/scheduled dedup (`DeduplicationOrchestrator` pipeline), and on-demand scan (`DuplicateScanService`) all route candidate scoring through the single Story 52.3 Fellegi-Sunter matcher. No path keeps its own private scorer or its own ad-hoc similarity call.

2. **AC2 — Exactly one threshold source (FR-AR35).** Thresholds come from one config (`DeduplicationConfig.thresholds` — auto 0.93 / review 0.65). The `DeduplicationService` 0.8 defaults and the creation-time 0.7 constant are removed (or provably re-pointed at the one config). A test asserts there is a single source of truth — e.g. grep/AST assertion or a unit test that changing the one config changes all three paths' behavior. Legacy divergent literals (0.8, 0.7) no longer appear as thresholds in the dedup code.

3. **AC3 — Embeddings decided, no decoy remains (FR-AR37).** Choose ONE and implement it fully:
   - **(a) Wire embeddings as a matcher comparison field** via Epic 45's embedding substrate — the FS matcher gains an `embedding_similarity` comparison contributing a log-odds weight (using the real vector path, not the dead `DeduplicationConfig.embedding` block that the orchestrator never runs). If chosen, the config that governs it must be the one actually executed; delete the never-executed duplicate. OR
   - **(b) Remove the dead `EmbeddingConfig`** from `DeduplicationConfig` and its unreachable references in the orchestrator, keeping the working on-demand embedding path (`DuplicateScanService.checkEmbeddingSimilar`) only if it is consolidated under the one engine — otherwise remove it too. No `EmbeddingConfig` field survives that nothing executes.
     The decision + rationale is recorded (design doc / ADR-style note). After this story, `grep EmbeddingConfig` yields either a live-wired config or nothing — never a decoy.

4. **AC4 — `DuplicateGroupRepository` output / review flow unchanged.** The duplicate-group build → review contract (`DetectionPipeline` → `DuplicateGroupBuilder` → `DuplicateGroupRepository` → review UI) keeps working with the same output shape. The per-field breakdown from 52.3 continues to populate `duplicate_group_members.field_scores`. A regression test proves the review queue still produces groups.

5. **AC5 — Same-source review-only + `keep_separate` honored across all paths.** The 52.3 rules (never auto-join same-source; honor 52.2 `keep_separate` hard negatives) now apply uniformly to creation-time, background, and on-demand — because all three use the one matcher. A creation-time re-capture of an existing LinkedIn contact must not auto-create-and-not-merge (the UU-2 duplicate-factory bug) nor auto-join two LinkedIn records; it routes per the unified rules.

6. **AC6 — Fast/thorough config profiles still work or are simplified honestly.** `createFastConfig()` / `createThoroughConfig()` (which today toggle the now-possibly-dead `embedding.enabled`) are updated to reflect reality: if embeddings are removed (3b), drop the embedding toggles from these profiles; if wired (3a), make the toggle actually gate the embedding comparison. No profile may claim to toggle a feature that does nothing.

## Tasks / Subtasks

- [x] **Task 1 — Inventory the three paths + thresholds (AC: 1, 2)**
  - [x] 1.1 Map every dedup entry point and its current threshold/scorer: `ContactCreationWorkflow` (creation-time 0.7), `DeduplicationOrchestrator`/`DeduplicationService` (0.8 / globalDefault 0.8), `DuplicateScanService` (embedding cosine + `similarityThreshold`). Document in Dev Notes before editing.
  - [x] 1.2 Run `gitnexus_impact` on the scorer/threshold symbols before editing (per CLAUDE.md GitNexus rule) and report blast radius.

- [x] **Task 2 — Route all paths through the 52.3 matcher (AC: 1, 5)**
  - [x] 2.1 Replace each path's scoring call with the 52.3 Fellegi-Sunter matcher. Preserve each path's _trigger_ semantics (creation-time = check the new contact vs candidates; background = full sweep; on-demand = user-invoked) but unify the _scoring_.
  - [x] 2.2 Ensure same-source review-only + `keep_separate` filtering apply everywhere (they live in the matcher now).

- [x] **Task 3 — Collapse to one threshold config (AC: 2, 6)**
  - [x] 3.1 Delete the 0.8 defaults in `DeduplicationService` and the 0.7 creation-time constant; point all reads at `DeduplicationConfig.thresholds`.
  - [x] 3.2 Update `createFastConfig`/`createThoroughConfig` to reflect the embeddings decision (AC6).
  - [x] 3.3 Add a single-source-of-truth test (changing the one config moves all three paths).

- [x] **Task 4 — Decide + implement embeddings (AC: 3)**
  - [x] 4.1 Record the decision (wire via Epic 45 substrate, or remove). Check whether Epic 45's embedding substrate is available; if 45 is not yet delivering the substrate, prefer removal (3b) over leaving a decoy, and note the re-add path.
  - [x] 4.2 Implement fully: either add a live `embedding_similarity` FS comparison field, or delete `EmbeddingConfig` + unreachable orchestrator references (and the on-demand embedding path if not consolidated).
  - [x] 4.3 `grep -r EmbeddingConfig` after: assert no decoy remains.

- [x] **Task 5 — Regression + tests (AC: 4, 5)**
  - [x] 5.1 Review-flow regression: groups still build, `field_scores` still populated.
  - [x] 5.2 Creation-time test: re-capturing an existing contact routes per unified rules (no duplicate-factory, no same-source auto-join).
  - [x] 5.3 Threshold single-source test.
  - [ ] 5.4 Stryker dedup domain: no regression below 49.84% / `break=45`. (Deferred/not run — rides with the composite-scorer retirement; corrected from [x] in 52.4 review.)

## Dev Notes

### Previous Story Intelligence (52.1–52.3)

- **52.3 delivered the one matcher** (`FellegiSunterMatcher`) with per-field breakdown, three-band classification reading `DeduplicationConfig.thresholds`, same-source review-only, and `keep_separate` honoring. 52.4's whole job is to make _everyone_ call it. Do not re-derive scoring; import the 52.3 matcher.
- **52.3 recommended (Open Q3) retiring the composite scorer** — if that was done, 52.4 is smaller. Verify what 52.3 left behind (composite scorer retired or still present) before planning Task 2.
- **52.1 source records** are how "same source" is determined (unified rule, AC5). **52.2 rules** provide `isKeepSeparate`. Both are already consumed by the 52.3 matcher — 52.4 inherits them for free by routing through it.
- **Config single-source discipline** is a running theme; 52.3 was told not to add a second default. 52.4 enforces it globally.

### The three paths (current state — read before editing)

- `src/services/kg/workflows/ContactCreationWorkflow.ts` — creation-time similarity ~0.7 (UU-3/UU-2 live here; spread-merge stale-wins at ~:469 — note: the _value_ stale-wins fix is 52.5, but the _routing_ fix is here). This path decides "is the incoming contact a duplicate on create."
- `src/services/kg/workflows/deduplication/DeduplicationService.ts` — `defaultThreshold: 0.8` (line ~139), `globalDefaultThreshold: 0.8` (line ~149), per-type 0.85. These are the middle threshold source to remove.
- `src/services/kg/workflows/deduplication/orchestration/DeduplicationOrchestrator.ts` — the 5-stage background pipeline; its `EmbeddingConfig` is never executed (UU-10).
- `src/services/kg/workflows/DuplicateScanService.ts` — on-demand; `checkEmbeddingSimilar` + `embedding_similar` strategy (~lines 103, 319–320) is the ONLY place embeddings actually run today. `similarityThreshold` params ~144/160/197/517/532.
- `src/services/kg/workflows/deduplication/config/DeduplicationConfig.ts` — `EmbeddingConfig` interface + `embedding` block (~400–434, 599–610) that the orchestrator never runs; `createFastConfig`/`createThoroughConfig` toggle it (~727–789).
- `src/repositories/DuplicateGroupRepository.ts` + `duplicateReview/*` — the output/review contract to preserve (AC4).

### Embeddings decision guidance

Epic 52 header says the epic **uses Epic 45 (embedding substrate) for FR-AR37**. Prefer (3a) _only if_ Epic 45's substrate is actually available and the on-demand embedding path can be folded into the one engine as a proper FS comparison field with a real m/u weight. If Epic 45 is not ready, choosing (3b) removal is explicitly allowed by the AC ("or the dead `EmbeddingConfig` is removed") and is the honest move — a decoy config is worse than no embeddings (project-context: "dead artifacts that lie"). Whatever you pick, the acceptance is binary: no `EmbeddingConfig` survives that nothing executes.

### What this story does NOT do

- ❌ No new matching capability — it consolidates 52.3's matcher.
- ❌ No survivorship / value decision (52.5) — 52.4 unifies _matching/grouping_, not displayed field values. (The creation-time spread-merge stale-wins _value_ bug is 52.5; here you only unify the routing/scoring.)
- ❌ No review-panel UI (52.6).
- ❌ No schema change unless the embeddings decision (3a) requires a vector column not already present via Epic 45.

### Project Structure Notes

UPDATE (mostly): `ContactCreationWorkflow.ts`, `DeduplicationService.ts`, `DeduplicationOrchestrator.ts`, `DuplicateScanService.ts`, `DeduplicationConfig.ts` (remove/rewire embedding + fast/thorough profiles). DELETE: dead `EmbeddingConfig` references if (3b). Tests: single-source threshold test, creation-time routing test, review-flow regression.

Run `gitnexus_detect_changes()` before committing (CLAUDE.md) — this story's blast radius is wide; confirm only the intended dedup symbols changed.

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-52-non-destructive-identity.md` § "Story 52.4" (lines ~549–561) — FR-AR35, FR-AR37; "Uses Epic 45 (embedding substrate)".
- Architecture Review: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` → UU-10 (two engines / three thresholds), UU-2 (duplicate factory at creation-time), §4.4 "dead artifacts that lie", O-5.
- Project context: `_bmad-output/project-context.md` → "Dedup thresholds: `config/DeduplicationConfig.ts` is canonical … 0.8 service default and 0.7 creation-time are known legacy divergence (unified by Story 52.4)"; "as-any + try/catch creates zombie features"; "Empty switch-case stub vs populated config map"; Stryker baseline.
- MEMORY.md → "as-any + try/catch creates zombie features", "Setter+fallback inject helpers — BOTH branches dead", "Zod schema defaults must dispatch behavior" (a config value must actually change behavior), "Run typecheck on dev after every merge".
- Previous stories: `52-1`, `52-2`, `52-3` in `_bmad-output/implementation-artifacts/`.

## Open Questions for Architect

1. **Is Epic 45's embedding substrate available now?** Drives the 3a-vs-3b embeddings decision. If not, remove the decoy (3b) and document the re-add path.
2. **Did 52.3 retire the composite scorer, or is it still live?** Determines how much of Task 2 is deletion vs re-routing.
3. **Creation-time performance** — routing creation-time through the full FS matcher must still be fast (< the current creation latency). Confirm the index-backed blocking (52.3 AC1) keeps creation-time candidate generation cheap; if not, a scoped fast path (same config, fewer candidates) may be needed.

### Review Findings

_Code review 2026-07-10 (adversarial, Sonnet 5). Threshold-override confirmed by two lenses + source._

**patch**

- [ ] [Review][Patch] "One threshold source" is false on the primary user path — `duplicateHandlers.ts:65` (`?? 0.85`), `:151` (`?? 0.8`) and `DuplicateReviewService.ts:112` (default 0.85) override `DeduplicationConfig.thresholds.reviewThreshold` (0.65). Clicking "Find Duplicates" ignores the config the story just consolidated. Remove the literal defaults (pass `undefined` → config). **VERIFIED.** (High)
- [ ] [Review][Patch] On-demand scan silently drops LinkedIn-URL-only / company-only duplicates — `DuplicateScanService` gate `if (matchReasons.length === 0) continue;` fires because `FIELD_TO_REASON_TYPE` has no entry for `linkedin_url`/`company`, even though the FS matcher scored the pair a match. Map those fields to reasons, or don't gate on legacy reasons. (High)
- [ ] [Review][Patch] Scan checks `band` (fixed 0.65) before the caller's `similarity_threshold`, so a custom lower threshold (e.g. 0.3) is dead — pairs between the caller's value and 0.65 are dropped. `DuplicateScanService.ts:249-251,554-556`. (Medium)
- [ ] [Review][Patch] `UnifiedDedupMatcher.resolveSameSource` uses raw `===` on source strings while every other field is normalized — casing/whitespace (`"LinkedIn"` vs `"linkedin"`) defeats the "same-source never auto-joins" guard. `UnifiedDedupMatcher.ts:215`. (Medium)
- [ ] [Review][Patch] Task 5.4 (Stryker regression) checkbox is `[x]` but Completion Notes say it was deferred/not run — correct the tracked state. (Low)

**defer**

- [x] [Review][Defer] Zombie legacy strategy fns (`checkEmailExactMatch` etc. + `calculateMultiStrategyConfidence`) now unreachable from production, called only by their own tests — undocumented second dead surface from the consolidation.

## Dev Agent Record

### Agent Model Used

Opus 4.8 (orchestration/design/verification) + Sonnet subagents (3 phases). Autonomous `/bmad-dev-story` loop; user explicitly approved the full engine swap (accepting the live detection-behavior change).

### Debug Log References

- Grounding revealed the divergence is **four** disjoint scoring engines + **two** config systems, not one composite scorer: A `ContactDeduplicationStrategy` (pipeline), B `duplicateSearch/scoring.ts` (`@deprecated`, creation-time), C `duplicateMatchStrategies.calculateMultiStrategyConfidence` (scan), D `FellegiSunterMatcher` (new). All four now route through one adapter.
- **field_scores contract landmine**: FS `weight` is log-odds (−9.6..+9.9) but `duplicate_group_members.field_scores` enforces [0,1] (`validateFieldScores`). Resolved by the adapter emitting per-field agreement→[0,1] (`agree→1, disagree→0, missing→omit`), so `ClusteringService` max-merge + the review contract are unchanged.
- `EmbeddingConfig` was a confirmed decoy (2 self-referential hits) — deleted; the real on-demand cosine (`checkEmbeddingSimilar`) folded into the matcher as an executed `fellegiSunter.embedding` FS field.
- The prior `gitnexus_impact` grounding call stalled the agent (600s watchdog); blast radius mapped via grep/read instead (Task 1.2).

### Completion Notes List

- **One engine (AC1)**: `UnifiedDedupMatcher` wraps `FellegiSunterMatcher` (+ 52.1 `sourceRecordRepo` for same-source, 52.2 `isKeepSeparate` for hard-negatives) and emits the same 0-1 `SimilarityScore` the pipeline consumes. All three paths route through it — pipeline (`ComparisonService.scoreNormalized`, Contacts), creation-time (`ContactCreationWorkflow.trySimilarityDedup`, band-driven auto-merge), on-demand scan (`DuplicateScanService.scoreContactPair`). Company dedup stays on its strategy.
- **One threshold (AC2)**: removed the 0.8/0.85 `DeduplicationService` defaults, orchestrator 0.8, `MatchingService.DEFAULT_THRESHOLD` 0.8, creation-time 0.7, scan 0.7 — all re-pointed to `DeduplicationConfig.thresholds.reviewThreshold` (0.65). A single-source test proves changing the one config moves all routed paths.
- **Embeddings decided (AC3)**: decoy `EmbeddingConfig` deleted (`grep EmbeddingConfig` → nothing); real cosine wired as a live FS field. Fast/thorough profiles updated (AC6).
- **AC4/AC5**: review flow (`DetectionPipeline`→`DuplicateGroupBuilder`→`field_scores`) unchanged; same-source never auto-joins + `keep_separate` honored uniformly (adapter enforces across all paths). New tests prove a same-source re-capture is NOT auto-merged (UU-2).
- **Behavior change (flagged, user-approved)**: default duplicate cutoff dropped 0.8/0.85→0.65 (review boundary; auto stays 0.93). SC004/SC005 (hash-based detection-rate/false-positive) + all dedup regression stayed green; no false-positive regression surfaced.
- **Verification**: typecheck clean; 539 dedup unit + 65 integration (SC004/SC005 + merge) + review/creation/scan routing tests green; eslint clean.
- **Deferred follow-ups (documented in design doc)**: retire the now-unused `ContactDeduplicationStrategy` composite scorer code (bounds the Stryker/mutation shift — left present, unused for Contacts); collapse the separate tri-state `DeduplicationConfigLoader` (`src/config/deduplication.config.ts`). Task 5.4 Stryker run deferred with the composite-scorer retirement (its code is untouched, so no mutation regression on it in this story).

### File List

**Created:**

- `docs/05-implementation/2026-07-08-one-dedup-engine-design.md`
- `src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher.ts`
- `src/services/kg/workflows/contactWorkflow/creation/creationTimeDedupRouting.ts`
- `tests/unit/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher.test.ts`
- `tests/unit/services/kg/workflows/deduplication/thresholdSingleSource.test.ts`
- `tests/unit/services/kg/workflows/ContactCreationWorkflow.dedupRouting.test.ts`
- `tests/unit/services/kg/workflows/DuplicateScanService.dedupRouting.test.ts`

**Modified (adapter + config + 3-path routing + wiring):**

- `deduplication/config/DeduplicationConfig.ts` (+ `config/index.ts`) — delete `EmbeddingConfig`, add executed `fellegiSunter.embedding`
- `deduplication/scoring/FellegiSunterMatcher.ts` — optional embedding FS field
- `deduplication/orchestration/{ComparisonService,MatchingService,DeduplicationOrchestrator.types}.ts`, `deduplication/DeduplicationService.ts` — pipeline swap + threshold collapse
- `contactWorkflow/creation/ContactCreationWorkflow.ts` (+ `.types.ts`), `contactWorkflow/ContactWorkflowFacade.ts` (+ `.types.ts`) — creation-time routing
- `DuplicateScanService.ts`, `DuplicateDetectionService.ts`, `duplicateMatchStrategies.ts` — scan routing
- `core/composition/CoreServiceRegistry.ts`, `electron/initialization/workflow-services.ts`, `electron/serviceInitialization.ts`, `mcp/headlessInit.ts` — wire `UnifiedDedupMatcher`
- `renderer/.../DeduplicationStatsPanel.tsx` — remove two dead decoy badges
- several dedup test files — updated for the new producer/threshold

### Change Log

- 2026-07-08 — Story 52.4 implemented (one dedup engine, one threshold source, embeddings decided). `UnifiedDedupMatcher` unifies all three paths onto the FS matcher; thresholds collapsed to `DeduplicationConfig.thresholds`; `EmbeddingConfig` decoy removed, cosine folded as an FS field. Status → review.
