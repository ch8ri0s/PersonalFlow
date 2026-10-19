# Architecture: PersonalFLOW typed records layer (Attio's must-have features, rebuilt on the knowledge graph)

Input: `replica/attio/recon.md` and the 12 `must` rows of `replica/attio/features.csv`.
Date: 2026-10-17. Status: **design draft**. Nothing here is built yet.

This document is not a separate app. It adds Attio's core loop to PersonalFLOW: typed custom fields, history on every value, lists with stages, kanban, saved views and a filter builder, plus the record-page features that make them usable.

Hard constraints from the architecture spine (`_bmad-output/planning-artifacts/architecture.md`):

- **AD-1.** The graph is the system of record. No relational CRM schema beside it, no Attio-style deal objects. New state is entity properties, relations, observations, or migration-backed **satellites**.
- **AD-15.** Relation types are a closed union. New types are added to `RelationType` in a reviewed change.
- **AD-16 and AD-28.** Every mutation emits `kg:change` through the `GraphChangePort`.
- **AD-17.** Migrations own the schema. The SQL below is a draft for review. It ships as files in `src/database/migrations/`; there is deliberately no `replica/attio/schema.sql`.
- **AD-4, AD-5, AD-6.** IPC is factory-registered and Zod-validated, uses snake_case behind the bridge and camelCase in React, and returns `ServiceResult`.
- **ADR-0046.** Single-user by construction. No `user_id` or `org_id` owner columns, and no row-level security. Access control is the single writer (AD-2) plus Zod validation at the IPC boundary.

## Must rows covered

| #   | must row (features.csv)                         | where it lands                                                                       |
| --- | ----------------------------------------------- | ------------------------------------------------------------------------------------ |
| M1  | Custom attributes on contacts and companies     | `attribute_definitions` + `entity_attribute_values` satellites                       |
| M2  | Typed field kinds                               | `field_type` check + per-type value codec                                            |
| M3  | Per-field value history with who and when       | `field_update` observations (Epic 40.2 contract) + `value_set_at` on the current row |
| M4  | Per-record activity timeline                    | `RecordTimelineService` read model; no new table                                     |
| M5  | Lists with list-scoped attributes               | `List` entity + `in_list` relation + list-scoped attribute definitions               |
| M6  | Kanban on a status attribute with time-in-stage | saved view `view_type='kanban'` + status options with `target_duration_ms`           |
| M7  | Saved named views                               | `saved_views` satellite                                                              |
| M8  | Filter builder with nested AND/OR               | `FilterAst` (Zod) → `FilterCompiler` → parameterised SQL                             |
| M9  | Tasks linked to many records                    | `Task` entity + `task_for` relation + `TaskReminderScheduler`                        |
| M10 | Record preview side panel                       | renderer only; reuses existing get handlers                                          |
| M11 | First / last / next interaction                 | `first_interaction_at` column + next-meeting read                                    |
| M12 | Connection strength score                       | `relationship_scores` satellite + `RelationshipScoreScheduler`                       |

## Stack

There is no new stack. PersonalFLOW's existing stack is the stack: Electron 42 desktop, one encrypted SQLite file, local-first. `package.json` is the version truth.

| layer                    | choice                                                                                                         | why                                                                         |
| ------------------------ | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| app                      | Electron main (Ledger Process) + React 19 renderer                                                             | already shipped; AD-2 single writer, AD-3 unprivileged renderer             |
| database                 | `better-sqlite3-multiple-ciphers`, encrypted, one file                                                         | AD-1 and AD-17; no second store                                             |
| data access              | repositories (`src/repositories/`) over `IDatabaseAccess`                                                      | existing pattern; every new repository needs a test (`check:repo-coverage`) |
| domain                   | new specialists in `src/services/kg/records/` (not a growing facade)                                           | spine convention: new behaviour goes on a specialist                        |
| IPC                      | factory handlers in `src/electron/handlers/migrated/`, Zod schemas, typed clients in `src/renderer/src/ipc/`   | AD-4, AD-5                                                                  |
| UI state                 | Zustand + existing table virtualisation; kanban drag library is open question 3 (none in `package.json` today) | a new dependency needs a review                                             |
| date parsing (tasks)     | small in-house parser (today, tomorrow, next mon, in 3 days, ISO)                                              | avoids a new dependency for 6 phrases; widen later                          |
| jobs                     | domain schedulers (`TaskReminderScheduler`, `RelationshipScoreScheduler`)                                      | AD-19: no generic job table                                                 |
| notifications            | Electron `Notification` from main + Activity Center tier                                                       | existing Activity Center tiers                                              |
| payments, email, hosting | none                                                                                                           | desktop app; it never sends email (unchanged)                               |

