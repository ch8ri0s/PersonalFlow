# Entity-write call-site inventory, latency baseline and NFR1 budget (Story 40.1)

> Source: [spec][_bmad-output/planning-artifacts/epics/epic-40-universal-audit-log.md#Story 40.1]. Measured 2026-10-18 on `origin/dev` @ `9fb8f149e`.
> Kept honest by `tests/unit/architecture/entity-write-inventory.test.ts`: it re-scans `src/` and fails if a file that writes `entities.properties` is missing from the table below, if a row is not classified Y/N, or if the budget below drifts from `NFR1_P95_BUDGET_MS`.

## How the inventory was built

The three commands the story names, run against `src/`:

| Command | Hits | What it finds |
| --- | --- | --- |
| `rg -n "UPDATE entities SET" src/` | 3 | Single-line SQL only: two migrations and `DedupeKeyService`. It misses every multi-line writer. |
| `rg -n "properties\s*=" src/repositories src/services` | 57 | Mostly in-memory parsing (`const properties = …`). Two are SQL writers (`EntityBatchService:293`, `EntityUpdateService:139`); one is a relation writer (`RelationDatabaseHelper:74`, `relations.properties`, out of scope). |
| `rg -n "entities\.properties" src/` | 9 | Reads only (`json_each` in `EntityTagRepository`) and comments. No writer. |

Because the story commands miss multi-line SQL, the inventory uses one extra pass (the same logic the guard test runs): every `UPDATE entities … SET` whose SET clause, up to its `WHERE`, assigns `properties =` or is built dynamically (`SET ${…}`). That pass finds 7 sites. Satellite tables that hold field values (`contact_field_pins`, `contact_source_records`, `entity_field_provenance`) do not write `entities.properties` and are out of scope for this epic.

## Inventory

Emit = whether Story 40.2 routes the site through `writeEntityWithAudit`.

| file:line | enclosing function | called-by chain (top 2 levels) | emit? (Y/N) | justification |
| --- | --- | --- | --- | --- |
| `src/services/kg/crud/EntityUpdateService.ts:138` | `EntityUpdateService.performUpdate` | `EntityUpdateService.update` ← `EntityCRUDFacade.update` ← `EntityServiceFacade.updateEntity` (62 production call sites: contact edit IPC, ContactUpdateWorkflow, merge, Apple/Outlook/Gmail sync, CSV and bulk import, tag normalisation, settings/consent/integration state) | Y | The single choke point for every property edit. 40.2 audits Contact and Company entities only; internal-state types (Integration, Consent, Setting, UserSession, PathBookmark) are excluded because their properties carry OAuth state and must not be copied into an append-only log. |
| `src/services/kg/batch/EntityBatchService.ts:290` | `EntityBatchService.updateSingleEntity` | `EntityBatchService.batchUpdate` ← `EntityServiceFacade.batchUpdate` (public facade API; no production caller in `src/` today) | Y | Public bulk-edit path. Routed so a future caller cannot bypass the log. |
| `src/services/kg/workflows/deduplication/DedupeKeyService.ts:635` | `DedupeKeyService.saveKeysToEntity` | `DedupeKeyService.generateAndSaveKeys` ← `ContactCreationWorkflow` (creation), `regenerateKeys`, `processMigrationBatch` | N | Writes only `properties.dedupe_keys`, a derived match index rebuilt from other fields, not a user-visible field. |
| `src/repositories/entity/EntityCRUDRepository.ts:209` | `EntityCRUDRepository.update` | `EntityRepositoryFacade.update` ← no production caller in `src/` (tests only) | N | Unreachable from production code. The repository layer sits below the audit helper; follow-up: delete the dead method or route it (see "Follow-ups"). |
| `src/database/migrations/20260222000000-normalize-tag-entities.ts:7` | `up` | migration runner | N | Migration script: one-time data repair before the log exists ("fresh start" policy). |
| `src/database/migrations/20260424120000-normalize-phone-entities.ts:49` | `up` | migration runner | N | Migration script: one-time phone normalisation, before the log exists. |
| `src/database/migrations/20260709000100-backfill-linkedin-url-dedupe-keys.ts:133` | `up` | migration runner | N | Migration script: backfills derived `dedupe_keys`, before the log exists. |
| `src/database/migrations/20261213000000-repair-string-encoded-entity-tags.ts:25` | `up` | migration runner | N | Migration script: re-encodes `properties.tags` stored as a JSON string into the same array (SQLite 3.54 subtype loss in 20260222). Shape-only repair at startup, no value changes. |

Inserts (`INSERT INTO entities`) are not in the table: a create has no previous value, and the entity's `created_at` already records it. 40.2 audits changes to existing entities.

## Latency baseline

Harness: `tests/performance/entity-update-latency.perf.test.ts` (`node-db` project). It builds a file-backed WAL database from the full migration chain (`tests/helpers/migratedDatabase.ts`), seeds 16,000 entities (14,000 Contact, 2,000 Company), warms up with 50 calls, then times 1,000 `EntityServiceFacade.updateEntity` calls on contacts sampled with a fixed-seed PRNG, each changing one property (`job_title`). Timing covers the full facade call: pre-update read, transaction, `UPDATE`, cache invalidation and event emit.

Environment: Apple M5 Pro, Node v26.12.0, bare `better-sqlite3` (SQLite 3.53.2, no SQLCipher).

| run | p50_ms | p95_ms | p99_ms | sample_size | db_entity_count |
| --- | --- | --- | --- | --- | --- |
| 1 | 0.239 | 0.652 | 6.809 | 1000 | 16000 |
| 2 | 0.229 | 0.479 | 6.544 | 1000 | 16000 |
| 3 | 0.226 | 0.434 | 6.428 | 1000 | 16000 |
| 4 | 0.226 | 0.425 | 6.162 | 1000 | 16000 |
| 5 | 0.268 | 0.706 | 6.712 | 1000 | 16000 |

The p99 tail (about 6 ms) is stable across runs. It is most likely WAL checkpoints; this was not isolated.

## NFR1 budget

**NFR1 budget = 5 ms p95**

Rationale: 5 ms is about 7× the worst measured baseline p95 (0.71 ms). That covers slower CI and user hardware (about 3×) and SQLCipher page encryption, plus 40.2's extra cost of one `observations` insert per changed field in the same transaction. It stays at less than a third of a 16 ms frame, so an inline edit still feels instant. A regression of an order of magnitude fails the harness.

The budget lives in code as `NFR1_P95_BUDGET_MS` in `src/services/kg/audit/EntityAuditWriter.ts` (Story 40.3 logs per-write overruns against it), re-exported by `tests/performance/utils/entityWriteBudget.ts`. The harness asserts `p95_ms <= NFR1_P95_BUDGET_MS`, so Story 40.2 re-runs the same harness against the audited path.

## Story 40.2 re-run (audited path)

Same harness, run after `writeEntityWithAudit` landed. Each measured call writes one `field_update` observation; the harness asserts 1,050 rows (50 warmup + 1,000 measured).

| run | p50_ms | p95_ms | p99_ms | sample_size | db_entity_count |
| --- | --- | --- | --- | --- | --- |
| 1 | 0.277 | 0.624 | 5.811 | 1000 | 16000 |
| 2 | 0.308 | 0.952 | 6.262 | 1000 | 16000 |
| 3 | 0.282 | 0.692 | 6.056 | 1000 | 16000 |

Within budget (≤ 5 ms p95). Median cost of the audit: about +0.05 ms per call.

## Follow-ups (not in 40.1)

- `EntityCRUDRepository.update` has no production caller: delete it, or route it through the audit helper.
- Email and Phone entities (contact methods) are separate entities. A change to a contact's phone number is a change to a Phone entity, which 40.2 does not audit. Decide whether the history popover needs them.
- SQLCipher overhead was not measured. Re-baseline in the packaged app once Story 40.3 logs `duration_ms`.
