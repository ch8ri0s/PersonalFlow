---
title: 'Dedup sees contacts that are edited or created after the first sync (DW-282, 54.2 later-run gap)'
type: 'bugfix'
created: '2026-11-22'
status: 'done'
route: 'dispatch'
baseline_commit: '14f548d610fa2f90a8a47750d26bc9cccd5282f7'
review_loop_iteration: 0
context:
  - '{project-root}/src/services/kg/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Dedup candidate generation reads `contact_blocking_keys`, but keys are written only at create time from the incoming payload: an edit that adds or changes an email/phone (Email/Phone entities via `add_emails`/`add_phones`, or properties) leaves stale keys, and an auto-merge at create keys the survivor from the incoming payload only (DW-282). And every automatic per-contact duplicate check — manual create, LinkedIn, MCP, and Outlook sync runs after the first — goes to the legacy `DuplicateScanService.checkSingleContact`, which writes `duplicate_suggestions` that nothing reads since Story 4.1, so those contacts never reach the duplicate review queue (`duplicate_groups`) until someone runs "Find duplicates" (54.2 legacy item).

Apple Contacts engine sync is worse still: its resolver creates the Contact with first/last name only (`composeAppleSyncEngine.ts:293`, emails/phones live only in `contact_source_records`), outside the facade, so those contacts get no usable keys and no check at all.

**Approach:** Keys are recomputed from the contact's stored state — properties, its current `has_email`/`has_phone` Email/Phone entities, and the emails/phones of its source records — after every successful facade create and update, and for the contacts each Apple engine run created. The background duplicate check after a facade create, and a post-run check for the contacts an Apple engine run created, run the unified matcher for those contacts against the whole base and write to the review queue, replacing the legacy call.

**Decisions (2026-11-22, Olivier):** automatic per-contact checks are **review-only** — they never auto-merge, whatever the score (the first-sync and manual sweeps keep auto-merging). Apple engine contacts are **in scope**.

## Boundaries & Constraints

**Always:** Key recomputation and the background check stay best-effort: errors are logged, never surface to the create/update caller, never block the write. The targeted check reuses `HistoricalDedupSweep`'s scoring, same-source/keep-separate rules, fan-out cap and `findPendingGroupByEntityIds` idempotency — no second matcher. A targeted check must find pairs whatever the id order (the full sweep's `candidateId > a.id` rule does not apply). The first-sync full sweep and the manual "Find duplicates" sweep keep their current behaviour.

**Never:** No schema change. No change to scoring thresholds (`DeduplicationConfig.ts`). Do not delete the legacy `checkSingleContact`/`duplicate_suggestions` code in this change (it simply loses its last caller). No change to the first-sync trigger gate in `createContactSyncAccess.ts` (separate legacy item, needs the owner). Other paths that bypass the facade (`kg:entity:update`, the legacy Apple import) are out of scope. The Apple plugin never constructs a dedup or key service: it receives a narrow port through `PluginContext`, and an absent port makes its post-run check a no-op.

## I/O & Edge-Case Matrix

| Scenario                           | Input / State                                                                 | Expected Output / Behavior                                  | Error Handling |
| ---------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------- | -------------- |
| Edit adds email                    | Contact A keyed with no email; `updateContact` adds `x@y.ch` via `add_emails` | A's `email_norm` = `x@y.ch`                                 | N/A            |
| Edit changes phone                 | A keyed `+41 79 111`; update replaces it with `+41 79 222`                    | `phone_e164` = the new number                               | N/A            |
| Edit leaves identity alone         | Update changes only `title`                                                   | Keys recomputed, same values                                | N/A            |
| Create auto-merges                 | Incoming payload merged into survivor S                                       | S's keys reflect S's stored state, not the payload          | N/A            |
| Key write fails                    | Repository throws                                                             | Update/create still succeeds; warning logged                | logged         |
| New contact duplicates older one   | B created; older A shares B's email (A.id > or < B.id)                        | A pending review group {A, B} appears in `duplicate_groups` | N/A            |
| High-confidence match (≥ 0.93)     | B created by hand, near-identical to A                                        | Pending review group {A, B}; no merge                       | N/A            |
| Apple run creates a duplicate      | Apple engine run creates C whose source-record email equals A's               | C's keys carry that email; pending group {A, C}             | N/A            |
| Apple run, no port wired           | `PluginContext.contactDedup` is null                                          | Run completes as today, no check                            | N/A            |
| New contact, group already pending | {A, B} already pending                                                        | No second group                                             | N/A            |
| New contact, no match              | No candidate scores above review threshold                                    | Nothing queued                                              | N/A            |
| Check fails                        | Matcher throws                                                                | Create still succeeds; error logged                         | logged         |
| Opt-out                            | Caller passes `background_duplicate_check: false` (first sync run)            | No targeted check                                           | N/A            |