## Schema

**New satellites: 5.**

- `attribute_definitions`
- `attribute_options`
- `entity_attribute_values`
- `saved_views`
- `relationship_scores`

**New entity kinds: 2** (`List`, `Task`), added to `ENTITY_KINDS`.

**New relation types: 2** (`in_list`, `task_for`), added to `RelationType` (AD-15).

**New columns: 1.** `entities.first_interaction_at`, plus a mirror column on `contact_list_cache`.

**New indexes on existing tables: 3.**

**Access rules:** data-layer checks. The single writer (AD-2), Zod at IPC and a fail-closed filter compiler. RLS doesn't apply (single user, SQLite).

Conventions for the new tables:

- ids are `TEXT` UUIDs (`crypto.randomUUID()`), as everywhere else in the graph.
- Instants are `INTEGER` epoch **milliseconds UTC**, like the recent satellites (`aggregation_rules`, `contact_source_records`).
- Date-only values are `TEXT 'YYYY-MM-DD'`.
- Money is integer minor units plus an ISO-4217 code.

### Why values live in a satellite and not in `entities.properties`

AD-1 allows either. The satellite wins for three reasons:

1. **Property writers don't agree on merge semantics, and some don't validate.** `EntityUpdateService` deep-merges through `EntityValidationService.mergeEntityData`. `EntityBatchService.update` shallow-spreads (`{...existing, ...data}`), so a nested `custom` map sent through it replaces the whole map. The contact update and LinkedIn import routes persist unknown inbound keys as they are. A `custom` namespace in `properties` could therefore be wiped by one writer, or written without type validation by another. A satellite can only be written through the attribute service. See ADR-0047.
2. **Typed columns.** Filtering and sorting on them gets real indexes. `json_extract` over `properties` throws on malformed JSON, and its indexes are per-path, so they don't scale to user-defined fields.
3. **One row per current value.** That gives a natural `value_set_at`, the same thing as Attio's `active_from`, which time-in-stage needs.

History does **not** go in the satellite. It goes in `observations`, the KG's existing log, using the Epic 40.2 shape. Built-in fields and custom fields then share one history reader, which Story 74-10 needs.

### Draft DDL (SQLite; ships as migrations)

