---
title: 'Story 77.6 — Every suggestion kind has exactly one handler, with before-values recorded'
final_revision: e65ba9893c7d48352028d086d3e12a9966d7c289
type: 'feature'
created: '2026-11-24'
status: 'done'
baseline_commit: 'b36ac43b89ff97161cd83257cb0255deb92b2de9'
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
- Inbound FKs on `ai_suggestions`, read live with `PRAGMA foreign_key_list` on a DB built from the full migration chain: `ai_suggestion_audit` (CASCADE, `20260210000000:38`) and `job_change_hint_suppressions` (SET NULL, `20260713030000:23`). `dismissed_email_blocklist` was created with a SET NULL FK (`20260211000000:20`), but `20260214100000` rebuilt it without that FK and without the `suggestion_id` column (see DW-334). The migration enumerates children at run time, so a blocklist in the old shape is handled too, and the tests seed that shape. There are no triggers, views or FTS tables on these tables.
- `src/services/kg/workflows/suggestionApproval/SuggestionWorkflowService.ts:88-296` -- transaction + scope (`:113-126`), guard chain (`:146-226`), generic create (`:228-295`).
- `suggestionApprovalGuards.ts`, `conflictApplierApproval.ts`, `jobChangeHintApproval.ts`, `SuggestionApprovalHelpers.ts` -- current per-kind logic; the appliers are opaque `(payload) => {success}`.
- `src/repositories/aiSuggestion/AISuggestion.types.ts:13-21` -- TS `SuggestionType` is narrower than the DB CHECK.
- `AISuggestionAuditRepository.ts:31-75` -- the audit writer; `getAuditHistory` uses `SELECT *`.
- `AISuggestionCRUDRepository.ts:356` + facade `:156` -- `bulkApprove` flips the status without running an applier. Grep over `src`, `tests`, `extensions`, `scripts` and the IPC/preload surface found only its own unit tests calling it. `suggestion:bulkApprove` goes through `SuggestionWorkflowService.bulkApprove`, which loops over `approveSuggestion`.

## Tasks & Acceptance

**Execution:**

- [x] `src/database/migrations/20261125000000-widen-suggestion-kinds-and-audit-before-json.ts` -- ADD COLUMN `before_json`. Read the referencing tables live, save CASCADE rows and SET NULL links in TEMP tables, and rebuild `ai_suggestions` with the 12 current values plus `end_relation` and `interaction`. Re-create indexes, triggers and views, then restore and verify (counts, links, `foreign_key_check`). `down` is a no-op.
- [x] `src/repositories/aiSuggestion/AISuggestion.types.ts` -- `SuggestionType` mirrors the CHECK (a test pins both sets). `AuditAction` gains `entity_updated` and `entity_deleted`; the audit type gains `beforeJson`.
- [x] `src/repositories/aiSuggestion/AISuggestionAuditRepository.ts` -- `recordApprovalRow` (options object); `getAuditHistory` maps `before_json` and orders by `created_at, rowid`.
- [x] `src/repositories/aiSuggestion/SuggestionApprovalSnapshotRepository.ts` (new, plus test) -- rowid watermark and created-since; neighbourhood snapshot (entity, relations touching it, far-end entities, observations).
- [x] `src/services/kg/workflows/suggestionApproval/suggestionKinds.ts` (new) -- the `SuggestionKind` union and `resolveSuggestionKind` (same guard order as before). An unknown `payload.kind` on any type throws `UnknownSuggestionKindError`. An agent source may resolve only to a kind `AGENT_MAY_PROPOSE` allows; any other kind throws `AgentKindNotAllowedError`.
- [x] `src/services/kg/workflows/suggestionApproval/suggestionAppliers.ts` (new) -- `satisfies Record<SuggestionKind, SuggestionApplier>`. Opaque engines are diffed through the neighbourhood snapshot.
- [x] `SuggestionWorkflowService.ts` -- dispatch through the registry: watermark, then apply, then status flip, then contact announcement, then one audit row per created, changed or deleted row. The actor comes from `agent:` sources. `db` stays optional; see Implementation Notes. The fallback helper and `conflictApplierApproval.ts` are deleted.
- [x] `AISuggestionCRUDRepository.ts` + facade -- delete `bulkApprove` and its tests.
- [x] Tests -- migration unit tests (branches) and integration test (full chain with history), unit tests for the resolver, registry, diff and snapshot repository, and `tests/integration/kg/suggestion-approval-before-values.test.ts`.