</frozen-after-approval>

## Code Map

- `src/services/kg/workflows/deduplication/blocking/BlockingKeyService.ts:53-66` -- `computeKeys`/`upsertForEntity` (replace-not-merge upsert via `BlockingKeyRepository.upsert`). Add `recomputeForEntity(contactId)`: load the current Contact's properties, the emails/phones of its current `has_email`/`has_phone` entities (`ContactRelationRepository.findHydrationRowsForContacts`, `ContactRelationRepository.ts:62`) and of its source records (`ContactSourceRecordRepository.getByEntity`, `:181`), build input with `extractContactFields` (`contactKeyFields.ts:151-162`; keeps first/last, drops `name`) — stored properties win, entity/source-record values fill gaps — then `upsertForEntity`. No-op for a missing/non-current contact.
- `src/services/kg/workflows/contactWorkflow/ContactWorkflowFacade.ts:114-131,218-258` -- `createContact` keys from `options.contact_data`; switch to `recomputeForEntity(result.data.contact.id)` (fixes the survivor gap); add the same after a successful `updateContact`. Keep the try/catch + `logger.warn` shape.
- `src/services/kg/workflows/contactWorkflow/update/ContactUpdateWorkflow.ts:136-150,208-230` -- read-only: `contact_data` → properties, `add_emails`/`add_phones` → Email/Phone entities + relations. Why recompute must read relations.
- `src/services/kg/workflows/deduplication/HistoricalDedupSweep.ts:90-107,175,289-331` -- add option `entityIds?: string[]` (targeted mode): refresh those contacts' keys first with `recomputeForEntity` (so the port needs no separate key step), sweep only them, consider every candidate except the contact itself and ones removed this run; reuse `processPair` → `attemptAutoMerge`/`enqueueForReview` unchanged.
- `src/services/kg/workflows/DuplicateDetectionService.ts:554-584` -- add `checkContacts(ids, options)` wrapping `runHistoricalSweep({ entityIds, autoMerge })` with the same `safeExecute` shape.
- `src/services/kg/workflows/contactWorkflow/creation/ContactCreationWorkflow.ts:665-720` -- `runBackgroundDuplicateCheck`: call `checkContacts([contact.id], …)` instead of `checkSingleContact`; keep the opt-out flag, the logging and the Opik span.
- `src/plugins/core/types.ts:~340` -- add `readonly contactDedup: ContactDedupPort | null` to `PluginContext` (pure type file; port = `{ checkNewContacts(ids: string[]): Promise<void> }`, which recomputes keys then runs the review-only targeted check, best-effort). Populated where the host builds the context (`ElectronAdapter`, same place as `consentService`); `tests/unit/core/composition/adapters/ElectronAdapter.test.ts` covers it.
- `src/plugins/apple-contacts/sync/composeAppleSyncEngine.ts:277-310,461-490` -- `makeDefaultEntityResolver` records each id it creates; expose `drainCreatedEntityIds()` on the composition; `runAppleSyncOnce` callers then pass the drained ids to the port. `src/plugins/apple-contacts/index.ts:487` (after `runAppleSyncOnce`) calls `ctx.contactDedup?.checkNewContacts(ids)` when ids exist, after the run so source records are written.
- `src/services/kg/integrations/contactSync/contactSyncEntityResolver.ts:262` -- read-only: sync passes `background_duplicate_check: !isFirstSyncRun`, so later Outlook runs get the new check with no change here.
- Tests to extend: `tests/unit/services/kg/workflows/deduplication/blocking/BlockingKeyService.test.ts`, `HistoricalDedupSweep.test.ts`, `tests/unit/services/kg/workflows/ContactCreationWorkflow.syncOptions.test.ts`; precedent real-SQLite harness: `tests/unit/services/kg/integrations/contactSync/contactSyncTestDb.ts`.

## Tasks & Acceptance

**Execution:**