```sql
-- M1 M2 M5: the schema registry for user-defined fields.
-- target_kind 'entity' = attribute on an entity kind (Contact | Company);
-- target_kind 'list'   = attribute that exists only on entries of one List entity.
CREATE TABLE attribute_definitions (
  id              TEXT PRIMARY KEY,
  target_kind     TEXT NOT NULL CHECK (target_kind IN ('entity','list')),
  entity_type     TEXT CHECK (entity_type IN ('Contact','Company')),   -- set when target_kind='entity'
  list_id         TEXT REFERENCES entities(id) ON DELETE CASCADE,      -- set when target_kind='list'
  api_slug        TEXT NOT NULL,                                       -- snake_case, stable
  title           TEXT NOT NULL,
  description     TEXT,
  field_type      TEXT NOT NULL CHECK (field_type IN (
                    'text','long_text','number','currency','checkbox','rating',
                    'date','timestamp','url','email','phone',
                    'select','multi_select','status','record_ref')),
  is_required     INTEGER NOT NULL DEFAULT 0 CHECK (is_required IN (0,1)),
  is_archived     INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0,1)),
  config          TEXT NOT NULL DEFAULT '{}',   -- JSON, Zod-validated per field_type:
                                                -- currency {default_currency}, number {decimals},
                                                -- record_ref {allowed_types:['Contact','Company']}
  position        INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  CHECK ((target_kind = 'entity' AND entity_type IS NOT NULL AND list_id IS NULL)
      OR (target_kind = 'list'   AND list_id IS NOT NULL AND entity_type IS NULL)),
  -- at most one status attribute per list (Attio: the kanban stage)
  CHECK (field_type <> 'status' OR target_kind = 'list')
);
CREATE UNIQUE INDEX idx_attrdef_slug_entity ON attribute_definitions(entity_type, api_slug)
  WHERE target_kind = 'entity';
CREATE UNIQUE INDEX idx_attrdef_slug_list ON attribute_definitions(list_id, api_slug)
  WHERE target_kind = 'list';
CREATE UNIQUE INDEX idx_attrdef_one_status_per_list ON attribute_definitions(list_id)
  WHERE field_type = 'status' AND is_archived = 0;
CREATE INDEX idx_attrdef_list ON attribute_definitions(list_id);

-- M2 M6: options for select / multi_select / status. Values store option ids, so a rename is free
-- and an archived option still renders on old values.
CREATE TABLE attribute_options (
  id                  TEXT PRIMARY KEY,
  attribute_id        TEXT NOT NULL REFERENCES attribute_definitions(id) ON DELETE CASCADE,
  title               TEXT NOT NULL,
  color               TEXT NOT NULL DEFAULT 'gray',     -- token name, not hex (dark mode)
  position            INTEGER NOT NULL DEFAULT 0,
  is_archived         INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0,1)),
  target_duration_ms  INTEGER,                           -- status only: time-in-stage target
  is_terminal         INTEGER NOT NULL DEFAULT 0 CHECK (is_terminal IN (0,1)), -- status only: won/lost
  created_at          INTEGER NOT NULL,
  UNIQUE (attribute_id, title)
);
CREATE INDEX idx_attropt_attr ON attribute_options(attribute_id, position);

-- M1 M3 M5 M6: one row per CURRENT value. Entity attributes and list-entry attributes share the
-- table, because a record has at most one active entry per list (see in_list below), so
-- (entity_id, attribute_id) is unique in both cases.
CREATE TABLE entity_attribute_values (
  entity_id      TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  attribute_id   TEXT NOT NULL REFERENCES attribute_definitions(id) ON DELETE CASCADE,
  value_text     TEXT,     -- text/long_text/url/email/phone/date('YYYY-MM-DD')/select/status (option id)/record_ref (entity id)
  value_number   REAL,     -- number/rating/checkbox(0|1)/timestamp(ms)/currency(minor units)
  value_json     TEXT,     -- multi_select ['opt',...]; currency {"code":"CHF"}; NULL otherwise
  value_set_at   INTEGER NOT NULL,   -- when the current value began (Attio active_from)
  set_by         TEXT NOT NULL,      -- 'user' | 'import:<id>' | 'agent:<host_id>' | 'system'
  PRIMARY KEY (entity_id, attribute_id),
  CHECK (value_text IS NOT NULL OR value_number IS NOT NULL OR value_json IS NOT NULL)
);
-- filter and sort by attribute value
CREATE INDEX idx_eav_attr_text   ON entity_attribute_values(attribute_id, value_text);
CREATE INDEX idx_eav_attr_number ON entity_attribute_values(attribute_id, value_number);

-- M7 M8 M6: named views over an entity kind or a list.
CREATE TABLE saved_views (
  id            TEXT PRIMARY KEY,
  scope_kind    TEXT NOT NULL CHECK (scope_kind IN ('entity','list')),
  entity_type   TEXT CHECK (entity_type IN ('Contact','Company')),
  list_id       TEXT REFERENCES entities(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  view_type     TEXT NOT NULL CHECK (view_type IN ('table','kanban')),
  config        TEXT NOT NULL,   -- JSON, Zod ViewConfig: {filter: FilterAst|null, sorts[], columns[],
                                 --   group_by_attribute_id (kanban, must be a status attr), card_fields[],
                                 --   hidden_option_ids[], show_empty_group}
  position      INTEGER NOT NULL DEFAULT 0,
  is_default    INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0,1)),
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  CHECK ((scope_kind = 'entity' AND entity_type IS NOT NULL AND list_id IS NULL)
      OR (scope_kind = 'list'   AND list_id IS NOT NULL AND entity_type IS NULL)),
  CHECK (view_type <> 'kanban' OR scope_kind = 'list')
);
CREATE UNIQUE INDEX idx_views_default_entity ON saved_views(entity_type) WHERE is_default = 1 AND scope_kind='entity';
CREATE UNIQUE INDEX idx_views_default_list   ON saved_views(list_id)     WHERE is_default = 1 AND scope_kind='list';
CREATE INDEX idx_views_list ON saved_views(list_id);

-- M12: explainable strength score, recomputed by a domain scheduler.
CREATE TABLE relationship_scores (
  contact_id    TEXT PRIMARY KEY REFERENCES entities(id) ON DELETE CASCADE,
  score         INTEGER NOT NULL CHECK (score BETWEEN 0 AND 100),
  band          TEXT NOT NULL CHECK (band IN ('strong','good','weak','cold','none')),
  components    TEXT NOT NULL,   -- JSON {recency, frequency_12m, channel_mix, co_attendance, version}
  computed_at   INTEGER NOT NULL
);
CREATE INDEX idx_relscore_band ON relationship_scores(band, score DESC);

-- M11: first interaction is monotonic, set on contact_interactions insert when NULL or later.
ALTER TABLE entities ADD COLUMN first_interaction_at TEXT;          -- matches last_interaction_at (TEXT)
ALTER TABLE contact_list_cache ADD COLUMN first_interaction_date TEXT;

-- M5: one ACTIVE entry per (record, list). Removing an entry soft-deletes the relation; its
-- list-scoped values survive and come back if the record is re-added (Attio loses them).
CREATE UNIQUE INDEX idx_relations_in_list_active ON relations(from_entity_id, to_entity_id)
  WHERE relation_type = 'in_list' AND deleted_at IS NULL;
CREATE INDEX idx_relations_in_list_by_list ON relations(to_entity_id, created_at)
  WHERE relation_type = 'in_list' AND deleted_at IS NULL;

-- M3 M4: the history reader and the timeline both scan observations by entity, type and time.
-- Epic 40.2 already plans (entity_id, observed_at); this widens it and supersedes that one.
CREATE INDEX idx_observations_entity_type_observed
  ON observations(entity_id, observation_type, observed_at DESC);
```

