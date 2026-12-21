---
title: 'Lot T: delete renderer-orphaned IPC surface; pin the plugin lint block (DW-341, 342, 343)'
type: 'refactor'
created: '2026-11-26'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
baseline_commit: '0b9e499111b4da17cacba2b087456c3746473001'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Lot Q left three follow-ups.

- **DW-341:** `kg:privacy:getIntegrationManifests` (all manifests) has no renderer caller. Its client operation, Zod schema, main handler, IPC-contract snapshot entry and handler tests remain.
- **DW-342:** the `tag:list` handler has no renderer caller, and neither do `tagEntityClient` / `TagEntityOperations`.
- **DW-343:** asks for two guards.
  - _Contract → handler parity:_ this already exists. `tests/unit/electron/ipc-contract-mirrors.test.ts`, with the `ipc-mirror-baseline.json` ratchet, fails when a renderer contract declares an unserved channel, and it is what caught Lot Q. Only the baseline's stale `tag:*` attribution text needs updating.
  - _Plugin lint block:_ nothing pins that the `src/plugins/**` block keeps every shared pattern.

**Approach:**

- **DW-341:** delete the all-manifests channel end to end: client operation in `miscOperations.ts`, schema in `featureSchemas.ts`, handler in `privacyHandlers.ts`, its snapshot entry, its handler-test assertions, and any preload or allowlist entry. The single-manifest channel stays.
- **DW-342:**
  - Delete the `tag:list` handler with its schema, tests and snapshot entry. `tag:search` stays.
  - Delete `tagEntityClient`, `TagEntityOperations` and their re-exports.
- **DW-343:**
  - Update the baseline's `tag:*` attribution, since the 12 unserved tag channels are gone.
  - Add an architecture test that loads `eslint.config.js` and asserts the `src/plugins/**` block's `no-restricted-imports` patterns include every pattern of the `src/**` block (which is `SRC_RESTRICTED_IMPORT_PATTERNS`).
- **Ledger:** close DW-341, DW-342 and DW-343. New DW ids are DW-350 or higher.

</frozen-after-approval>

## Implementation Notes

- DW-341: removed the `miscOperations` op, `privacyGetIntegrationManifestsSchema` + `schemas.ts` re-export, the handler, its snapshot entry and handler-test assertions. `getAllIntegrationManifests` had no other production caller, so it went too; its registry test now reads `INTEGRATION_MANIFESTS`.
- DW-342: removed the `tag:list` handler, schema, tests and snapshot entry, plus the then-dead `getTagsWithUsageCount` in `EntityTagRepository` and `EntityRepositoryFacade` (and its repository describe; the `searchTagsByName` regression test keeps its search assertion). Removed `tagEntityClient`, `TagEntityOperations` and their re-exports; `tagOperations.ts` imports only `Tag`.
- DW-343: the contract → handler ratchet already existed (`ipc-contract-mirrors.test.ts` + `ipc-mirror-baseline.json`); dropped the baseline's stale `tag:*` attribution. Added `tests/unit/architecture/plugin-lint-patterns.test.ts`, comparing ESLint's effective `no-restricted-imports` patterns for `src/plugins/apple-contacts/index.ts` against `src/utils/logger.ts` (a plain `src/**` file — `src/services/**` adds its own Electron ban). Mutation-checked by removing the spread.
- Verified: typecheck, lint, `check:repo-coverage`, `check:circular`; vitest on architecture, electron, handlers, repositories, renderer services, settings components — all pass.
- No preload or allowlist entry named `kg:privacy:getIntegrationManifests` or `tag:list` exists in `src/` (checked); both channels fall under prefix allowlist entries that other channels still use.
- After review: the ESLint guard samples one file per plugin directory plus each `handlers/` file; `ipc-contract-mirrors.test.ts` now also fails on an attribution whose channels are all fixed; the then-dead `CreateTagInput`/`UpdateTagInput` types are deleted; the `searchTagsByName` suite regains the "excludes superseded Tag entities" case; the manifest registry test asserts the exact six types and key = `integration_type`; stale `EntityTagRepository` docs and the `clients.ts` import format fixed.

## Review Triage Log

| #   | Finding                                                       | Verdict | Evidence                                                              | Route                                  |
| --- | ------------------------------------------------------------- | ------- | --------------------------------------------------------------------- | -------------------------------------- |
| 1   | `EntityTagRepository` docs name the deleted method            | low     | Header and `searchTagsByName` JSDoc                                   | patch                                  |
| 2   | Superseded-Tag-entity exclusion lost its test                 | medium  | Only the deleted describe covered `e.is_current = 1`                  | patch (ported to `searchTagsByName`)   |
| 3   | Manifest registry coverage weaker                             | low     | New describe checked 4 of 6 types                                     | patch (exact set + key = type)         |
| 4   | `clients.ts` not Prettier-clean                               | low     | Multi-line single import                                              | patch                                  |
| 5   | `CreateTagInput`/`UpdateTagInput` now dead                    | low     | Only re-exported                                                      | patch (deleted)                        |
| 6   | No guard on orphaned baseline attributions                    | low     | `tag:*` survived Lot Q                                                | patch (attribution guard)              |
| 7   | Lint guard samples one plugin file                            | medium  | A per-plugin block could replace the list unnoticed                   | patch (one file per plugin + handlers) |
| 8   | Spec status / preload check not recorded; CI gates not listed | low     | Status finalized here; preload check noted; remaining gates run in CI | patch (notes) / reject (gates)         |
| 9   | Historical story artifacts mention deleted code               | false   | Historical `_bmad-output` artifacts are not edited (trust map)        | reject                                 |
| 10  | Registration test hard-codes the count                        | low     | Assert the exact channel set                                          | patch                                  |