**Acceptance Criteria:**

- Given a `SuggestionKind` with no registry entry, when it compiles, then `npm run typecheck` fails.
- Given any approval, when it commits, then the recording graph port receives the applier's entity changes and a `suggestion` `updated` change, and none on rollback.
- Given the existing approval suites, when run, then they pass unchanged, apart from added audit assertions.

## Design Notes

`SuggestionKind` = `contact | company | email | phone | tag_link | linkedin_field_conflict | employment_conflict | linkedin_dma_job_change | job_change_hint`.

- **Generic `relationship`.** It used to reach `createEntity('Relation')`, and `Relation` is not an entity type (`src/types/graph.ts:14-25`), so it now throws.
- **One audit row per touched row.** This keeps `entity_id` queryable for 79.1's "kept" checks. `before_json` is `{ table, row }`.
- **Created rows come from a rowid watermark,** not from what an applier claims. A Company created by an engine and field-provenance observations are recorded. A pre-existing relation handed back by `createRelation` is not.
- **No new status for 79.1.** It can mark a reverted proposal `archived` with an `archive_reason`, so no later rebuild is needed.

## Verification

**Commands:**

- `npm run typecheck && npm run lint` -- clean
- `npx vitest run tests/unit/database/migrations tests/unit/services/kg/workflows/suggestionApproval tests/unit/repositories` -- green
- `npx vitest run --project node-db tests/integration/kg/suggestion-approval-relationships.test.ts tests/integration/SuggestionApproval.test.ts tests/integration/graph-change-workflow-writes.test.ts` -- green
- `npm run check:repo-coverage` -- passes

## Implementation Notes

- **The migration enumerates children generically** (CASCADE: full rows; SET NULL / SET DEFAULT: links). It refuses, before changing anything, when it would lose data:
  - a NO ACTION / RESTRICT child that has linked rows;
  - a CASCADE child that has referencing rows of its own;
  - a child that references `ai_suggestions` twice;
  - an `ai_suggestions` column it does not know.

  Key aliases use the `__bk77_k_` prefix. The rebuild table name is written literally so the e2e reset guard can parse it. Child-table triggers are not handled; none exist on the live schema.

- **`db` stays optional in `SuggestionWorkflowService`** (the spec task said "required"). `SuggestionWorkflowService.jobChange.test.ts` builds the service with `db: undefined` and must pass unchanged. Every production construction passes a database (`SuggestionApprovalServiceFacade`, built by `suggestionHandlers.ts`, `ChatHandlerRuntime.ts` and `gmailDataHandlers.ts`).
- **Console approvals keep their attribution.** For non-agent sources, `createEntity` keeps its 2-argument call, so `entities.created_by` is unchanged; relations still get `userId` as before. Agent sources (`agent:<host_id>`) use the options form with the agent as `userId`.
- **Addition to the approved design (review pass 1): an agent allowlist.** This guard was not in the design reported to the owner. `AGENT_MAY_PROPOSE` (`suggestionKinds.ts`) is a `Record<SuggestionKind, boolean>`, so a new kind does not compile until it is decided. An `agent:<host_id>` suggestion may resolve only to `contact`, `tag_link` or `job_change_hint`: what the Agent Surface (77.1, 77.3) and the Agent Sensor (78.3) produce. It is refused (`AgentKindNotAllowedError`, the suggestion stays pending) for `company`, `email`, `phone` and the three opaque engines (`linkedin_field_conflict`, `employment_conflict`, `linkedin_dma_job_change`).
  - **What it protects:** an agent-crafted payload (`kind` + `entity_id`) would otherwise route approval into an engine that rewrites an existing contact's fields or employment. No agent path produces those kinds today, so nothing visible changes.
  - **Consequence:** a LinkedIn-DMA event coalesced into an agent-sourced job-change hint is refused until it is decided deliberately.
  - **For the stories that add the agent kinds:** each one decides its kind in the same map (77.4, 77.5, 78.1).