### Graph shapes (no DDL; entity properties and relations)

```
List entity      type='List', name, properties {object_type:'Contact'|'Company', emoji, description}
                 Excluded from the network graph, global search and "has_observations" counts.
in_list relation from Contact|Company -> List; properties {added_by}; soft-deleted on removal.
                 Entry identity = relation id. Duplicate entries per record are NOT allowed (deliberate
                 divergence from Attio; it makes upsert-by-parent unambiguous).
Task entity      type='Task', name = content (<= 2000 chars),
                 properties {due_at (ms|null), due_has_time (bool), completed_at (ms|null), reminder_at (ms|null)}
task_for         Task -> Contact|Company|List-entry's record, many per task.
Meeting          existing; "next interaction" = MIN(start) of Meetings the contact participated_in
                 with start > now and status != declined.
```

### History contract (M3)

Each write to `entity_attribute_values`, and (after Epic 40.2) each built-in property write, appends **in the same transaction**:

```
observations(entity_id, observed_at=now, observer_type='system', observation_type='field_update',
  data={ field: 'attr:<attribute_id>' | '<builtin_field>',
         list_id: '<list id>' | null,
         old_value, new_value,            -- codec-encoded, same shape as the value columns
         source: set_by })
```

- **No-op writes** emit nothing (old equals new after codec normalisation).
- **Deleting a value** emits `new_value: null` and deletes the row.
- **Time in stage:** for a status attribute it is `now - value_set_at`. The full stage path is the `field_update` rows for that `attr:` field, ordered by `observed_at`. Kanban never scans observations; it reads `value_set_at`.
- **Merges:** the merge path copies loser values into the survivor where the survivor has none (primary wins, like Attio) and records the copied keys in `merge_history`. Undo deletes exactly those keys. Each copy emits `field_update` with `source:'merge:<merge_id>'`.

## API

