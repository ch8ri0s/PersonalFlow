# Story 45.6: Remove Dead Embedding-Coordinator Stubs

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a developer maintaining the codebase,
I want the dead embedding-related stubs removed once Stories 45.1–45.5 ship and are verified,
so that the source tree honestly reflects what runs in production (per Appendix A / Story A4.3 source-hygiene goals).

**Epic context:** The 2026-05-06 architectural audit found five layers of dead embedding scaffolding. Stories 45.1–45.5 replaced the working parts with a real event-driven substrate. Story 45.6 is the **cleanup close-out**: delete the silent-no-op traps (`injectEntityEmbeddingService` setter check, `EmbeddingCoordinator` stub, and its theater contract test) that previously hid feature failure, so future contributors don't cargo-cult a "stub for KG architecture" pattern.

**Audience:** Backend only. Pure deletion — no behavior change (the substrate already lives in 45.1–45.5).

**Sequencing gate:** This story ships only AFTER Stories 45.3 (event-driven wiring) and 45.5 (backfill) are merged AND verified working in production for at least one release cycle.

## Acceptance Criteria

1. **AC1 — `injectEntityEmbeddingService` setter check removed.** The dead `injectEntityEmbeddingService` setter check in `src/electron/serviceManager.ts` (historically ~lines 215–227) — which called a non-existent `setEntityEmbeddingService` method and silently no-op'd on every startup — is deleted. No production code path depends on it (the real wiring is `registerEntityEventListeners` in `src/electron/initialization/intelligence-services.ts`, Story 45.3).

2. **AC2 — `EmbeddingCoordinator` stub deleted.** `src/electron/services/EmbeddingCoordinator.ts` (the stub whose only consumer was deleted in Epic A3c) is deleted.

3. **AC3 — Theater contract test deleted.** `tests/unit/electron/services/EmbeddingCoordinator.test.ts` (the test that mocks the entire module rather than exercising real behavior) is deleted.

4. **AC4 — No dangling references.** After deletion, no other production or test code imports the deleted symbols. Verified via `grep -rn "injectEntityEmbeddingService\|setEntityEmbeddingService\|EmbeddingCoordinator" src tests` returning zero hits. `npm run typecheck` and `npm run lint` pass; the full test suite passes.

5. **AC5 — Pure deletion, no behavior change.** The diff is deletions only (no new logic, no signature changes). The real `EntityEmbeddingService` remains the sole embedding-orchestration class. Approximate LOC reduction ≈ 76 (`EmbeddingCoordinator`) + 12 (`injectEntityEmbeddingService`) + 207 (theater test) ≈ 295 LOC (informational, not a gate).

6. **AC6 — Clean state for future searches.** A future contributor searching for "EmbeddingCoordinator" (expecting the documented "stub for KG architecture" pattern) finds nothing. The real, already-named `EntityEmbeddingService` is the only embedding orchestrator.

## Tasks / Subtasks

- [ ] **Task 0 — Pre-flight audit (this story may already be a no-op)** (AC: 4, 6)
  - [ ] 0.1 Run `grep -rn "injectEntityEmbeddingService\|setEntityEmbeddingService\|EmbeddingCoordinator" src tests`. If it returns zero hits, the dead code is already gone — Stories 45.1–45.5 (or a prior cleanup) removed it. In that case this story reduces to a **verification close-out**: confirm the grep is clean, typecheck/lint/tests pass, and record the finding in Completion Notes. Do NOT manufacture code to delete.
  - [ ] 0.2 If hits remain, proceed with Tasks 1–3.

- [ ] **Task 1 — Delete the setter check** (AC: 1)
  - [ ] 1.1 Remove the `injectEntityEmbeddingService` block from `src/electron/serviceManager.ts` (and any private `setEntityEmbeddingService` it referenced). Ensure the enclosing init function still returns/behaves identically.

- [ ] **Task 2 — Delete the stub + test** (AC: 2, 3)
  - [ ] 2.1 `git rm src/electron/services/EmbeddingCoordinator.ts`.
  - [ ] 2.2 `git rm tests/unit/electron/services/EmbeddingCoordinator.test.ts`.

- [ ] **Task 3 — Verify** (AC: 4, 5)
  - [ ] 3.1 Re-run the grep from 0.1 → zero hits.
  - [ ] 3.2 `npm run typecheck && npm run lint` clean; run the affected test suites (electron services + embedding) and the full suite.

## Dev Notes

### Current implementation state (READ FIRST — the dead code appears ALREADY removed)

A pre-flight grep in this branch found ZERO occurrences of `injectEntityEmbeddingService`, `setEntityEmbeddingService`, or `EmbeddingCoordinator` in `src/` or `tests/`, and neither `src/electron/services/EmbeddingCoordinator.ts` nor `tests/unit/electron/services/EmbeddingCoordinator.test.ts` exists on disk. This strongly indicates the cleanup is already complete (folded into the 45.1–45.5 work). Therefore:

- **Treat Task 0 as the primary deliverable.** Re-run the audit grep to confirm the clean state, verify `typecheck`/`lint`/tests are green, and close the story with a Completion Note recording "dead stubs already absent — verified clean" plus the grep output.
- **Do NOT reintroduce the stubs just to delete them.** If the grep is clean, there is nothing to remove; the ACs are satisfied by verification.
- If a later merge from another branch reintroduces any of these symbols, Tasks 1–3 apply as written.

The real embedding orchestrator that stays: `src/services/kg/EntityEmbeddingService.ts` (queue + workers + rate limiter + `registerEntityEventListeners`). The real composition-root wiring that stays: `src/electron/initialization/intelligence-services.ts` (`registerEntityEventListeners` + `EmbeddingBackfillService`).

### Patterns and constraints

- **Pure deletion only.** No refactors, no "while I'm here" cleanups (CLAUDE.md: surgical changes). Every deleted line must trace to one of the three dead symbols.
- **`eslint-disable max-lines` orphan tell** (MEMORY): if any deleted file carried a `max-lines` disable, ensure no orphaned disable comment survives elsewhere.
- **Registration ≠ reachability** (MEMORY: `ipc-handler-reachability-audit`): the grep is the reachability proof — a symbol can be "registered"/exported yet unreachable. Zero grep hits is the acceptance evidence for AC4.
- **Run typecheck on dev after merge** (MEMORY: `post-merge-dev-typecheck`): a deletion can surface a previously-masked type error in an unrelated file; run the full typecheck, not an incremental cache (MEMORY: `tsc-incremental-cache-hides-errors`).

### Testing strategy

- No new tests. The verification IS the test: grep clean + typecheck + lint + full suite green.
- If deletions are actually performed, run the electron-services and embedding suites specifically, plus the full suite, to catch any import that the grep-by-name missed (e.g. a re-export barrel).

### What this story does NOT do

- Does NOT touch `EntityEmbeddingService`, `EntityEventEmitter`, `EmbeddingBackfillService`, the provider, or the dedup strategy — those are the live substrate from 45.1–45.5.
- Does NOT change any behavior, signature, or IPC surface.
- Does NOT delete `embedding_status`/`embeddings_errors` schema or any migration.

### Project Structure Notes

Files to DELETE (only if present — pre-flight grep suggests they are already gone):

- `src/electron/services/EmbeddingCoordinator.ts`
- `tests/unit/electron/services/EmbeddingCoordinator.test.ts`

File to EDIT (only if the dead block is present):

- `src/electron/serviceManager.ts` (remove `injectEntityEmbeddingService` / `setEntityEmbeddingService`).

Files that MUST remain untouched (the live substrate):

- `src/services/kg/EntityEmbeddingService.ts`
- `src/services/kg/embedding/EmbeddingBackfillService.ts`
- `src/electron/initialization/intelligence-services.ts`

### References

- Epic file: `_bmad-output/planning-artifacts/epics/epic-45-semantic-embedding-substrate.md` § "Story 45.6: Remove Dead Embedding-Coordinator Stubs" and § "Design Principle 6 (Cleanup as part of completion)".
- Source-hygiene rationale: `_bmad-output/planning-artifacts/epics/appendix-a-architecture-remediation.md` (Story A4.3).
- Design spec: `docs/superpowers/specs/2026-05-07-semantic-dedup-substrate-mvp-design.md` (dead-code inventory).
- MEMORY.md → `ipc-handler-reachability-audit`, `post-merge-dev-typecheck`, `tsc-incremental-cache-hides-errors`, `eslint-disable-maxlines-orphan-tell`.

## Previous Story Intelligence (Stories 45.1–45.5)

- **The replacement is already live**, which is exactly why the stubs are safe to delete: 45.1 (`EntityEventEmitter`), 45.2 (`IEmbeddingProvider`/adapter + metadata migration), 45.3 (`registerEntityEventListeners` at the composition root — the REAL wiring that superseded `injectEntityEmbeddingService`), 45.4 (`embedding_similar` consumer), 45.5 (`EmbeddingBackfillService`).
- **The dead `injectEntityEmbeddingService` was a silent no-op** (called a non-existent setter) — its removal changes nothing at runtime because the live path never went through it. The audit's whole point: such silent no-ops hide feature failure; deleting them makes the tree honest.
- **Verification-first close-out** matches the epic's sequencing gate ("verified working for at least one release cycle") — this story is the cleanup that proves the substrate stands on its own.

## Open Questions for Architect (resolve before merging the story PR)

1. **Already-clean confirmation.** Pre-flight grep shows the three dead symbols are absent in this branch. Confirm they were removed intentionally as part of 45.1–45.5 (so this story is a verified no-op close-out) rather than on a divergent branch — if the latter, ensure the deletion actually lands on the integration branch.
2. **Release-cycle gate.** The epic requires 45.3/45.5 verified in production for one release cycle before 45.6. Confirm that gate is met (or explicitly waived) before closing.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