- **The generic applier strips `payload.provenance`** before creating the entity (AD-24: Provenance never in entity properties).
- **Snapshots skip a table the database does not have.** The `SuggestionApprovalService.test.ts` unit schema has no KG tables; created rows then fall back to the applier's own claims.
- **Existing tests edited, and why:**
  - `tests/unit/repositories/AISuggestionRepository.test.ts` and `.../AISuggestionRepositoryFacade.graphChange.test.ts`: the repository `bulkApprove` cases are removed with the method.
  - `tests/unit/handlers/resetTestState.tableCoverage.test.ts`: the new migration-internal table `ai_suggestions_rebuild_77_6` is classified.
  - `tests/integration/kg/suggestion-approval-relationships.test.ts`: its hand-written `ai_suggestion_audit` DDL gains `before_json`. The real employment-conflict engine now changes existing rows, and the audit records them.

  No assertion of an existing console-approval test changed.

- **Approval, bulk approval and kind changes produce no user-visible difference** for every kind that has a producer today.

## Spec Change Log

## Review Triage Log

| #   | Source                                      | Finding                                                                                                          | Verdict | Evidence / route                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | blind, edge                                 | Opaque engines' new Company (and far-end changes) missing from the audit                                         | high    | `linkedinTabDiffRelationApply.ts:275` creates a Company outside the neighbourhood. Patched: rowid watermark for created rows; far-end entities added to the snapshot. Pinned by the employment-conflict success test.                                                                                                                                                                                                         |
| 2   | blind                                       | Audit rows cannot say which table a row came from                                                                | medium  | Patched: `before_json` = `{ table, row }`. A created row's id is unique across tables (UUIDs) and is looked up by id.                                                                                                                                                                                                                                                                                                         |
| 3   | blind, edge                                 | Hard delete recorded as `entity_updated`                                                                         | medium  | Patched: `entity_deleted` action; diff test updated.                                                                                                                                                                                                                                                                                                                                                                          |
| 4   | blind, edge                                 | Agent attribution lost through opaque engines                                                                    | medium  | Patched on the strict side: agent sources can no longer reach any opaque engine (see #23).                                                                                                                                                                                                                                                                                                                                    |
| 5   | blind                                       | Console approvals: entity `created_by` vs relation `created_by` differ                                           | low     | Pre-existing behaviour, kept on purpose so console approvals behave as before. Doc on `approvalActor` / `createEntity` corrected.                                                                                                                                                                                                                                                                                             |
| 6   | blind                                       | Service side-effect rows unaudited; a pre-existing relation returned by `createRelation` labelled created        | medium  | Patched by the watermark (#1).                                                                                                                                                                                                                                                                                                                                                                                                |
| 7   | blind                                       | Best-effort email/company catch can commit an orphan entity                                                      | low     | Pre-existing, unchanged by 77.6 → DW-336.                                                                                                                                                                                                                                                                                                                                                                                     |
| 8   | blind                                       | Nothing ties `SuggestionType` to the CHECK list                                                                  | medium  | Patched: compile-time and runtime test in `suggestionKinds.test.ts`.                                                                                                                                                                                                                                                                                                                                                          |
| 9   | blind                                       | UI still offers Approve for kinds with no applier                                                                | false   | No producer writes those kinds today. Each later story ships its producer and its applier together, and a stray row throws and stays pending (the I/O matrix).                                                                                                                                                                                                                                                                |
| 10  | blind                                       | `before_json` keeps personal data after contact delete                                                           | medium  | Real; retention policy out of scope → DW-335.                                                                                                                                                                                                                                                                                                                                                                                 |
| 11  | blind                                       | Risky migration branches untested                                                                                | medium  | Patched: `tests/unit/database/migrations/20261125000000-…test.ts` covers the NO ACTION, nested-cascade, double-reference, unknown-column, rowid-keyed child, view and idempotency branches. The `restored !== saved` / `foreign_key_check` throws are defensive and stay uncovered.                                                                                                                                           |
| 12  | blind                                       | Child-table triggers ignored                                                                                     | low     | None exist on the live schema (probe). Documented in the migration notes; no code change.                                                                                                                                                                                                                                                                                                                                     |
| 13  | blind, verification                         | `getAuditHistory` order ties; `beforeJson` mapping untested                                                      | medium  | Patched: `ORDER BY created_at, rowid`; integration test reads `beforeJson` through `getAuditHistory`.                                                                                                                                                                                                                                                                                                                         |
| 14  | blind                                       | Conditional column list in `recordApprovalRow`                                                                   | false   | Intentional: hand-built test schemas without `before_json` keep working for created rows. Same NULL result; documented in the method.                                                                                                                                                                                                                                                                                         |
| 15  | edge                                        | Opaque payload without target / no snapshots → silent empty audit                                                | medium  | Patched: an opaque payload without its target id throws. `snapshots` is absent only when `db` is undefined (unit tests).                                                                                                                                                                                                                                                                                                      |
| 16  | edge, claim                                 | `db` "required" in spec, optional in code                                                                        | low     | Kept optional for unchanged tests (Implementation Notes); every production construction passes a db.                                                                                                                                                                                                                                                                                                                          |
| 17  | edge                                        | Embedding NULL ↔ Buffer gives a spurious update                                                                  | low     | Patched: `embedding` is always dropped from snapshots.                                                                                                                                                                                                                                                                                                                                                                        |
| 18  | edge                                        | Live row violating the new CHECKs blocks startup                                                                 | false   | The new CHECK is a superset of the live one (same status/confidence checks, wider type list), so no live row can violate it.                                                                                                                                                                                                                                                                                                  |
| 19  | edge                                        | A child with two FK columns would be restored twice                                                              | low     | Patched: refused with a clear error (test).                                                                                                                                                                                                                                                                                                                                                                                   |
| 20  | edge                                        | `k_<pk>` alias could collide with a column                                                                       | low     | Patched: `__bk77_k_` prefix; test seeds a `k_id` column.                                                                                                                                                                                                                                                                                                                                                                      |
| 21  | edge, claim                                 | A `contact` row with an unknown `payload.kind` still creates a Contact                                           | medium  | Patched: unknown `payload.kind` throws for every type (test).                                                                                                                                                                                                                                                                                                                                                                 |
| 22  | verification                                | Opaque target key not pinned for employment_conflict / coalesced DMA approval                                    | medium  | Patched: coalesced-DMA approve unit test; employment-conflict success integration test.                                                                                                                                                                                                                                                                                                                                       |
| 23  | automated security review (via coordinator) | `AGENT_REFUSED_KINDS` was a denylist: `linkedin_dma_job_change` and any future kind stayed open to agent sources | medium  | Reachable: an `agent:` row with `suggestion_type = 'job_change'` and a `linkedin_dma` block resolved to the DMA engine. Patched: exhaustive allowlist `AGENT_MAY_PROPOSE` (`satisfies Record<SuggestionKind, boolean>`). `suggestionKinds.test.ts` holds one fixture per kind, typed `Record<SuggestionKind, …>`, and proves each decision at runtime. Recorded as an addition to the approved design (Implementation Notes). |
