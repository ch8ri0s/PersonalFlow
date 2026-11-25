---
title: 'Lot Q: dead tag client surface, orphan manifests hook, plugin lint patterns from the shared list (DW-292, 205, 235)'
type: 'refactor'
created: '2026-11-25'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
baseline_commit: '21c4157e7e79b3fffa5f74f177b0dec73e8f81bd'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:**

- **Tag client (DW-292).** The renderer tag contract (`ipc/operations/tagOperations.ts` `TagOperations`) and `services/domain/TagService.ts` declare 14 `tag:*` channels. The main process serves only `tag:list` and `tag:search` (`electron/handlers/migrated/tagHandlers.ts`). The other twelve fail at runtime if called:
  - `getById`, `getAll`, `getPopular`;
  - `create`, `update`, `delete`;
  - `addToEntity`, `removeFromEntity`, `getForEntity`;
  - `getClusters`, `getRecommendations`, `merge`.

  Their only production caller is `useTagRecommendations`, which calls `getClusters` through an `as any` cast. That hook has no consumer, only a barrel re-export.

- **Manifests hook (DW-205).** `useIntegrationManifests` (in `hooks/privacy/useIntegrationManifest.ts`) has no production consumer.
- **Plugin lint block (DW-235).** The `src/plugins/**` block in `eslint.config.js` hand-copies the `no-restricted-imports` patterns instead of spreading `SRC_RESTRICTED_IMPORT_PATTERNS`, so plugins miss the `IEntityRepository` `Entity` ban.

**Approach:** Delete what has no consumer, and build the plugin block from the shared list:

- **Tag client:**
  - Remove the twelve unserved methods from `TagOperations` and `TagService`.
  - Remove `useTagRecommendations` with its barrel exports and types.
  - Remove the `TagService` types (`TagCluster`, `TagRecommendation`) that become unused.
  - Adjust `TagService.test.ts`.
  - Keep `list`, `search` and every `TagEntityOperations` method.
- **Manifests hook:**
  - Delete `useIntegrationManifests` and its return type.
  - Keep `privacyClient.getIntegrationManifests` and its main handler, which belong to the IPC surface rather than the dead hook. Record them as a new DW if nothing else calls them.
- **Plugin lint block:** spread `SRC_RESTRICTED_IMPORT_PATTERNS` and add only the plugin-boundary patterns (core services, core repositories, keychain). Lint stays green.
- **Ledger:** close DW-205, DW-235 and DW-292. New DW ids are DW-341 or higher.

</frozen-after-approval>

## Implementation Notes

- `ipc/operations/tagOperations.ts`: `TagOperations` keeps `search` and `list` only; `TagCluster`/`TagRecommendation` removed (and from the `ipc/operations` and `ipc` barrels). `TagEntityOperations` unchanged.
- `services/domain/TagService.ts`: only `search` remains (its one production caller is `VirtualizedContactTable`); its type re-export removed from `services/domain/index.ts`. `TagService.test.ts` keeps the three `search` cases.
- `hooks/domain/useTagRecommendations.ts` deleted with its barrel exports and its `eslint-suppressions.json` entry; it had no consumer and was the only caller of the unhandled `tag:getClusters`.
- `hooks/privacy/useIntegrationManifest.ts`: `useIntegrationManifests` and `UseIntegrationManifestsReturn` deleted; the client op + handler are recorded as DW-341.
- `eslint.config.js`: the plugin block spreads `SRC_RESTRICTED_IMPORT_PATTERNS` plus the three boundary patterns; messages renamed `IPluginContext` → `PluginContext` (broken window, ADR-011). Lint is clean, so no plugin file broke the newly applied bans.
- Verified: `npm run typecheck`, `npm run lint`, `check:repo-coverage`, `check:circular`; vitest on settings, ContactTable, privacy hooks, renderer services and tag handlers (58 files) pass.
- After review: `TagOperations.list` removed too (no renderer caller; its snake_case params broke the renderer naming rule); `tagClient` JSDoc and the `TagService` header corrected; `eslint.config.js` edited without reformatting unrelated blocks, and its `node:` block comment updated. Re-verified: typecheck, lint, 99 test files (settings, ContactTable, privacy hooks, renderer services, tag handlers, architecture).

## Review Triage Log

| #   | Finding                                                                         | Verdict | Evidence                                                      | Route                                           |
| --- | ------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------- | ----------------------------------------------- |
| 1   | Stale `eslint.config.js` comment says the plugin block copies the builtin regex | low     | Comment above the `node:` block contradicted the spread       | patch                                           |
| 2   | `tagClient` JSDoc still shows removed methods                                   | low     | `clients.ts` example used `getAll`/`create`/`addToEntity`     | patch                                           |
| 3   | `tag:list` has no renderer caller; `TagService` header says otherwise           | low     | Only `tagClient.search` is called                             | patch (removed from contract; handler → DW-342) |
| 4   | `TagEntityOperations`/`tagEntityClient` unused, no ledger entry                 | low     | Only re-exported from `ipc/index.ts`                          | defer (DW-342)                                  |
| 5   | No contract→handler parity guard                                                | low     | `ipc-contract-integrity` checks handler→preload only          | defer (DW-343)                                  |
| 6   | No test pins the plugin lint fix                                                | low     | No fixture under `src/plugins/**`                             | defer (DW-343)                                  |
| 7   | Plugins now also get the graph-hooks barrel ban, unrecorded                     | low     | Spread includes the Story 86.8 pattern                        | patch (comment + DW-235 resolution)             |
| 8   | Unrelated formatter churn in `eslint.config.js`                                 | low     | Prettier rewrapped two blocks                                 | patch (reverted, edit reapplied)                |
| 9   | Leftover blank lines in two barrels                                             | low     | Double/ trailing blank lines                                  | patch                                           |
| 10  | `TagOperations.list` snake_case params                                          | low     | Renderer naming rule                                          | patch (method removed)                          |
| 11  | DW-341 omits the snapshot and handler-test lines                                | low     | Snapshot `:213`, `privacyHandlers.test.ts`                    | patch (entry text)                              |
| 12  | Spec unfinished / half-staged worktree                                          | false   | Status finalized here; everything is committed together below | reject                                          |
