---
title: '40-4 Observation storage growth guard — reconcile shipped feature and close two gaps'
type: 'chore'
created: '2026-11-15'
status: 'done'
baseline_revision: '384fba813c7182731c4b8ced95fe9ecbfb5d9500'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** Story 40.4 (`kg:system:storageStats`, NFR3 observation-size guard) already shipped on dev in PR #487 (commit 1d698fe56), but the story file and tracker still read `ready-for-dev`. Two small gaps remain against the story: the renderer has no type for `window.kg.storageStats()`, and the handler has no rate limit (story asks for 30 requests/min).

**Approach:** Do not re-implement. Add a renderer type for the real exposure (`window.kg.storageStats()`, top level of `KGApi`), add `rateLimit: { maxRequests: 30, windowMs: 60000 }` to the existing registration, then record AC evidence in the story file and mark it done, correcting AC2's stale `window.kg.system.storageStats()` wording.

## Boundaries & Constraints

**Always:** The renderer type mirrors the runtime payload exactly — the preload passes `ipcRenderer.invoke` through with no case conversion, so fields stay snake_case (`total_db_bytes`, ...). Keep the change to a few lines per file.

**Never:** Touch `readStorageStats`/`computeStorageStats` logic, any other handler in `systemHandlers.ts`, `src/shared/ipcChannelAllowlist.ts`, the IPC contract snapshot, EntityAuditWriter, kg:change/GraphChangePort code, or `sprint-status.yaml` (orchestrator reconciles it). No UI (AC4). Do not put `storageStats` under `KGApi.system` (that member is the `kg:system:operation` function). Do not add a config-echo test for `rateLimit` (`tests/unit/handlers/helpers/handlerTestKit.ts` header forbids that pattern).

</intent-contract>

## Code Map

- `src/electron/handlers/migrated/storageStats.ts` -- shipped: `computeStorageStats` (pure, strict `> 0.1`), `readStorageStats` (PRAGMA page_count*page_size; `dbstat SUM(pgsize)`; `COUNT(*)`), `StorageStats` interface. Read-only for this spec.
- `src/electron/handlers/migrated/systemHandlers.ts:398-413` -- `kg:system:storageStats` registration, `schema: undefined`, no `rateLimit`. Pattern for rateLimit: `analyticsHandlers.ts:25`.
- `src/main/preload/system.ts:14`, `src/main/preload.ts:117` -- exposed as `window.kg.storageStats` (raw invoke, no transform). Read-only.
- `src/renderer/src/types/window.d.ts:212-215` -- `KGApi`; `isServicesReady` is the sibling top-level system member. Types imported from `./kg-api-core`.
- `src/renderer/src/types/kg-api-core.d.ts:21` -- `ServiceReadinessStatus`; add the storage-stats result type next to it.
- `tests/unit/handlers/storageStats.test.ts`, `tests/unit/handlers/systemHandlers.test.ts:243-316` -- existing AC5 coverage (normal, breach, exact threshold, empty, DB unavailable, throw).

## Tasks & Acceptance

**Execution:**

- `src/renderer/src/types/kg-api-core.d.ts` -- add exported `StorageStatsResult` (snake_case fields, optional `warning: 'NFR3_BREACH'`, `message`) -- renderer has no type for the payload.
- `src/renderer/src/types/window.d.ts` -- import it and add `storageStats: () => Promise<ServiceResult<StorageStatsResult>>` at the top level of `KGApi` -- matches real exposure.
- `src/electron/handlers/migrated/systemHandlers.ts` -- add `rateLimit: { maxRequests: 30, windowMs: 60000 }` to the storageStats registration -- story Dev Notes rate-limit requirement.
- `_bmad-output/implementation-artifacts/40-4-observation-storage-growth-guard.md` -- Status done, AC2 wording fixed, Dev Agent Record with per-AC evidence citing PR #487.

**Acceptance Criteria:**

- Given the renderer typings, when code calls `window.kg.storageStats()`, then it typechecks and resolves to `ServiceResult<StorageStatsResult>`.
- Given the storageStats registration, when the factory registers it, then it carries a 30/min rate limit and the IPC contract snapshot is unchanged.
- Given the story file, when read, then Status is done, AC2 names `window.kg.storageStats()`, and each AC has recorded evidence.

## Spec Change Log

## Review Triage Log

### 2026-11-15 — Review pass

- note: no Agent tool in this run; the four review lenses (blind, edge-case, verification-gap, intent-alignment) were applied inline by the session over `/private/tmp/claude-501/40-4-review.diff` (15 kB).
- verdicts: 5 findings — high 0, medium 0, low 3, false 2, maybe-false 0
- findings:
  - `[low]` `[reject]` (blind) `StorageStatsResult` duplicates `StorageStats` from `storageStats.ts`, so the two can drift — real but cosmetic: renderer ambient `.d.ts` files cannot import main-process modules under the renderer tsconfig boundary, the doc comment names the source, and the shape is 6 fields; a shared type would add a new cross-layer module.
  - `[low]` `[reject]` (verification-gap) the new `rateLimit` is not asserted by a test — the line executes on every `registerSystemHandlers` call (covered), enforcement is tested in `tests/unit/handlers/IPCHandlerFactory.test.ts`, and `tests/unit/handlers/helpers/handlerTestKit.ts` explicitly forbids config-echo tests.
  - `[low]` `[reject]` (verification-gap) the renderer type has no committed type test — verified ad hoc with a throwaway probe compiled under `tsconfig.renderer.json` (`window.kg.storageStats()` typed; `window.kg.system.storageStats` rejected via `@ts-expect-error`), then deleted; adding a permanent type-test harness is more than a direct correction.
  - `[false]` `[reject]` (edge-case) snake_case fields in the renderer type violate the camelCase rule — `src/main/preload/system.ts:14` returns `ipcRenderer.invoke` untransformed, so camelCase would describe a payload that never arrives.
  - `[false]` `[reject]` (intent-alignment) the diff should also add a typed client under `src/renderer/src/ipc/clients` — the intent asks only for the `window.d.ts` typing and AC4 forbids UI; no consumer exists.

## Verification

**Commands:**

- `npx vitest run tests/unit/handlers/storageStats.test.ts tests/unit/handlers/systemHandlers.test.ts tests/unit/architecture/ipc-contract-integrity.test.ts` -- expected: all pass, no snapshot written
- `npm run typecheck` -- expected: exit 0
- `npm run lint` -- expected: exit 0
- `npm run check:circular` -- expected: no cycles

## Auto Run Result

Status: done

- **Summary:** Story 40.4 confirmed shipped in PR #487 (commit `1d698fe56`). Closed two gaps: renderer typing for `window.kg.storageStats()` and a 30/min rate limit on `kg:system:storageStats`. Story file reconciled (Status done, AC2 wording, per-AC evidence).
- **Files:** `src/electron/handlers/migrated/systemHandlers.ts` (rateLimit), `src/renderer/src/types/kg-api-core.d.ts` (`StorageStatsResult`), `src/renderer/src/types/window.d.ts` (`KGApi.storageStats`), `_bmad-output/implementation-artifacts/40-4-observation-storage-growth-guard.md` (reconciliation).
- **Review:** 0 patches, 0 deferred, 5 rejected (3 low, 2 false), reasons in the triage log.
- **Follow-up review recommended:** false.
- **Verification:** targeted vitest (3 files, 54 tests) pass, snapshot unchanged; `npm run typecheck` exit 0; `npm run lint` exit 0; `npm run check:circular` no cycles.
- **Residual risk:** renderer type can drift from `StorageStats` if the payload changes.