All channels are IPC, prefixed `kg:` with the prefix added **once** to `IPC_CHANNEL_PREFIXES` (`src/shared/ipcChannelAllowlist.ts`). Each has a Zod input schema, a preload family module, and a typed client in `src/renderer/src/ipc/`. "Who" is always the renderer. A row marked † is also exposed to the Agent Surface, but only as a `propose-*` tool (AD-23).

### Attributes (M1, M2)

| channel                       | does                                                                  | input                                               | output                      | flow                                 |
| ----------------------------- | --------------------------------------------------------------------- | --------------------------------------------------- | --------------------------- | ------------------------------------ |
| `kg:attribute:list`           | definitions for an entity type or a list, with options                | `{entity_type}` or `{list_id}`, `include_archived?` | `AttributeDefinition[]`     | settings, view columns               |
| `kg:attribute:create`         | create a definition (+ options)                                       | `{target, title, field_type, config, options?}`     | definition                  | F12-like "create attribute"          |
| `kg:attribute:update`         | rename, reorder, config, required                                     | `{id, patch}`                                       | definition                  | settings                             |
| `kg:attribute:archive`        | archive or restore (never hard delete from the UI)                    | `{id, archived}`                                    | definition                  | settings                             |
| `kg:attribute:option:upsert`  | add, rename, recolor or reorder an option; status target and terminal | `{attribute_id, option}`                            | option                      | settings, kanban column menu         |
| `kg:attribute:option:archive` | archive an option (values keep rendering)                             | `{id, archived}`                                    | option                      | settings                             |
| `kg:attribute:value:set` †    | set or clear values on one record                                     | `{entity_id, values: {attribute_id: value\|null}}`  | `{changed: attribute_id[]}` | record page, table cell, kanban drag |
| `kg:attribute:value:bulkSet`  | the same value for N records (≤ 1000)                                 | `{entity_ids, attribute_id, value}`                 | `{changed_count}`           | bulk toolbar                         |

### Lists (M5)

| channel                             | does                                                                        | input                                                 | output                       | flow                       |
| ----------------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------- | ---------------------------- | -------------------------- |
| `kg:list:list`                      | all lists, with entry counts                                                | —                                                     | `ListSummary[]`              | sidebar                    |
| `kg:list:create`                    | List entity + default table view (+ optional status attribute with options) | `{name, object_type, emoji?, with_stages?: string[]}` | `{list, default_view}`       | create-list flow           |
| `kg:list:update` / `kg:list:delete` | rename or emoji; soft delete (entries soft-deleted, values kept for undo)   | `{id, patch}` / `{id}`                                | list                         | list settings              |
| `kg:list:entry:add` †               | add records (idempotent on the active-entry index)                          | `{list_id, entity_ids}`                               | `{added, already_present}`   | "Add to list" (`e`), bulk  |
| `kg:list:entry:remove`              | soft-delete entries                                                         | `{list_id, entity_ids}`                               | `{removed}`                  | list, record Lists section |
| `kg:list:entries:query`             | page of entries plus their record fields and list values, for a view        | `{list_id, view_config, cursor?, limit≤200}`          | `{rows, next_cursor, total}` | list table and kanban      |
| `kg:list:byRecord`                  | lists a record is in, with entry values                                     | `{entity_id}`                                         | `RecordListMembership[]`     | record page Lists section  |

### Views and filtering (M6, M7, M8)

| channel                                                           | does                                                                      | input                                            | output                                 | flow                          |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------ | -------------------------------------- | ----------------------------- |
| `kg:view:list`                                                    | views for a scope                                                         | `{entity_type}` or `{list_id}`                   | `SavedView[]`                          | view switcher                 |
| `kg:view:create` / `update` / `delete` / `reorder` / `setDefault` | manage views                                                              | view fields                                      | view                                   | Save as new / Save / Discard  |
| `kg:records:query`                                                | page of Contacts or Companies for a view config (filter, sort, columns)   | `{entity_type, view_config, cursor?, limit≤200}` | `{rows, next_cursor, total}`           | contacts and companies tables |
| `kg:view:kanban`                                                  | entries grouped by status option, with `value_set_at` and per-group count | `{list_id, view_config}`                         | `{groups: [{option_id, total, rows}]}` | kanban board                  |

`view_config` is validated by one Zod `ViewConfig`. `FilterAst`:

```
FilterNode  = { op: 'and'|'or', children: FilterNode[] }          // depth <= 3, <= 30 leaves
            | { field: FieldRef, operator: Operator, value?: unknown }
FieldRef    = { kind: 'builtin', name: <allowlisted column> }
            | { kind: 'attr', attribute_id }
            | { kind: 'tag' } | { kind: 'in_list', list_id } | { kind: 'company', name: 'name'|'id' }
Operator    = eq | neq | in | not_in | contains | starts_with | is_empty | not_empty
            | lt | lte | gt | gte | between | in_last_days | in_next_days
            | status_was (status attr: option was ever set, optional date bounds, read from observations)
```

The compiler **fails closed**: an unknown builtin name, an archived attribute or a type-incompatible operator raises a `ValidationError`. It never drops the clause (see the `query-builder-drops-unallowlisted-filters` memory). Unlike Attio, `neq` exists.

### Tasks (M9)

| channel            | does                                                                       | input                                                           | output                           | flow                               |
| ------------------ | -------------------------------------------------------------------------- | --------------------------------------------------------------- | -------------------------------- | ---------------------------------- |
| `kg:task:create` † | Task + `task_for` relations                                                | `{content, due_at?, due_has_time?, reminder_at?, record_ids[]}` | task                             | `t` quick-create, record Tasks tab |
| `kg:task:update`   | edit, complete or uncomplete, relink                                       | `{id, patch}`                                                   | task                             | tasks page                         |
| `kg:task:delete`   | soft delete                                                                | `{id}`                                                          | —                                | tasks page                         |
| `kg:task:list`     | filter by due bucket (overdue, today, upcoming, none), record or completed | `{bucket?, record_id?, include_completed?}`                     | `Task[]`                         | Tasks page, Home, record tab       |
| `kg:task:parseDue` | natural-language date → ms (pure, local)                                   | `{text, now, tz}`                                               | `{due_at, due_has_time} \| null` | composer preview                   |

### Record page (M3, M4, M10, M11, M12)

| channel                  | does                                             | input                                            | output                                          | flow                                         |
| ------------------------ | ------------------------------------------------ | ------------------------------------------------ | ----------------------------------------------- | -------------------------------------------- |
| `kg:timeline:get`        | merged, time-ordered events for a record         | `{entity_id, kinds?, before_cursor?, limit≤100}` | `{events, next_cursor}`                         | record Activity tab                          |
| `kg:history:field`       | value history for one field (builtin or `attr:`) | `{entity_id, field}`                             | `FieldChange[]`                                 | right-click a cell → "History" (Story 74-10) |
| `kg:interaction:summary` | first, last and next interaction                 | `{entity_id}`                                    | `{first_at, last_at, last_type, next_meeting?}` | record header, columns                       |
| `kg:strength:get`        | score, band, components                          | `{contact_id}`                                   | score or null                                   | record header, column, filter                |
| `kg:strength:recompute`  | recompute one contact now                        | `{contact_id}`                                   | score                                           | after manual "log interaction"               |

The preview panel (M10) adds no channel. It reuses `kg:entity:get`, `kg:interaction:summary`, `kg:timeline:get` (limit 5) and `kg:task:list` (by record).

The timeline merges these sources, each in the same sort key `(occurred_at DESC, kind, id)`:

- `contact_interactions` (email or calendar)
- Meetings via `participated_in`
- Notes via `has_note`
- `field_update` observations
- `merge_history`
- `in_list` relation create and delete
- Task create and complete

The cursor is the last key. Each source query is index-backed and limited to `limit`, then the results are merged in memory. Kinds can be toggled, as in Attio's View settings.

**Webhooks in / out:** none. **Agent Surface:** † rows become `propose-set-attribute`, `propose-add-to-list` and `propose-create-task`. Accepted proposals follow AD-24.

**Jobs (AD-19 domain schedulers):**

- `TaskReminderScheduler`: on boot and on every task write it arms the next `reminder_at` (a single `setTimeout`, re-armed after each fire or write). It fires an Electron `Notification` plus an Activity Center item. Missed reminders while the app was closed fire once on boot, collapsed into one "N tasks overdue" notification.
- `RelationshipScoreScheduler`: a nightly full pass at about 03:00 local, or 10 minutes after boot if the last pass is more than 24 h old. It also recomputes one contact, debounced by 30 s, after a `contact_interactions` insert for that contact. Its batch size is 500 per tick, yielding between ticks, so the writer is never blocked (in the spirit of AD-14).

