---
title: 'Story 77.6 — Every suggestion kind has exactly one handler, with before-values recorded'
type: 'feature'
created: '2026-11-24'
status: 'in-progress'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-77-context.md'
  - '{project-root}/src/database/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A suggestion's approval handler is picked by a chain of `if` guards over `(suggestion_type, payload.kind)` and anything unmatched falls through to "create an entity", defaulting to Contact (`SuggestionApprovalHelpers.ts:75-91`). Approvals record no before-values, and the `ai_suggestions` CHECK rejects `end_relation` and `interaction`, which Epics 77–79 need.

**Approach:** One forward migration widens the `ai_suggestions` CHECK and adds `ai_suggestion_audit.before_json`, keeping every existing row, audit row and child link. A closed `SuggestionKind` union, resolved from each row, maps to exactly one applier through an exhaustive registry; an unresolvable row throws. `SuggestionWorkflowService` runs every approval as one transaction: snapshot the before-values, run the applier, write one audit row per created or changed row.

## Boundaries & Constraints

**Always:** forward-only, self-contained ESM migration, idempotent (no-op when the CHECK already lists `end_relation`). The migration copies columns explicitly and keeps ids. It finds the tables that reference `ai_suggestions` from the live schema (`PRAGMA foreign_key_list`), never from a hard-coded list. It saves CASCADE children whole and SET NULL children's links in TEMP tables, then restores them. It re-creates every index, trigger and view on the rebuilt table. Inside the runner's transaction it checks child row counts, restored links and `PRAGMA foreign_key_check`; on any mismatch it throws and the runner rolls back. Approval keeps its after-commit graph-change scope, and the `suggestion` change still comes from `AISuggestionRepositoryFacade.approve`. Console approvals keep their current results and tests.

**Never:** build appliers for the agent kinds (77.4, 77.5, 78.1); no renderer or UI change; no backfill of old approvals; no new suggestion table; no edits to shipped migrations; no `PRAGMA foreign_keys` toggle inside the migration (it does nothing inside a transaction).

**Decisions (owner, 2026-11-24, "Recommandations"):**

