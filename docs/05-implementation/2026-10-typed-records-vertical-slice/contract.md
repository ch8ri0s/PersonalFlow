# Contract — typed records vertical slice (Contacts)

Boundary: renderer typed IPC clients (`src/renderer/src/ipc/`) ↔ Electron main
handlers (`src/electron/handlers/migrated/recordsHandlers.ts`) ↔ records
specialists (`src/services/kg/records/`) ↔ repositories ↔ SQLite satellites.
Direction: renderer → main, synchronous `invoke`, `ServiceResult` responses
(AD-4, AD-5, AD-6). snake_case behind the bridge, camelCase in React.

Sources: `replica/architecture.md` (docs/attio-recon), ADR-0047, ADR-0048
(Proposed, PR #975), spine `_bmad-output/planning-artifacts/architecture.md`.

## 1. Schema (migrations `20261018100000`–`20261018199999`)

- **AC-001** `attribute_definitions` exists with the columns, CHECKs and partial
  unique indexes of the design DDL; `(entity_type, api_slug)` is unique for
  `target_kind='entity'`. Verification: migration unit test (real SQLite).
- **AC-002** `attribute_options` exists; `(attribute_id, title)` is unique and
  rows cascade-delete with their attribute. Verification: migration unit test.
- **AC-003** `entity_attribute_values` exists keyed by `(entity_id, attribute_id)`
  with `value_text`/`value_number`/`value_json`, `value_set_at` (ms),
  `set_by`; at least one value column is non-null; rows cascade with the entity
  and with the attribute; indexes `idx_eav_attr_text`, `idx_eav_attr_number`.
  Verification: migration unit test.
- **AC-004** `saved_views` exists with the design CHECKs (entity XOR list scope,
  kanban only on lists) and one default per entity type. Verification:
  migration unit test.
- **AC-005** Every migration's `down()` removes only its own tables, and
  up → down → up succeeds. Verification: migration unit test.

## 2. Codec (`attributeCodec.ts`)

- **AC-010** `text`: trims; empty string encodes to `null` (clear); max 10 000
  chars; stored in `value_text`.
- **AC-011** `number`: finite numbers only (rejects NaN, Infinity, numeric
  strings); stored in `value_number`.
- **AC-012** `select`: value must be the id of a non-archived option of the
  same attribute; stored in `value_text`.
- **AC-013** `date`: `YYYY-MM-DD` that is a real calendar date; stored in
  `value_text`; never time-zone converted.
- **AC-014** Any other `field_type` (allowed by the table CHECK) is rejected by
  the service in this slice (fail closed). Verification for AC-010..014:
  codec unit tests.

## 3. Attribute definitions

- **AC-020** `kg:attribute:create {target:{entity_type:'Contact'}, title, field_type, options?}`
  creates a definition (api_slug derived snake_case from title, unique per
  entity type, `-2` style suffix on collision) plus options, in one
  transaction, and returns it with its options. Only `Contact` is accepted.
- **AC-021** `kg:attribute:list {entity_type}` returns non-archived definitions
  ordered by `position`, each with its options ordered by `position`
  (`include_archived` returns all).
- **AC-022** `kg:attribute:option:upsert {attribute_id, option:{id?, title, color?, position?}}`
  creates or renames an option of a select attribute; non-select → ValidationError.
  Verification AC-020..022: service unit tests + handler schema tests.

## 4. Values and history (ADR-0047 / ADR-0048)

- **AC-030** `kg:attribute:value:set {entity_id, values:{[attribute_id]: value|null}}`
  writes all values in one transaction and returns `{changed: attribute_id[]}`.
  The entity must be a current Contact; the attribute must be a non-archived
  Contact attribute.
- **AC-031** Each changed value inserts exactly one observation
  `observer_type='system', observation_type='field_update',
  data={field:'attr:<id>', list_id:null, old_value, new_value, source}` in the
  same transaction. `source` = `set_by` (`'user'` from IPC).
- **AC-032** A write whose codec-normalised value equals the stored value
  changes nothing and emits no observation and no change event.
- **AC-033** `null` deletes the row and emits `new_value: null`.
- **AC-034** If the observation insert fails, the value write rolls back.
- **AC-035** After commit, the service emits one change
  `{entity_type:'contact', operation:'updated', entity_ids:[id]}` through an
  injected change sink (AD-28 port shape); the handler group wires the sink to
  `broadcastKgChange`. No emission on rollback or no-op.
- **AC-036** `kg:history:field {entity_id, field:'attr:<id>'}` returns that
  field's `field_update` rows newest first
  (`{observed_at, old_value, new_value, source}`); a builtin field name is
  rejected in this slice (custom fields only).

## 5. Filter compiler (fail closed)

- **AC-040** `FilterAst` is a Zod schema: group `{op:'and'|'or', children}` or
  leaf `{field:{kind:'builtin',name}|{kind:'attr',attribute_id}, operator, value?}`.
- **AC-041** Operators `eq, neq, in, contains, is_empty, not_empty, lt, gt` compile
  to parameterised SQL (no value is interpolated into SQL text).
- **AC-042** Builtin allowlist: `name`, `created_at`, `updated_at`,
  `last_interaction_at`. Anything else → `ValidationError`.
- **AC-043** An unknown attribute id, an archived attribute, or an attribute of
  another entity type → `ValidationError`.
- **AC-044** Operator/type compatibility: `contains` only on text/builtin text;
  `lt`/`gt` only on number, date, and builtin date columns; `in` needs a
  non-empty array; incompatible → `ValidationError`. Values are run through
  the codec (a select value must be an option id).
- **AC-045** Group depth > 3 or more than 30 leaves → `ValidationError`.
- **AC-046** `neq`/`is_empty` on an attribute match records with no value row
  (NOT EXISTS semantics), `eq` uses an `EXISTS` on `idx_eav_attr_*`.

## 6. Records query and saved views

- **AC-050** `kg:records:query {entity_type:'Contact', view_config:{filter, sorts?}, limit≤200, offset?}`
  returns `{rows:[{id,name,created_at,updated_at,last_interaction_at,values:{[attribute_id]:decoded}}], total}`
  over current Contacts (`is_current = 1`).
- **AC-051** `kg:view:create {entity_type:'Contact', name, config}` persists a
  table view; `config` is validated by `ViewConfig` (filter compiled once to
  fail closed before save).
- **AC-052** `kg:view:list {entity_type}` returns views ordered by `position`;
  `kg:view:update {id, patch:{name?, config?}}` updates and bumps `updated_at`.
- **AC-053** A view saved through one repository instance is read back by a new
  instance on the same file (restart persistence). Verification: integration test.

## 7. Merge carry-over (ADR-0047)

- **AC-060** On contact merge, for each attribute the survivor lacks, the
  loser's value is copied onto the survivor (primary wins), with one
  `field_update` observation `source:'merge:<merge_history_id>'`; values the
  survivor already has are unchanged. Verification: one integration test on
  real SQLite through `EntityMergeService.mergeEntities`.

## 7b. UI (slice 1b, stacked on 1a)

- **AC-042a** (drift-sync from 1b) The builtin allowlist also holds `id`,
  with `eq` and `in` only, so the contacts table can read the visible page's
  values in one call. Verification: `FilterCompiler.test.ts`.
- **AC-070** Create-attribute modal: accessible title and `DialogDescription`,
  types text / number / select / date, options one per line for select only,
  backend error shown inline and the modal stays open.
- **AC-071** Contacts table: one column per custom Contact field, placed
  before the row actions; the cell edits the value per type (select, number,
  text, date; empty clears) and opens that field's history (option titles,
  newest first).
- **AC-072** Minimal filter builder: rows of field · condition · value joined
  by AND or OR; each field offers only the operators the compiler accepts;
  Apply shows the matching count and swaps the table to the matching
  contacts; Clear restores the paginated list; a compiler error is shown.
- **AC-073** Save-view bar: "Save as view" names and persists the current
  filter, "Save view" writes it into the selected view, selecting a view
  applies its filter, a save error is shown.
- **AC-074** Every new UI string is a `records.*` key present in `en.json` and
  `fr.json`.

## 8. Not in this contract

Undo of carried values, export, delete-impact counts, Agent Surface,
Company attributes, list scope, the observations composite index, the p95
budget test. See `frame.md` § 4.