## Score formula (M12, versioned in `components.version`)

```
recency   = exp(-days_since_last / 45)                          (0..1)
frequency = min(1, log1p(interactions_12m) / log1p(40))         (0..1)
mix       = 0.15 if both email and calendar interactions in 12m else 0
coattend  = existing coAttendanceScoring, normalised            (0..1)
score     = round(100 * clamp(0.5*recency + 0.3*frequency + 0.2*coattend + mix, 0, 1))
band      = strong >= 70, good >= 45, weak >= 20, cold > 0, none = no interactions
```

Every component is stored, so the UI can say why ("last met 3 days ago, 14 interactions this year"). Attio doesn't document its levels.

## The parts that bite

- **Time zones and DST.** Instants are stored as UTC ms. Date-only fields (attribute `date`, task due without a time) are `YYYY-MM-DD` and never converted. `in_last_days` and `in_next_days` are computed against **local** midnight using the OS time zone, at query time. Reminders re-arm after a time-zone change (`powerMonitor` resume plus a timezone check).
- **Idempotency.** `kg:list:entry:add` relies on the partial unique index, so a second add is a no-op that reports `already_present`. Value writes compare against the current value after codec normalisation, so re-sending the same value emits no observation. Imports set `set_by='import:<id>'`, so one import's writes can be found again.
- **Races.** The single writer serialises everything (AD-2). The renderer race is a kanban drag landing while a `kg:change` refetch is in flight. Fix: the board applies the move optimistically, keyed by entity id, and the refetch reconciles. It doesn't let the refetch overwrite a pending move, but it never gates the refetch either (AD-16).
- **Property writers with mixed merge semantics.** This is why values live in a satellite (ADR-0047). **Still check:** the merge path, delete-impact counts, export, and `contact_list_cache` triggers must all learn about `entity_attribute_values`, or merges will drop custom values silently. This needs a test per writer.
- **Filter performance.** A view with N attribute clauses becomes N `EXISTS` subqueries on `idx_eav_attr_*`. OR across attributes can defeat the index (see the `sqlite-or-across-columns-defeats-index` memory). Budget: 10k contacts, a five-clause filter, p95 ≤ 150 ms, measured in a `node-db` integration test. If that fails, add a per-view materialised id set, not denormalised columns.
- **`status_was`** is the only operator that reads observations. It is capped to status attributes and uses the new `(entity_id, observation_type, observed_at)` index.
- **Observation growth.** Every value write adds a row. That is Epic 40.4's guard (`kg:system:storageStats`, ≤ 10% of the DB). Bulk set on 1000 records adds 1000 rows, which is acceptable. Import of custom columns writes history too, and that's intended.
- **Archive, not delete.** Hard-deleting an attribute cascades its values and orphans its history (`field_update` rows keep the id). The UI only archives. Deleting is a settings "danger zone" action that warns, and history rows render as "(deleted field)".
- **Search.** Custom `text` values are not in FTS5 in this cut. Adding them means touching the FTS sync triggers, which must stay symmetric (memory). Deferred to a should row.
- **Internal observation types.** `field_update` is user-facing history, so it **is** counted. Nothing here adds an internal-state observation type, so the ADR-0044 exclusion rule doesn't apply.
- **Graph noise.** `List` and `Task` entities and `in_list`/`task_for` relations must be excluded from Sigma network views, path finding, dedup candidate generation and global search. Add them to the existing attribute-relation skip set (see the `network-traversal-skip-attribute-relations` memory).
- **MCP/agents.** Agents can propose but never write directly (AD-23). Delete channels are not on the surface.
- **GDPR deletion.** A record delete cascades `entity_attribute_values` and `relationship_scores` through the foreign key. Its `field_update` observations cascade through `observations.entity_id`. Export (`ExportService`) must include custom values and list memberships, or "export my data" is incomplete.
- **Offline.** Not an issue: everything is local.

## Build order