- [x] `BlockingKeyService.ts` -- add `recomputeForEntity` -- keys from stored state incl. Email/Phone entities.
- [x] `ContactWorkflowFacade.ts` -- recompute after create (survivor id) and after successful update -- DW-282.
- [x] `HistoricalDedupSweep.ts` -- `entityIds` targeted mode -- per-contact check through the unified matcher.
- [x] `DuplicateDetectionService.ts` -- `checkContacts` -- service entry for the targeted mode.
- [x] `ContactCreationWorkflow.ts` -- background check calls `checkContacts` with auto-merge off -- 54.2 later-run gap.
- [x] `src/plugins/core/types.ts` + host context builder -- `contactDedup` port, wired to key recompute + `checkContacts` (review-only).
- [x] `composeAppleSyncEngine.ts` + `apple-contacts/index.ts` -- collect created ids, check them after the run -- Apple gap.
- [x] Unit tests for each file above covering the matrix rows; one real-SQLite integration test (`tests/integration/kg/dedup-edited-and-new-contacts.test.ts`): edit adds an email through the facade → keys updated; create a contact sharing an older contact's email (lower and higher id) → one pending group in `duplicate_groups`.

**Acceptance Criteria:**

- Given two contacts that share an email only after one is edited, when the edit is saved, then a later "Find duplicates" (or targeted check) pairs them.
- Given an existing contact, when a duplicate of it is created by hand, by LinkedIn, by MCP, by a later Outlook sync run or by an Apple engine run, then it appears in the Duplicates review queue without running "Find duplicates", and is never auto-merged by that check.
- Given the change, `npm run typecheck`, `npm run lint` and the affected unit + integration tests pass.

## Implementation Notes

