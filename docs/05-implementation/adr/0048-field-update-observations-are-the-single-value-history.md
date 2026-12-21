# ADR-0048: `field_update` observations are the single value history for built-in and custom fields

**Status:** Accepted (2026-10-19, Olivier)
**Date:** 2026-10-17
**PR:** #975 (proposed)

## Context

Three planned features need "what was this value, since when, and who set it":

- **Story 74-10 (backlog):** "see what changed on a field and when". It needs per-field history on the record page.
- **Kanban time in stage and the `status_was` filter** (`replica/attio/architecture.md`, must rows M3, M6 and M8). These need the stage path of a list entry over time.
- **Epic 40 (Universal Audit Log, ready-for-dev).** Story 40.2 already specifies that every entity property write appends an observation in the same transaction, with `observer_type = 'system'`, `observation_type = 'field_update'`, and `data` holding `{ field, old_value, new_value }`.

Two writers will produce value changes:

- the existing built-in property paths, through Epic 40.2's `writeEntityWithAudit`;
- the new custom attribute value service, whose current values live in `entity_attribute_values` (ADR-0047).

Without a decision, the custom side would grow its own history table, Attio-style `active_from`/`active_until` rows. Story 74-10 would then need two readers. The spine's Deferred table also lists a "general change-log table", with a re-open trigger when a non-agent need such as user-edit history appears. This is that need, so the question has to be settled here.

Facts that shape the design (checked 2026-10-17):

- **`observations` has no `source` column.** Its columns are `id`, `entity_id`, `observed_at`, `observer_type`, `observation_type`, `data`, `confidence` and `created_at`. Story 40.2's `source = <passed source>` can only live inside `data`.
- **No code writes a `field_update` observation yet.** The string `field_update` exists only as a `detected_changes.change_type` value for sync change detection. That is a separate table with separate semantics.
- **Observations are immutable and cascade-delete** with their entity (`src/services/kg/CLAUDE.md`). The only index on entity and time today is `idx_observations_entity`, plus separate type and time indexes.
- **ADR-0044** set the precedent that state with history is held as immutable observations, read through the `merge_history` chain. It also recorded the accepted miss that "properties have no history".

## Decision

1. **There is one history log, which is `observations` with `observation_type = 'field_update'`.** No other value-history table is created, for custom attributes or for built-in fields.
2. **One payload shape is used by both writers:**

   ```
   observer_type    'system'
   observation_type 'field_update'
   observed_at      write time (UTC)
   data {
     field:     '<builtin_field>' | 'attr:<attribute_id>',
     list_id:   '<List entity id>' | null,      -- set for list-scoped attributes
     old_value: <codec-encoded> | null,
     new_value: <codec-encoded> | null,         -- null = cleared
     source:    'user' | 'import:<id>' | 'sync:<connector>' | 'merge:<merge_id>' | 'agent:<host_id>' | 'system'
   }
   ```

   `source` lives in `data`, because the table has no column for it. Agent writes use `agent:<host_id>`, following the spine's actor convention.
3. **Same transaction, no-ops skipped.** The observation is inserted in the transaction of the value write. A write whose normalised old and new values are equal emits nothing. A failure of either insert rolls back both. This is the same contract as Story 40.2.
4. **The current value is not reconstructed from history.** Reads use the value row: `entity_attribute_values.value_set_at` for custom fields, `properties` for built-in ones. History is read only for the history popover, the timeline, the `status_was` filter and stage-path reports. Kanban time in stage is `now - value_set_at` and never scans observations.
5. **History follows merges through read-through, as in ADR-0044.** The history reader for a survivor also reads the `field_update` rows of every contact merged into it, following `merge_history` transitively and skipping undone merges. The merge path writes its own `field_update` rows (with `source: 'merge:<merge_id>'`) only for values it actually copies onto the survivor.
6. **The index is `(entity_id, observation_type, observed_at DESC)`.** It ships with the first writer and replaces the narrower `(entity_id, observed_at)` index that Story 40.2 specifies. Story 40.2 adopts this index instead of adding its own.
7. **`field_update` is user-facing history, not internal state.** It is counted in user-facing observation views and filters, so the ADR-0044 exclusion rule does not apply to it.

## Consequences

- Story 74-10 needs one reader, `kg:history:field`, for both kinds of field. Built-in fields get history only once Epic 40.2 lands. Until then the popover shows custom-field history only, and says so for built-in fields.
- **Epic 40.2 is bound by this shape.** It shipped in #981 with `source` and `list_id` inside `data` and the composite index. Its spec should be amended to add `source` and `list_id` inside `data`, to use the composite index above, and to cite this ADR.
- The ADR-0044 accepted miss (a value typed and then cleared keeps a dismissal) can later be closed using `field_update` evidence, once built-in history exists.
- There is no point-in-time ("as of") query for every field. An as-of value is computed by replaying a field's rows, which is acceptable per field but too slow for whole-table as-of views. Those stay out of scope, as they do in Attio, whose SQL does not expose history either.
- **Storage grows with every write.** Bulk set on 1,000 records adds 1,000 rows. Story 40.4's growth guard (`kg:system:storageStats`, at most 10% of the database) covers this table, and imports writing custom columns produce history on purpose.
- **History dies with its entity.** Hard-deleting an entity cascades its history, which GDPR erasure wants. Hard-deleting an attribute leaves rows that point at a missing id. The reader renders those as "(deleted field)", which is why the UI archives attributes instead of deleting them.
- Rows written by an import can be found by `source = 'import:<id>'`. That is a prerequisite for a future "undo this import", which is not designed here.

## Alternatives considered

- **A dedicated `attribute_value_history` table with `active_from`/`active_until`, Attio-style:** rejected. It would be a second history system next to Epic 40's, with a second reader. It would also open the spine's deferred "general change-log table" question for only half the fields.
- **Full-row snapshots per write (`contact_snapshots` style):** rejected. Diffing to answer "what changed on this field" is expensive, storage grows with row size instead of with change size, and snapshots stay reserved for merge undo.
- **Deriving history from `entity_field_provenance`:** rejected. That table keeps only the latest `(entity_id, field)` source and confidence, and has no old values.
- **History for custom fields only, leaving built-in fields to Epic 40:** rejected. The two would drift into two shapes, and Story 74-10 would need to merge them.
