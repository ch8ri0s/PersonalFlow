# Story 52.4: One Dedup Engine, One Threshold Source, Embeddings Decided

Status: ready-for-dev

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

- [ ] **Task 1 — Inventory the three paths + thresholds (AC: 1, 2)**
  - [ ] 1.1 Map every dedup entry point and its current threshold/scorer: `ContactCreationWorkflow` (creation-time 0.7), `DeduplicationOrchestrator`/`DeduplicationService` (0.8 / globalDefault 0.8), `DuplicateScanService` (embedding cosine + `similarityThreshold`). Document in Dev Notes before editing.
  - [ ] 1.2 Run `gitnexus_impact` on the scorer/threshold symbols before editing (per CLAUDE.md GitNexus rule) and report blast radius.

- [ ] **Task 2 — Route all paths through the 52.3 matcher (AC: 1, 5)**
  - [ ] 2.1 Replace each path's scoring call with the 52.3 Fellegi-Sunter matcher. Preserve each path's _trigger_ semantics (creation-time = check the new contact vs candidates; background = full sweep; on-demand = user-invoked) but unify the _scoring_.
  - [ ] 2.2 Ensure same-source review-only + `keep_separate` filtering apply everywhere (they live in the matcher now).

- [ ] **Task 3 — Collapse to one threshold config (AC: 2, 6)**
  - [ ] 3.1 Delete the 0.8 defaults in `DeduplicationService` and the 0.7 creation-time constant; point all reads at `DeduplicationConfig.thresholds`.
  - [ ] 3.2 Update `createFastConfig`/`createThoroughConfig` to reflect the embeddings decision (AC6).
  - [ ] 3.3 Add a single-source-of-truth test (changing the one config moves all three paths).

- [ ] **Task 4 — Decide + implement embeddings (AC: 3)**
  - [ ] 4.1 Record the decision (wire via Epic 45 substrate, or remove). Check whether Epic 45's embedding substrate is available; if 45 is not yet delivering the substrate, prefer removal (3b) over leaving a decoy, and note the re-add path.
  - [ ] 4.2 Implement fully: either add a live `embedding_similarity` FS comparison field, or delete `EmbeddingConfig` + unreachable orchestrator references (and the on-demand embedding path if not consolidated).
  - [ ] 4.3 `grep -r EmbeddingConfig` after: assert no decoy remains.

- [ ] **Task 5 — Regression + tests (AC: 4, 5)**
  - [ ] 5.1 Review-flow regression: groups still build, `field_scores` still populated.
  - [ ] 5.2 Creation-time test: re-capturing an existing contact routes per unified rules (no duplicate-factory, no same-source auto-join).
  - [ ] 5.3 Threshold single-source test.
  - [ ] 5.4 Stryker dedup domain: no regression below 49.84% / `break=45`.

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

- Epic: `_bmad-output/planning-artifacts/epics.md` § "Story 52.4" (lines ~549–561) — FR-AR35, FR-AR37; "Uses Epic 45 (embedding substrate)".
- Architecture Review: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` → UU-10 (two engines / three thresholds), UU-2 (duplicate factory at creation-time), §4.4 "dead artifacts that lie", O-5.
- Project context: `_bmad-output/project-context.md` → "Dedup thresholds: `config/DeduplicationConfig.ts` is canonical … 0.8 service default and 0.7 creation-time are known legacy divergence (unified by Story 52.4)"; "as-any + try/catch creates zombie features"; "Empty switch-case stub vs populated config map"; Stryker baseline.
- MEMORY.md → "as-any + try/catch creates zombie features", "Setter+fallback inject helpers — BOTH branches dead", "Zod schema defaults must dispatch behavior" (a config value must actually change behavior), "Run typecheck on dev after every merge".
- Previous stories: `52-1`, `52-2`, `52-3` in `_bmad-output/implementation-artifacts/`.

## Open Questions for Architect

1. **Is Epic 45's embedding substrate available now?** Drives the 3a-vs-3b embeddings decision. If not, remove the decoy (3b) and document the re-add path.
2. **Did 52.3 retire the composite scorer, or is it still live?** Determines how much of Task 2 is deletion vs re-routing.
3. **Creation-time performance** — routing creation-time through the full FS matcher must still be fast (< the current creation latency). Confirm the index-backed blocking (52.3 AC1) keeps creation-time candidate generation cheap; if not, a scoped fast path (same config, fewer candidates) may be needed.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