- **Background check was never wired in production.** `ContactWorkflowFacade` is built (workflow-services) before `DuplicateDetectionService` exists (Phase 7), and no composition root passed it in, so `runBackgroundDuplicateCheck` returned early on every create. Added `ContactWorkflowFacade.setDuplicateDetectionService` (→ `ContactCreationWorkflow.setDuplicateDetectionService`), called by `ElectronAdapter` right after `setContactSyncSweepRunner`. The headless MCP server (`src/mcp/headlessInit.ts`) still wires neither the historical sweep nor this setter — its creates get no automatic check (out of scope here).
- **Port wiring.** `PluginContext.contactDedup` is built in `buildElectronContext` (`integration-services.ts`) by the new `src/electron/initialization/contactDedupWiring.ts`, granted only to `apple-contacts`; the checker is late-bound through `setContactDedupChecker`, called by `ElectronAdapter` (same pattern as `setContactSyncSweepRunner`). The port announces contacts through `graphChangePort` when it queued a group.
- **Targeted scoring uses stored state.** In targeted mode the sweep blocks AND scores on `BlockingKeyService.loadStoredFields` (properties, then Email/Phone entities and source records filling gaps), so an Apple engine contact whose email lives only in its source record matches on it. The full sweep still scores on properties only (unchanged).
- `BlockingKeyRepository.findCurrentContactProperties` added for the stored-properties read; `parseContactProperties` moved to `contactKeyFields.ts` (the sweep's private copy removed).

## Spec Change Log

## Review Triage Log

Layers: blind-hunter (17), edge-case-hunter (10), verification-gap (1 gap + 2 other). Duplicates across layers merged per root cause below.

| #   | Finding (layers)                                                                                                                                            | Verdict                      | Route  | Evidence                                                                                                                                                                                                                                                                       |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Backfill rewrites stored-state keys from properties only (BH, ECH)                                                                                          | high                         | patch  | `backfillBlockingKeys` calls `upsertForEntity` (replace) with properties-only fields; a contact keyed on an entity email but with a properties phone and null `phone_e164` is re-selected and loses its email key. Backfill now calls `recomputeForEntity`.                    |
| 2   | Concurrent targeted checks can queue {A,B} twice (BH, ECH x2)                                                                                               | medium                       | patch  | `enqueueForReview` awaits between `findPendingGroupByEntityIds` and `create`; every facade create starts a check, so two checks interleave. `checkContacts` now serialized.                                                                                                    |
| 3   | Background check launched inside the creation transaction, before the facade source-record tap (BH, ECH)                                                    | medium                       | patch  | `ContactCreationWorkflow.ts:208` runs inside `withTransaction`; the sync part (key recompute) joins the open async tx. Now launched after commit via `setImmediate`.                                                                                                           |
| 4   | Apple check awaited inside the single-flight engine pass (BH, ECH)                                                                                          | medium                       | patch  | `runEngineOnce` awaits the per-contact sweep for every created id; first run creates all contacts. Now fire-and-forget (port never throws).                                                                                                                                    |
| 5   | `ContactDuplicateCheckResult` duplicates `HistoricalDedupSweepResult` (BH)                                                                                  | low                          | patch  | Field-by-field copy, interface and implementation return different named types. Now an alias.                                                                                                                                                                                  |
| 6   | Production BlockingKeyService wiring (relation + source-record repos) untested (VG)                                                                         | medium                       | patch  | Both deps optional; deleting either keeps all tests green (pre-verified by VG). Extracted builder + real-SQLite test.                                                                                                                                                          |
| 7   | Properties win over Email/Phone entities, so `update_phones`/`update_emails` on a contact whose properties hold the old value keep a stale key (BH, ECH x2) | medium                       | defer  | Real: `ContactUpdateWorkflow` writes `contact_data` to properties only and `add/update_*` to entities only, so the two stores diverge either way; flipping precedence just moves the staleness to `contact_data` edits. Root cause is the pre-existing dual storage. DW entry. |
| 8   | Existing contacts (older Apple engine contacts, earlier entity edits) never re-keyed (BH, ECH)                                                              | medium                       | defer  | Backfill selects only rows whose properties hold a blockable value; a one-time recompute of every current contact is a data backfill outside this change. DW entry.                                                                                                            |
| 9   | Full "Find duplicates" sweep blocks/scores on properties only, unlike targeted mode (BH)                                                                    | medium                       | defer  | AC1 is satisfied through the targeted check ("or targeted check"); switching the full sweep to stored state changes first-sync auto-merge scoring, which the boundaries keep. DW entry.                                                                                        |
| 10  | Survivor keys not recomputed after queue/sweep merges (BH)                                                                                                  | medium                       | defer  | Pre-existing: `EntityMergeService` never re-keyed before this change; DW-282 named the create-time survivor only. DW entry.                                                                                                                                                    |
| 11  | Apple runs that update an existing contact's source record do not re-key it (BH)                                                                            | medium                       | defer  | Engine writes outside the facade; intent covers created contacts. DW entry.                                                                                                                                                                                                    |
| 12  | No graph-change announcement when the facade-path check queues a group (BH, VG)                                                                             | medium                       | defer  | `runBackgroundDuplicateCheck` only logs; the creation workflow has no graph-change port, adding one is new surface. Group still appears on the next queue fetch. DW entry.                                                                                                     |
| 13  | Headless MCP server gets no automatic check; AC2 lists MCP (BH, ECH, VG)                                                                                    | medium                       | defer  | `headlessInit`/`CoreServiceRegistry` never call the setter; in-app agent surface is covered. Narrowing AC2 would edit the spec. DW entry.                                                                                                                                      |
| 14  | Apple ids drained then dropped when the checker is not yet set (ECH)                                                                                        | maybe-false (medium if true) | defer  | Depends on whether an Apple engine run can finish before `ElectronAdapter` calls `setContactDedupChecker`; settle by tracing plugin load vs adapter init order. DW entry.                                                                                                      |
| 15  | Company/LinkedIn keys of Apple engine contacts never filled from source records (BH)                                                                        | low                          | defer  | `loadStoredFields` fills email/phone only; recorded with the re-key entry.                                                                                                                                                                                                     |
| 16  | Legacy `checkSingleContact` / `duplicate_suggestions` now caller-less (BH)                                                                                  | low                          | defer  | Spec forbids deleting it here; DW entry for removal.                                                                                                                                                                                                                           |
| 17  | Name-only create payload loses its `name_dm` key (ECH)                                                                                                      | low                          | reject | Spec-sanctioned (`extractContactFields` keeps first/last, drops `name`), same as the backfill path; fix would edit the spec.                                                                                                                                                   |
| 18  | Repeated `loadStoredFields` reads per pair in targeted mode (BH)                                                                                            | low                          | reject | Targeted mode only, a handful of indexed queries per candidate; fix adds a cache.                                                                                                                                                                                              |
| 19  | Integration test fakes `checkContacts`; missing-contact unit branch reached via `getContactRow` only (BH)                                                   | low                          | reject | Real sweep and matcher run underneath the fake; finding 6 adds the production-wiring test.                                                                                                                                                                                     |
| 20  | Apple first run queues review groups instead of auto-merging like other first syncs (BH)                                                                    | false                        | reject | Review-only for automatic checks is Olivier's 2026-11-22 decision recorded in Intent.                                                                                                                                                                                          |

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npx vitest run tests/unit/services/kg/workflows/deduplication tests/unit/services/kg/workflows/ContactCreationWorkflow.syncOptions.test.ts tests/unit/services/kg/workflows/contactWorkflow tests/integration/kg/dedup-edited-and-new-contacts.test.ts tests/unit/plugins/apple-contacts/sync tests/unit/core/composition/adapters/ElectronAdapter.test.ts` -- expected: all pass