Screen IDs refer to the Attio recon (`S..`). PersonalFLOW screens are named.

1. **Vertical slice: custom field to filter to saved view on Contacts.** (M1, M2 subset, M3, M7, M8 subset)
   - Screens: S21 create-attribute modal (types text, number, select, date only), PersonalFLOW contacts table (S09-like column), S08-like save bar.
   - Tables: `attribute_definitions`, `attribute_options`, `entity_attribute_values`, `saved_views`, plus the observations index.
   - Routes: `kg:attribute:{list,create,option:upsert}`, `kg:attribute:value:set`, `kg:records:query`, `kg:view:{list,create,update}`, `kg:history:field`.
   - Done when: you create a "Tier" select, set it on a contact, see its history, filter the table on `Tier = A`, save the view, restart the app, and the view is still there.
   - Proves: the codec, the fail-closed compiler, the history contract, and the merge carry-over (one test).
2. **Must-haves by area.**
   1. **Typed fields, complete.** Remaining field types, required flag, archive, bulk set; company attributes. Screens: S20, S21, bulk toolbar. (M1, M2)
   2. **Lists.** List entity, `in_list`, list-scoped attributes, list table view, record Lists section, "Add to list" (`e`). Screens: S17, S18, S19, S12 Lists section. (M5)
   3. **Kanban.** Status attribute with options, target duration and terminal flag; board with drag, time-in-stage and per-column counts. Screens: S10. Routes: `kg:view:kanban`, `kg:attribute:value:set`. (M6)
   4. **Filter builder, complete.** Nested groups, all operators, `status_was`, `in_list`, tag. Screen: S08 filter builder. (M8)
   5. **Interactions and strength.** `first_interaction_at` backfill (with an idempotency seal), next meeting, `relationship_scores` and its scheduler; columns, filters and header chip. Screens: S12 header, S09 columns. (M11, M12; closes Stories 11-2 and 55.2's missing consumer)
   6. **Timeline.** `RecordTimelineService` and the Activity tab with kind toggles. Screen: S14. (M4; closes Stories 11-3 and 11-1)
   7. **Built-in field history.** Land Epic 40.2 (`writeEntityWithAudit`) so built-in fields join the same history reader. Screen: S12 cell history popover. (M3 complete; Story 74-10)
   8. **Tasks.** Entity and relation, `t` quick-create with date parser, Tasks page, record Tasks tab, Home "due" card, reminder scheduler. Screens: S36, S04 (PersonalFLOW Dashboard). (M9)
   9. **Preview panel.** Hover row or card → side panel with previous/next. Screen: S11. (M10)
3. **Should-haves** in `features.csv` order:
   - column calculations and lookup columns
   - range copy-paste bulk edit
   - configurable record page
   - custom object types (a third `entity_type` value, with dedup excluded)
   - relationship attributes
   - validation rules
   - templates
   - formula attributes
   - AI attributes on the local LLM
   - funnel and time-in-stage reports (cheap once lists and history exist)
   - FTS over custom text
4. **Fixes from replica-entrepreneur:** pending; that skill hasn't run yet.

## Open questions for review

1. **Duplicate list entries.** This design forbids the same record twice in one list (Attio allows it). Do you need repeat deals per company? If so, an entry becomes an entity, not a relation.
2. **Should status be allowed on entity attributes?** That would give a pipeline without a list. This draft says no and keeps stages on lists, as Attio does. That keeps one kanban scope.
3. **Kanban drag library.** `package.json` has no drag-and-drop library and no date library (checked 2026-10-17). Either approve adding `@dnd-kit/core`, which handles accessible keyboard dragging, or accept a hand-rolled pointer-events board with a "Move to…" menu for keyboard users.
4. **ADRs.** Both are drafted and need acceptance before the slice:
   - [ADR-0047](../docs/05-implementation/adr/0047-custom-attribute-values-live-in-a-typed-satellite-not-entity-properties.md): custom values live in a typed satellite.
   - [ADR-0048](../docs/05-implementation/adr/0048-field-update-observations-are-the-single-value-history.md): `field_update` observations are the single value history. Accepting it means amending Epic 40.2 to add `source` and `list_id` inside `data` and to use the composite index.