- Q1 (a): `duplicate_groups` (its `detection_method` CHECK blocks 77.7's `agent:<host_id>`) is rebuilt by 77.7, not here. "No other story rebuilds those tables" means the three suggestion tables; the epic is amended to say so.
- Q2 (a): the DB accepts all six agent kinds now. Each kind joins the TS union with its applier in 77.4, 77.5 or 78.1. Approving one before then throws and the row stays pending.
- Q3 (a): no schema change on `contact_interactions` (`source` has no CHECK). A test proves an `agent:<host_id>` row inserts and is read back by `getLatestInteraction`.
- Q4 (a): no new values for the envelope-derived kinds. The Agent Sensor reuses `tag_link` (`relationship`) and `job_change`, plus `interaction`.
- One spec, one PR.

## I/O & Edge-Case Matrix

| Scenario             | Input / State                                                                              | Expected                                                                                                                                      | Error handling                            |
| -------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Rebuild with history | DB holding suggestions, audit rows, suppression and blocklist links                        | All rows, ids and links survive; `end_relation`/`interaction` insert; `before_json` exists                                                    | count mismatch → throw, rollback          |
| Re-run               | already migrated                                                                           | no-op                                                                                                                                         | —                                         |
| Generic create       | `contact` with email + company                                                             | same entities and relations as today; one `entity_created` audit row per created row, `before_json` NULL                                      | —                                         |
| Conflict applier     | `linkedin_field_conflict`                                                                  | `entity_updated` rows carry a JSON snapshot of the contact or `works_at` row before the change; rows the applier created get `entity_created` | applier failure → rollback, stays pending |
| Unresolvable kind    | `relationship` with no known `payload.kind`, `merge_duplicate`, `enrich_data`, agent kinds | `UnknownSuggestionKindError`, nothing written, stays pending                                                                                  | ServiceResult error                       |
| Agent actor          | `source_context = 'agent:h1'`                                                              | applier rows get `created_by`/`updated_by = 'agent:h1'`; `reviewed_by` = the user                                                             | `mcp-agent` rows keep the user as actor   |

</frozen-after-approval>

## Code Map

- `src/database/migrations/20260713020000-widen-suggestion-type-job-change.ts` -- pattern to copy (explicit columns, five indexes recreated). Its plain DROP also **cascade-deleted every audit row** on real DBs, because the runner keeps `foreign_keys = ON` (`connection-helpers.ts:41`, `migrationConfig.ts:191-200`; reproduced with a throwaway probe).
- Inbound FKs on `ai_suggestions`, live (`PRAGMA foreign_key_list` on a DB built from the full migration chain): `ai_suggestion_audit` (CASCADE, `20260210000000:38`) and `job_change_hint_suppressions` (SET NULL, `20260713030000:23`). `dismissed_email_blocklist` was created with a SET NULL FK (`20260211000000:20`), but `20260214100000` rebuilt it without one. The migration handles it anyway, in case an install still has it, and the test seeds that shape. No triggers, views or FTS tables.
- `src/services/kg/workflows/suggestionApproval/SuggestionWorkflowService.ts:88-296` -- transaction + scope (`:113-126`), guard chain (`:146-226`), generic create (`:228-295`).
- `suggestionApprovalGuards.ts`, `conflictApplierApproval.ts`, `jobChangeHintApproval.ts`, `SuggestionApprovalHelpers.ts` -- current per-kind logic; the appliers are opaque `(payload) => {success}`.
- `src/repositories/aiSuggestion/AISuggestion.types.ts:13-21` -- TS `SuggestionType` is narrower than the DB CHECK.
- `AISuggestionAuditRepository.ts:31-75` -- the audit writer; `getAuditHistory` uses `SELECT *`.
- `AISuggestionCRUDRepository.ts:356` + facade `:156` -- `bulkApprove` flips status with no applier and has no production caller.

## Tasks & Acceptance

**Execution:**

- [ ] `src/database/migrations/20261125000000-widen-suggestion-kinds-and-audit-before-json.ts` -- ADD COLUMN `before_json`; snapshot audit rows and suppression links into TEMP tables; rebuild `ai_suggestions` with the 12 current values plus `end_relation` and `interaction`; restore and verify; recreate the indexes; no-op `down`.
- [ ] `src/repositories/aiSuggestion/AISuggestion.types.ts` -- `SuggestionType` mirrors the CHECK; `AuditAction` gains `entity_updated`; the audit type gains `before_json`.
- [ ] `src/repositories/aiSuggestion/AISuggestionAuditRepository.ts` -- options-object writer carrying `before_json`.
- [ ] `src/repositories/aiSuggestion/SuggestionApprovalSnapshotRepository.ts` (new, plus test) -- reads an entity row and its relation rows, to build snapshots and diff after the applier.
- [ ] `src/services/kg/workflows/suggestionApproval/suggestionKinds.ts` (new) -- `SuggestionKind` union, `resolveSuggestionKind` (same guard order as today), `UnknownSuggestionKindError`.
- [ ] `src/services/kg/workflows/suggestionApproval/suggestionAppliers.ts` (new) -- `satisfies Record<SuggestionKind, SuggestionApplier>`; each applier returns the touched rows.
- [ ] `SuggestionWorkflowService.ts` -- dispatch through the registry, snapshot then apply then audit, actor from `agent:` sources, `db` required; delete the fallback helper.
- [ ] `AISuggestionCRUDRepository.ts` + facade -- delete `bulkApprove` and its tests.
- [ ] Tests -- migration (real SQLite, history-preserving), resolver/registry unit tests, extended `tests/integration/kg/suggestion-approval-*.test.ts`.

**Acceptance Criteria:**

- Given a `SuggestionKind` with no registry entry, when it compiles, then `npm run typecheck` fails.
- Given any approval, when it commits, then the recording graph port receives the applier's entity changes and a `suggestion` `updated` change, and none on rollback.
- Given the existing approval suites, when run, then they pass unchanged, apart from added audit assertions.

## Design Notes

`SuggestionKind` = `contact | company | email | phone | tag_link | linkedin_field_conflict | employment_conflict | linkedin_dma_job_change | job_change_hint`. Generic `relationship` currently reaches `createEntity('Relation')`, and `Relation` is not an entity type (`src/types/graph.ts:14-25`), so it now throws. One audit row per touched row keeps `entity_id` queryable for 79.1's "kept" checks. 79.1 can mark a reverted proposal `archived` with an `archive_reason`, so no later rebuild is needed.

## Verification

**Commands:**

- `npm run typecheck && npm run lint` -- clean
- `npx vitest run tests/unit/database/migrations tests/unit/services/kg/workflows/suggestionApproval tests/unit/repositories` -- green
- `npx vitest run --project node-db tests/integration/kg/suggestion-approval-relationships.test.ts tests/integration/SuggestionApproval.test.ts tests/integration/graph-change-workflow-writes.test.ts` -- green
- `npm run check:repo-coverage` -- passes

## Implementation Notes

## Spec Change Log

## Review Triage Log
