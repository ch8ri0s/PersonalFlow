# ADR-0047: Custom attribute values live in a typed satellite, not in `entities.properties`

**Status:** Accepted (2026-10-19, Olivier)
**Date:** 2026-10-17
**PR:** #975 (proposed)

## Context

The Attio recon gap analysis (`replica/attio/recon.md`, `replica/attio/features.csv`) makes user-defined, typed fields on Contacts and Companies the first must-have. These are text, number, currency, date, select, multi-select, status and record reference. The same fields carry list-scoped stages for lists and kanban. The design lives in `replica/attio/architecture.md`.

AD-1 allows new attributes "on entity properties or a migration-backed satellite". These are the two candidates, so this ADR picks one.

Evidence from the current write paths (checked 2026-10-17):

- **Writers disagree on merge semantics.** `EntityUpdateService.mergeProperties` deep-merges through `EntityValidationService.mergeEntityData`. Nested objects merge, `null` deletes a key, and arrays replace. `EntityBatchService.update` shallow-spreads (`{ ...existing, ...data }`). `DedupeKeyService` re-reads the row and spreads one key. The same `{ custom: { a } }` payload keeps or wipes the user's other custom values, depending on which writer receives it.
- **Some update paths persist inbound keys unvalidated.** `ContactUpdateWorkflow` passes `contact_data` into `properties` as is, and the LinkedIn import route reaches the same sink. If custom values lived in `properties`, a connector or extension payload could write a `custom` key that never passed the attribute type validator.
- **Views need indexed filter and sort on user-defined fields.** `json_extract` indexes are fixed per JSON path, so they can't follow a schema the user grows at runtime. `json_extract` over malformed JSON also raises an error instead of returning nothing.
- **Kanban time in stage needs a "current value since" timestamp per value.** `properties` stores values, not when each one began.

## Decision

1. **Definitions** of user-defined fields live in two satellites, `attribute_definitions` and `attribute_options`. An attribute targets one entity type (`Contact` or `Company`) or one `List` entity. Option values reference an option id, so renaming an option needs no data rewrite.
2. **Current values** live in the satellite `entity_attribute_values`, keyed by `(entity_id, attribute_id)`. Typed columns are `value_text`, `value_number` and `value_json`, with `value_set_at` and `set_by`. The row foreign-keys to `entities(id) ON DELETE CASCADE` and to `attribute_definitions(id) ON DELETE CASCADE`. Indexes `(attribute_id, value_text)` and `(attribute_id, value_number)` serve filtering and sorting.
3. **One writer.** Only the attribute value service (in `src/services/kg/records/`) writes `entity_attribute_values`. It runs the per-type codec and validation. Its IPC entry points are `kg:attribute:value:set` and `kg:attribute:value:bulkSet`; agents reach it only as `propose-set-attribute` (AD-23). Nothing writes custom values into `entities.properties`, and readers ignore any `properties.custom` key.
4. **List-scoped values use the same table.** A record has at most one active `in_list` entry per list, enforced by a partial unique index. That makes `(entity_id, attribute_id)` unique for list attributes too.
5. **History** isn't stored here. Each value write emits a `field_update` observation in the same transaction (ADR-0048).

## Consequences

- No connector, import route or batch writer can wipe or bypass-validate a custom value, because none of them touches the table. Built-in fields keep their current paths unchanged.
- Every path that treats "an entity's data" as a whole must now also read the satellite. **Each of these needs its own test:**
  - **Merge** (`MergeOperationsService`): copy loser values the survivor lacks (the primary wins), and record the copied keys in `merge_history` so undo removes exactly those.
  - **Merge undo / `contact_snapshots`:** restore the satellite rows.
  - **Delete-impact counts and soft delete:** a soft-deleted entity keeps its rows, and hard delete cascades.
  - **Export (`ExportService`) and "export my data":** include custom values.
  - **The `contact_list_cache` read path for views:** join the satellite. Don't denormalise it.
  - **The Agent Surface read tools:** expose values with their attribute titles.
- Archiving an attribute is the default. A hard delete cascades its values and leaves `field_update` history pointing at a missing id, which the history reader renders as "(deleted field)".
- One more migration-backed table family to keep in step with `check:repo-coverage`. Each new repository needs a test.
- Filter compilation joins one `EXISTS` subquery per attribute clause. A `node-db` budget test guards this: 10k contacts and a five-clause filter, p95 ≤ 150 ms.

## Alternatives considered

- **A `properties.custom` namespace on entities:** rejected. It needs every writer to agree on deep-merge semantics and to strip unvalidated inbound `custom` keys, which is a cross-cutting change to paths that don't care about custom fields today. It has no per-value "since" timestamp, and it can't be indexed for user-defined fields.
- **Rows in `properties` plus a projection table for indexing:** rejected. It creates two copies with a sync obligation, and the projection inherits the clobber problem of its source.
- **One satellite per field type (`attr_values_text`, `attr_values_number`, …):** rejected. It needs more joins and more repositories, and three typed columns in one table already give type-correct indexes.
- **List entries as their own entities, with values on the entry entity:** deferred. That is only needed if duplicate entries of one record in one list are required, which Attio allows. Open question 1 in `replica/attio/architecture.md` tracks it.
