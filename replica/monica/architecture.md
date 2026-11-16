# Architecture: PersonalFLOW people layer (Monica's must-have features, rebuilt on the knowledge graph)

Input: `replica/monica/recon.md` and the 9 `must` rows of `replica/monica/features.csv`.
Date: 2026-10-19. Status: **design draft**. Nothing here is built yet.

This document is not a separate app. It adds what Monica gets right about _people_ to PersonalFLOW: partial dates with reminders, a real personal-relationship vocabulary with history, and the contact-sync rules Monica breaks. The base is what PersonalFLOW already has. It is the sibling of `replica/attio/architecture.md` (typed records) and `replica/spark/architecture.md` (sender screening).

**The headline finding is that sync is already the strong side.** PersonalFLOW has a provider-agnostic `SyncEngine` with a decision table (`src/services/kg/sync/`), one `SyncConnector` per delta stream, `sync_status` (per-ident versions, content hashes, tombstones), `sync_conflicts` (base/local/remote payloads, three-way), `sync_cursors`, and `contact_source_records` keyed `UNIQUE(source, remote_id)` with the raw `payload`. ADR-0043 gates every remote write, and ADR-0045 holds an empty full resync. That design already avoids Monica's sync bugs: one remote identity per contact, local-wins on 412, capabilities cached forever, and position-matched multi-values.

The real gaps are on the **people side**:

- `RelationType` (`src/services/kg/RelationshipService.types.ts:12`) has **no person-to-person personal types**: no family, partner or friend, only `related_to`.
- Birthdays exist only as an imported property, with no partial-date model and no reminders.
- There is **no Google Contacts connector**. Gmail is scanned, but neither the People API nor CardDAV is used.

Hard constraints from the architecture spine (`_bmad-output/planning-artifacts/architecture.md`):

- **AD-1.** The graph is the system of record. New state goes in entity properties, relations, observations or migration-backed **satellites**.
- **AD-15.** Relation types are a closed union. This design adds exactly **one** type, `personal_relation`, in a reviewed change. Its _kinds_ are data.
- **AD-16 and AD-28.** Every mutation emits `kg:change` through the `GraphChangePort`. That includes satellite writes, which go through their service, never through raw SQL from a handler.
- **AD-17.** Migrations own the schema. The SQL below is a draft. It ships as files in `src/database/migrations/`; there is deliberately no `replica/monica/schema.sql`, the same as the attio and spark siblings.
- **AD-4, AD-5, AD-6.** IPC is factory-registered and Zod-validated, uses snake_case behind the bridge and camelCase in React, and returns `ServiceResult`.
- **ADR-0046.** Single-user by construction. Monica's vaults, per-user channels and permissions are not rebuilt. No owner columns, no row-level security.
- **ADR-0049 (Story 40.2).** Entity property writes go through one audit choke point, `writeEntityWithAudit` (`src/services/kg/audit/EntityAuditWriter.ts`). The satellites below are not entity properties. Each one gets a single owning service that emits `kg:change` and writes its own `field_update` history with `ObservationRepository.appendFieldUpdate`, as ADR-0047 custom attributes do.
- **Clean room.** Monica is AGPL-3.0. Nothing below is derived from its code beyond concepts listed in the recon.

> **Corrected 2026-10-19 against the code.** Writing the milestone 1 spec found 15 places where this draft disagreed with the code. They are listed with evidence in `spec-89-1-birthdays-end-to-end.md` § Architecture corrections (commit `22c2d2617`, branch `claude/elastic-shamir-142981`). The main ones are folded in below, marked C1–C15:
>
> - C1: the scheduler ADR was cited as "ADR-0050", a number three uncommitted drafts shared. It is now **ADR-0058**: `TaskReminderScheduler` (PR #989, merged), task-only, governed by **AD-19**.
> - C2: the audit choke point is `writeEntityWithAudit`. Its record is ADR-0049, uncommitted at the time of this correction and committed since; ADR-0048 fixes the `field_update` observation shape.
> - C3–C5: there is no `birthday` entity property; Apple birthdays live in `contact_source_records.payload`.
> - C6: merge re-homing is `rehomeDuplicates`, not a `MergeOperationsService` list.
> - C7, C8: missed-fire collapse and time-zone detection were redesigned.
> - C9: the bridge is snake_case.
> - C10: reminder rules key on `(entity_id, kind)`.
> - C11: no soft delete on `entity_dates`.
> - C12, C14: en/fr only, with the main-process message catalog from #989.
> - C13: DW-217 collided with `dev`, so the entry is now DW-286.
> - C15: the home view is `pages/Dashboard.tsx`, which #990 also touches.
>
> Where this document and the spec still differ, **the spec wins**.

## Must rows covered

| #   | must row (features.csv)                                | where it lands                                                                                                                               | already there?                                                                        |
| --- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| M1  | Partial dates (day / month / year each optional)       | `entity_dates` satellite + `PartialDate` Zod type shared by renderer and services                                                            | no (birthday is a plain property)                                                     |
| M2  | Important-date reminders on month+day                  | `date_reminder_rules` satellite + a `dates` domain on the reminder scheduler from PR #989 (AD-19)                                            | scheduler yes (tasks), dates no                                                       |
| M3  | Forward + reverse labels on one stored edge            | new relation type `personal_relation` + `relationship_kinds` vocabulary (with `reverse_key`)                                                 | no                                                                                    |
| M4  | Relationship history with unknown dates                | edge properties `status`, `started_on` and `ended_on` (`PartialDate`); ending ≠ deleting                                                     | partial (`valid_from`/`valid_to` exist but `valid_from` is creation-only system time) |
| M5  | Several concurrent relationships between two people    | one edge per kind; a unique index on the _current_ edge per (from, to, kind)                                                                 | no                                                                                    |
| M6  | Per-account link table (account + remote id + version) | **exists**: `contact_source_records` + `sync_status`. Add the account to the `source` grammar and a **Google People connector**              | link table yes; Google no                                                             |
| M7  | Never derive deletes from absence                      | **exists**: ADR-0045 + StorageEmpty rail. New connectors must implement `isFullResync` and `confirmsGenuineEmpty` conservatively             | yes                                                                                   |
| M8  | No silent clobber on conflict                          | **exists**: `sync_conflicts` + `ConflictResolutionPolicy`. New connectors map etag/412 failures to conflicts and never retry unconditionally | yes (Apple, Outlook)                                                                  |
| M9  | Raw provider payload kept for round-trip               | **exists**: `contact_source_records.payload`. New rule: `upload()` patches only _owned fields_ onto the last remote payload                  | payload yes; owned-field rule unverified per connector                                |

## Stack

Unchanged. Electron main + React renderer, SQLite through `IDatabaseAccess`, services behind facades, factory IPC handlers, plugins under `src/plugins/**` that receive host capabilities via `PluginContext`. The new pieces:

| piece                                     | layer                                                   | why                                                                                                   |
| ----------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `PartialDate` type + codec                | `src/shared/validation/field/` (a `Field<PartialDate>`) | one validator for the renderer and main; it fits the existing `Field<T>` / `FieldResult` shape        |
| `EntityDateService`                       | `src/services/kg/dates/`                                | the only writer of `entity_dates`; emits `kg:change`                                                  |
| `DateReminderScheduler` domain            | registers with the #989 reminder scheduler (AD-19)      | one timer, persisted watermark, catch-up after sleep; no second timer system                          |
| `PersonalRelationService`                 | `src/services/kg/relationships/`                        | owns `personal_relation` edges and the kinds vocabulary; resolves the reverse label on read           |
| `google-contacts` plugin                  | `src/plugins/google-contacts/` (`SyncConnector`)        | People API with OAuth through `oauth-core`; slots into `SyncEngine` like Apple and Outlook            |
| `carddav` plugin (could, later milestone) | `src/plugins/carddav/` (`SyncConnector`)                | Fastmail / Nextcloud / iCloud-without-Contacts.app. RFC 6764 discovery, app password in `safeStorage` |

## Schema

New satellites: 3 (`entity_dates`, `date_reminder_rules`, `relationship_kinds`). New relation type: 1 (`personal_relation`). No change to `entities`, `relations` or the sync tables beyond one generated column and two indexes on `relations`. Access rules: none beyond the single writer (ADR-0046) and Zod at the IPC boundary.

### Why dates are a satellite and not an entity property

- **Indexing.** "Upcoming in the next 14 days, across all people" needs an index on `(month, day)`. A JSON property can't use one without a generated column per date slot, and a person can have many dates.
- **Provenance per value.** Apple, Google and the user can each assert a birthday. They must stay separate rows so a disagreement can be shown and kept, not overwritten (the same reason `sync_conflicts` keeps both payloads).
- **Partial values.** ISO date strings can't express "12 March, year unknown" without padding. The padding trap is already in memory (partial-date-boundary-pad). Three nullable integers can.
- **Cost.** It does not go through the `writeEntityWithAudit` choke point (ADR-0048), so `EntityDateService` must emit its own `kg:change` and write `field_update` rows itself (field `date:<kind>`, like `attr:<id>`). This is the same trade-off `replica/attio` made for `entity_attribute_values`.

### Draft DDL (SQLite; ships as migrations)

```sql
-- M1: one row per (entity, kind, source) assertion. Day/month/year are each optional.
CREATE TABLE entity_dates (
  id                TEXT PRIMARY KEY,
  entity_id         TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  kind              TEXT NOT NULL
                      CHECK (kind IN ('birthday', 'anniversary', 'deceased', 'custom')),
  label             TEXT,                         -- required when kind = 'custom'; built-ins label via i18n
  day               INTEGER CHECK (day BETWEEN 1 AND 31),
  month             INTEGER CHECK (month BETWEEN 1 AND 12),
  year              INTEGER CHECK (year BETWEEN 1 AND 9999),
  related_entity_id TEXT REFERENCES entities(id) ON DELETE SET NULL,  -- e.g. anniversary → partner
  source            TEXT NOT NULL,                -- 'user' or a sync source id ('apple:…', 'google:…')
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL,
  CHECK (month IS NOT NULL OR year IS NOT NULL),  -- something must be known
  CHECK (day IS NULL OR month IS NOT NULL),       -- a day without a month is meaningless
  CHECK (kind <> 'custom' OR label IS NOT NULL)
);
CREATE INDEX idx_entity_dates_entity    ON entity_dates (entity_id);
CREATE INDEX idx_entity_dates_month_day ON entity_dates (month, day);
-- one assertion per built-in kind per source; custom dates may repeat
CREATE UNIQUE INDEX uq_entity_dates_kind_source
  ON entity_dates (entity_id, kind, source)
  WHERE kind <> 'custom';
-- No soft delete (C11): like entity_attribute_values, a delete removes the row and the
-- history lives in a field_update observation with new_value = null.
```

The day-versus-month check (30 Feb) is done in the `PartialDate` Zod refinement, not SQL. 29 Feb is valid and handled by the scheduler (below).

```sql
-- M2: reminder rules on a date. next_fire_at is materialised (borrowed from Monica's
-- contact_reminder_scheduled) so the scheduler reads one indexed column.
CREATE TABLE date_reminder_rules (
  id              TEXT PRIMARY KEY,
  entity_id       TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  kind            TEXT NOT NULL,                  -- fires from the RESOLVED date of this kind (C10),
                                                  -- so Apple + user both asserting a birthday fire once
  entity_date_id  TEXT REFERENCES entity_dates(id) ON DELETE CASCADE,  -- custom dates only, later
  origin          TEXT NOT NULL DEFAULT 'user' CHECK (origin IN ('default', 'user')),
  lead_days       INTEGER NOT NULL DEFAULT 0 CHECK (lead_days BETWEEN 0 AND 60),
  local_time      TEXT NOT NULL DEFAULT '09:00'
                    CHECK (local_time GLOB '[0-2][0-9]:[0-5][0-9]'),
  enabled         INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  next_fire_at    INTEGER,                        -- UTC epoch ms; NULL when the date has no month
  last_fired_at   INTEGER,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  UNIQUE (entity_id, kind, lead_days)
);
CREATE INDEX idx_date_reminder_rules_next
  ON date_reminder_rules (next_fire_at) WHERE enabled = 1 AND next_fire_at IS NOT NULL;
```

```sql
-- M3: the personal-relationship vocabulary. Kinds are data; the relation type is fixed.
CREATE TABLE relationship_kinds (
  key          TEXT PRIMARY KEY,                  -- 'parent', 'child', 'sibling', 'partner', 'spouse', 'friend',
                                                  -- 'colleague', 'mentor', 'mentee', … or 'custom:<uuid>'
  category     TEXT NOT NULL
                 CHECK (category IN ('family', 'partner', 'social', 'work', 'other')),
  reverse_key  TEXT REFERENCES relationship_kinds(key) ON DELETE RESTRICT,  -- NULL = symmetric
  label_key    TEXT,                              -- i18n key for built-ins (gendered via i18next context)
  custom_label TEXT,                              -- user-defined kinds
  is_builtin   INTEGER NOT NULL DEFAULT 0 CHECK (is_builtin IN (0, 1)),
  position     INTEGER NOT NULL DEFAULT 0,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  CHECK (label_key IS NOT NULL OR custom_label IS NOT NULL)
);
```

Seeded built-ins are stored as **translation keys only** (Monica's good idea), so they follow the UI locale until the user renames them. `parent ↔ child`, `mentor ↔ mentee`, `grandparent ↔ grandchild` are pairs. `sibling`, `partner`, `spouse`, `friend` and `colleague` are symmetric (`reverse_key` NULL).

```sql
-- M5: at most one CURRENT edge per (from, to, kind). Former edges of the same kind may repeat
-- (married, divorced, remarried). Generated columns MUST be VIRTUAL on ALTER (memory:
-- sqlite-add-generated-column-must-be-virtual).
ALTER TABLE relations ADD COLUMN personal_kind TEXT
  GENERATED ALWAYS AS (json_extract(properties, '$.kind')) VIRTUAL;
ALTER TABLE relations ADD COLUMN personal_status TEXT
  GENERATED ALWAYS AS (json_extract(properties, '$.status')) VIRTUAL;
CREATE UNIQUE INDEX uq_relations_personal_current
  ON relations (from_entity_id, to_entity_id, personal_kind)
  WHERE relation_type = 'personal_relation'
    AND personal_status = 'current'
    AND deleted_at IS NULL AND is_current = 1;
CREATE INDEX idx_relations_personal_to
  ON relations (to_entity_id, personal_kind)
  WHERE relation_type = 'personal_relation' AND deleted_at IS NULL AND is_current = 1;
```

The unique index gates relation creation. Per memory (unique-active-index-gates-relation-create), the create path must catch the constraint and return a typed "already exists" `ServiceResult`, not a 500.

### Graph shapes (no DDL)

**`personal_relation` edge** (`relations.properties`, validated by a Zod schema at the service boundary):

```
kind        relationship_kinds.key                      required
status      'current' | 'former'                        required, default 'current'
started_on  PartialDate | null                          user-asserted; NOT valid_from
ended_on    PartialDate | null                          only when status = 'former'
context     string | null (≤ 200)                       "how we know each other": school, team, building…
origin      'stated' | 'imported'                       inferred edges are never stored (see below)
import_ref  { source, label } | null                    when origin = 'imported' (Apple relatedNames, Google relations)
```

- **Direction carries meaning.** `from` is the subject: from=Rachel, to=Emma, kind=`parent` reads "Rachel is Emma's parent". The reverse label is resolved on read: if the viewer is `to`, show `reverse_key ?? kind`. One row per fact, as in Monica.
- **`valid_from` / `valid_to` stay system time.** Per memory (valid-from-is-creation-only), they record when PersonalFLOW learned the fact. `started_on` / `ended_on` are the user's partial knowledge of the real world. Keeping the two clocks separate is the main fix over Monica v5, and it's what Monica's own v3 post asks for.
- **Ending is not deleting.** Partner → ex-partner means setting the old edge to `status = 'former'` with an optional `ended_on`, and optionally creating a new edge (`friend`). History stays queryable, and soft delete is only for mistakes.
- **Inference is computed, never stored.** "Ross is Monica's brother and Ben is Ross's son, so Monica is Ben's aunt" appears in the UI as a muted "inferred" chip with its derivation path. It has a single action, "make it a stated relationship", which creates a real edge. This follows the v3 post's warning that every inference is another chance to be wrong, and keeps stated facts clean.
- **Gendered and locale-specific labels.** `label_key` resolves with i18next `context` using the _target's_ gender property when known (`relationship.parent_female` → "mother"). Locale chains such as Swedish _mormor_ (mother's mother) are a **could**: a two-hop label table keyed by locale. Not in this design.
- **"Me" (decided 2026-10-19).** The user's own node is the `User` entity behind settings (`src/services/kg/UserService.ts`, `useUserProfile`). "My mother" is a `personal_relation` edge between the `User` entity and a Person entity, never a duplicate self-Person. Every read that resolves labels from the viewer's side treats the `User` entity as a valid endpoint. The relationships UI on the profile/settings page and on each person page shows the same edge from its own side.

**Imported relation names.** Apple `CNContact.contactRelations` and Google `relations[]` carry a _name string_, not a contact. They are stored on the person as an observation (`related_names: [{label, name, source}]`) and surfaced as a **link suggestion**: "Apple says Anna is Marc's spouse. Link to Anna Keller?" Accepting creates `personal_relation` with `origin = 'imported'`. Placeholder Person entities are never created from a bare name, because that is how junk duplicates are born. Apple `contactRelations` is not imported today (no hits in `native/mac` or `src/plugins/apple-contacts`).

### Date resolution across sources (M1)

- **Display.** For the built-in kinds, a `user` row always wins. Otherwise the most specific row wins (full date > month+day > year-only); ties go to the most recently updated. When two sources disagree on the same component (Apple says 12 March, Google says 21 March), the person page shows a small "sources disagree" marker that opens both values. Nothing is auto-merged.
- **Backfill (corrected, C3–C5).** There is **no live `birthday` entity property**. Apple birthdays only reach `contact_source_records.payload.birthday`; the sole property writer (`AppleContactsImportSync.mapAppleContact`) is test-only. The backfill reads live `contact_source_records` rows and sets `entity_dates.source` = the record's `source` column. The Swift helper emits ISO full dates, so a year-less birthday most likely arrives as `0001-MM-DD` (unverified); years `1` and `1604` (Apple's vCard "year omitted" sentinel) map to NULL. No derived mirror and no later drop: there is nothing to mirror.

### Reminder computation (M2)

`next_fire_at` = the next occurrence of (month, day) in the **user's current timezone** at `local_time`, minus `lead_days`, converted to UTC.

- **Year unknown.** The reminder still fires; the text omits the age.
- **Month unknown** (year only). No reminder: `next_fire_at` stays NULL, and the UI says why.
- **29 Feb in a non-leap year.** Fires on 28 Feb (decided 2026-10-19).
- **After firing.** Recompute from the fired occurrence + 1 year, so a missed run cannot loop.
- **Missed while the app was closed or asleep (corrected, C7).** After a fire, `next_fire_at` = the first occurrence whose fire instant is after _now_, which collapses missed years per rule by construction. Rules due in the same cycle are grouped into one notification. Fires more than 7 days late are skipped silently (spec Q3).
- **Timezone change (corrected, C8).** Electron has no time-zone-change event. The scheduler compares the `Intl` zone at start, resume, rearm and timer expiry, then recomputes every enabled rule. The OS zone is authoritative; `User.timezone` defaults to `'UTC'` and is not read.

## Sync (M6–M9): what new connectors must do

The engine is done. These rules are the **connector contract checklist**. Each one is a direct lesson from Monica's code and each gets a contract test against the existing fixtures (`tests/unit/services/kg/sync/contract/resync-first.contract.test.ts`, `fixtures/Fake*Connector.ts`).

1. **Source and connector are two columns with two jobs** (Story 54.0, done, #904; `specs/012-sync-source-scoping/spec.md`). Monica stores one remote identity on the contact row and loses multi-account. PersonalFLOW keys `contact_source_records` and `sync_status` by `source`, so two Google accounts are two sources by construction.
   - **`source`** is opaque TEXT, chosen by the connector: "which delta stream owns this ident". The grammar is `<connector>` for single-account providers (`apple`) and `<connector>:<accountId>` for multi-account ones. Outlook uses `outlook:<Graph user id>` (`OutlookSyncRunner.ts:224`), with all folders flattened into one stream. Add a third segment (`:<folderId>`) **only** when one delta stream covers less than the account, otherwise `isFullResync()` sweeps idents the stream never owned.
   - **`connector`** is the closed vouching union that feeds survivorship (`connectorToSource` → `MergeSource` → `DEFAULT_SOURCE_PRIORITY` in `candidateOrdering.ts`). It must never carry an account id, because a failed priority lookup silently demotes the candidate (memory: survivorship-priority-key-shape-silent-demote).
   - **For Google this means** `source = 'google_contacts:<Google account sub>'`, one stream per account (People `connections.list` covers all of "My Contacts"). Other Contacts are a separate, read-only `source = 'google_other:<sub>'`. A new **`'google_contacts'` value** is added to `MergeSource` and `VALID_MERGE_SOURCES` (`src/types/merge-source.ts`), mapped in `connectorToSource`, and ranked in `DEFAULT_SOURCE_PRIORITY` **after `outlook`, before `linkedin`** (another user-curated address book). This follows the precedent Story 54.2 set for Outlook. Other Contacts rank as `gmail` (auto-harvested).
   - "Phase 1 of 2" in the 54.0 migration header referred to its two PRs. They shipped as one PR, so no phase 2 is pending.
2. **`ident` is the provider's stable id, never the URL.** Google `resourceName` (`people/c…`). CardDAV vCard `UID`, with the href kept as `remoteRef`, because Google and iCloud filenames differ from UIDs (Monica's mapping bug).
3. **Full resync is explicit.** An expired or invalid token restarts from empty and returns `isFullResync() = true`. Google: `FAILED_PRECONDITION` "sync token expired" (tokens last about 7 days). CardDAV: a `valid-sync-token` precondition error. A transport error is **not** "no changes" (Monica's REPORT-error path).
4. **`confirmsGenuineEmpty` (ADR-0045)** returns true only on positive proof: Google `totalItems == 0` on a completed full listing; CardDAV a successful depth-1 PROPFIND that returns the collection itself and zero children. Anything else holds.
5. **Writes are conditional, and a precondition failure is a conflict.** Google `people.updateContact` with the stored `etag`. CardDAV `PUT` with `If-Match` (update) or `If-None-Match: *` (create). On mismatch the connector raises the engine's conflict path, which lands in `sync_conflicts` with the base payload. **Never** retry without the precondition: that is Monica's silent local-wins.
6. **Owned fields only.** `upload()` reads the last remote payload from `contact_source_records.payload`, patches only the fields PersonalFLOW owns for that provider, and sends it back (Google `updatePersonFields` names exactly the owned masks). Unknown and unowned fields round-trip untouched. Multi-valued fields (emails, phones, addresses) are matched by **normalised value** (lower-case email, E.164 phone), never by position.
7. **`canWriteRemote()` per call (ADR-0043).** Google: the write scope is granted **and** the user turned on write-back for that account. Otherwise defer, don't fail. Capabilities are **re-probed** on each run's first request and on any 4xx, never cached forever.
8. **No payloads in logs.** Log idents, counts and status codes only (memory: pii-log-regex-by-substring).
9. **Backoff.** 429 / `RESOURCE_EXHAUSTED` / 503 means honour `Retry-After` and use exponential backoff with jitter. The run ends as "partial", not "failed", and the cursor is not advanced past unprocessed pages.

### Google People connector (M6), concretely

| engine call       | People API                                                                                                                                                                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `listChanges`     | `people.connections.list` (`personFields` = names, emailAddresses, phoneNumbers, birthdays, relations, organizations, addresses, urls, biographies, memberships, metadata; `requestSyncToken`, `syncToken`) paged. `metadata.deleted` → `deleted` event |
| `getNewToken`     | `nextSyncToken` from the last page                                                                                                                                                                                                                      |
| `isFullResync`    | true when the run started without a token or restarted after an expired token                                                                                                                                                                           |
| `upload` (update) | `people.updateContact` with `etag` + `updatePersonFields` = owned masks                                                                                                                                                                                 |
| `upload` (create) | `people.createContact`                                                                                                                                                                                                                                  |
| `deleteRemote`    | `people.deleteContact`, gated by `canWriteRemote` and by a user setting that defaults to **off** for deletes                                                                                                                                            |
| birthdays         | `birthdays[].date` already has nullable year/month/day, so it maps 1:1 onto `entity_dates` (source = this connector)                                                                                                                                    |
| relations         | `relations[]` (person name + type) → `related_names` observation → link suggestion                                                                                                                                                                      |
| other contacts    | `otherContacts.list` (auto-saved from Gmail) is a **separate, read-only source**: it feeds suggestions and is never written                                                                                                                             |

OAuth is the existing `oauth-core` PKCE loopback flow with a Google provider entry. Scopes are `contacts.readonly` first and `contacts` when the user enables write-back. Consent goes through the existing consent gate (memory: credential-presence-is-not-consent).

## API

Channel names follow the existing `kg:*` families (`kg:relation:*`, `kg:sync:conflict:resolve`). Final names are fixed per story. All handlers are factory-registered, Zod-validated and return `ServiceResult`.

### Dates and reminders (M1, M2)

| channel                         | does                                                | input (snake_case over the bridge, C9)                              | output                                 | flow     |
| ------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------- | -------------------------------------- | -------- |
| `kg:date:list`                  | dates of one entity with the resolved display value | `{ entityId }`                                                      | `{ dates[], resolved: { birthday… } }` | F03      |
| `kg:date:upsert`                | create or edit a user-asserted date                 | `{ entityId, kind, label?, day?, month?, year?, relatedEntityId? }` | `EntityDate`                           | F03      |
| `kg:date:delete`                | soft-delete a user date (synced rows are read-only) | `{ id }`                                                            | `void`                                 | F03      |
| `kg:date:upcoming`              | dates in the next N days across all people          | `{ days ≤ 60, kinds? }`                                             | `UpcomingDate[]`                       | F03, S04 |
| `kg:date-reminder:set`          | add or replace a rule on a date                     | `{ entityDateId, leadDays, localTime, enabled }`                    | `DateReminderRule`                     | F03      |
| `kg:date-reminder:defaults:set` | "remind me of every birthday N days before"         | `{ kind, leadDays, localTime, enabled }`                            | `{ rulesTouched }`                     | F03      |

### Personal relationships (M3, M4, M5)

| channel                                  | does                                                                     | input                                                      | output                                 | flow |
| ---------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------- | -------------------------------------- | ---- |
| `kg:relationship-kind:list`              | vocabulary grouped by category, labels resolved for the locale           | `{}`                                                       | `RelationshipKind[]`                   | F02  |
| `kg:relationship-kind:upsert`            | add or rename a custom kind; set its reverse                             | `{ key?, category, customLabel, reverseKey? }`             | `RelationshipKind`                     | F02  |
| `kg:personal-relation:create`            | state a relationship                                                     | `{ fromEntityId, toEntityId, kind, startedOn?, context? }` | `PersonalRelation` or `already_exists` | F02  |
| `kg:personal-relation:end`               | mark it former (history kept)                                            | `{ id, endedOn? }`                                         | `PersonalRelation`                     | F02  |
| `kg:personal-relation:update`            | edit dates or context                                                    | `{ id, startedOn?, endedOn?, context? }`                   | `PersonalRelation`                     | F02  |
| `kg:personal-relation:for`               | all edges touching one person, labels from the viewer's side, + inferred | `{ entityId, includeFormer, includeInferred }`             | `{ stated[], inferred[] }`             | F02  |
| `kg:personal-relation:suggestions`       | imported relation names awaiting a link                                  | `{ entityId? }`                                            | `RelatedNameSuggestion[]`              | F02  |
| `kg:personal-relation:accept-suggestion` | link a related name to a person                                          | `{ suggestionId, toEntityId, kind }`                       | `PersonalRelation`                     | F02  |

The existing `kg:relation:*` handlers keep rejecting `personal_relation` writes, so there's one writer per type. They can still _read_ it, which keeps graph views and traversal working.

### Google contacts (M6–M9)

| channel                               | does                                                       | input                                         | output                 |
| ------------------------------------- | ---------------------------------------------------------- | --------------------------------------------- | ---------------------- |
| `google-contacts:connect`             | OAuth (read scope) and create the integration entity       | `{}`                                          | `{ accountId, email }` |
| `google-contacts:set-write-back`      | upgrade the scope and toggle write-back per account        | `{ accountId, enabled, allowDeletes }`        | `{ scopes }`           |
| `google-contacts:disconnect`          | revoke and stop; synced data kept, sources marked detached | `{ accountId }`                               | `void`                 |
| (existing) `connector:sync`           | run now                                                    | `{ connector: 'google-contacts', accountId }` | `SyncRunSummary`       |
| (existing) `kg:sync:conflict:resolve` | resolve a conflict                                         | unchanged                                     | unchanged              |

**Background jobs.**

| job                      | schedule                                                                                                 | does                                                                      |
| ------------------------ | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `dates` scheduler domain | #989 scheduler (AD-19), one timer; wakes at `min(next_fire_at)`, on resume and on a detected zone change | fire due rules as OS notifications; recompute `next_fire_at`              |
| Google People pass       | the connector cadence used for Outlook (unverified value), plus on window focus after more than 15 min   | one `SyncEngine.run()` per source                                         |
| Related-names matcher    | after each contact sync pass                                                                             | match `related_names` to existing people by normalised name → suggestions |

**Webhooks.** None. The People API has no push, and a desktop app has nowhere to receive one.

## The parts that bite

- **Time zones and DST.** Reminders are anchored to local wall time. A DST shift moves the UTC instant, so recompute on timezone change and use the zone's rules for the target date, not today's offset.
- **29 Feb.** Fires on 28 Feb in non-leap years (decided). Pin it with a test for a leap birthday across 2027–2028.
- **Partial-date padding.** The validator pads partial dates for boundary checks (memory: partial-date-boundary-pad). The pad must never reach display or `entity_dates`.
- **Relationship direction bugs.** One stored edge means every read must know the viewer. Test every built-in pair from both sides, and the symmetric kinds from both sides.
- **Unique-index races.** Two quick "add sibling" clicks race into the partial unique index. The service catches it and returns `already_exists`.
- **Generated columns.** `ALTER TABLE … ADD COLUMN … GENERATED` must be `VIRTUAL` in SQLite (memory: sqlite-add-generated-column-must-be-virtual).
- **Temporal guards.** Every new relation query filters `is_current = 1 AND deleted_at IS NULL` (memory: temporal-query-needs-is-current-guard). "Former" lives in `status`, not in `is_current`.
- **Hidden kinds.** If any new kind appears on graph reads (memory: hidden-kind-filter-skip-merge-reads), add it per surface. `personal_relation` itself is visible.
- **Merge.** When two people merge, their `entity_dates` rows and `personal_relation` edges must transfer, and an edge that becomes a self-loop (A↔B merged into A) is dropped. Corrected (C6): there is no transfer list. Satellites are re-homed in `rehomeDuplicates` (`src/services/kg/workflows/merge/carryOverAttributeValues.ts`) inside the merge transaction; add `carryOverEntityDates` beside `carryOverAttributeValues`, keeping loser rows for undo. `MergeOperationsService.transferEntityRelations` moves relations only, and self-loops currently make `ValidationService` throw, so milestone 2 must drop them explicitly.
- **Google quotas and token expiry.** About 7-day sync tokens mean a laptop closed for a week does a full resync, which is the case ADR-0045 exists for.
- **Echo writes.** The engine compares content hashes per side, so a pulled change should not push back. Verify this with a Google fixture, as Monica gets it wrong.
- **i18n.** Every kind label, the reminder text and the "sources disagree" marker need translation keys. Gendered labels use i18next context.
- **Privacy.** Relationship data is sensitive (family, ex-partners). Nothing leaves the machine, and it is excluded from any LLM prompt unless the user includes it explicitly.

## Build order

1. **Vertical slice: birthdays end to end.**
   - `PartialDate` field type, `entity_dates` migration plus a birthday backfill, and `EntityDateService`.
   - `kg:date:list`, `kg:date:upsert` and `kg:date:upcoming`.
   - An "upcoming birthdays" panel on the home view and a dates section on the person page.
   - One `date_reminder_rules` rule firing through the reminder scheduler. That scheduler is task-only in PR #989; Story 89.1 generalises it into `ReminderScheduler` + `ReminderDomain`, so the reminder half waits for #989 (spec Q1 proposes splitting 89.1a / 89.1b).
   - Proves the satellite, scheduler and i18n path. (Recon S04, S07, S09; flow F03.)
2. **Personal relationships (M3–M5).**
   - AD-15 change adding `personal_relation`, plus the `relationship_kinds` seed.
   - Generated columns and unique index, `PersonalRelationService` and its handlers.
   - A person-page relationships section with viewer-side labels, the "former" toggle and inferred chips.
   - Merge transfer. (S07, S13; F02.)
3. **Google People connector, read-only (M6, M7, M9 read side).** First commit: the `google_contacts` `MergeSource` value + priority rank + `connectorToSource` mapping, with a survivorship test that it never ranks as `unknown`.
   - OAuth connect, `listChanges` / `isFullResync` / `confirmsGenuineEmpty`, birthdays into `entity_dates`.
   - Contract tests against the existing fixtures, plus a Google fixture with an expired token and a zero-item listing.
4. **Related-names suggestions.** Google `relations` first, then Apple `contactRelations` (a native helper field addition), then the matcher and the suggestion UI.
5. **Google write-back (M8, M9 write side).** Scope upgrade, `canWriteRemote`, owned-field patching, the etag-conflict path into `sync_conflicts`, deletes off by default.
6. **Should rows from `features.csv`.** Favorites and most-consulted (per-entity UI state), households (shared Address entity + `lives_at` with past flag; needs its own AD-15 review), life events as multi-participant event entities, quick facts (overlaps the attio typed-records design, so build them there).
7. **Could.** Generic CardDAV connector (same checklist), locale kinship chains, a read-only local CardDAV export.

## Summary

- **Stack:** the existing Electron + SQLite knowledge graph, with no new infrastructure. Two plugins are added: `google-contacts` now and `carddav` later.
- **Tables:** 3 new satellites, 1 new relation type, and 2 generated columns + 2 indexes on `relations`. Sync tables are unchanged.
- **Routes:** 17 new IPC channels plus 2 existing ones reused.
- **Riskiest parts:**
  1. relationship direction and labels read from both sides, including merge transfer;
  2. the Google connector's full resync, empty listing and etag-conflict paths;
  3. moving `birthday` from a property to `entity_dates` without a writer left behind.
- **Next:** `/replica-design` for the person-page relationships section, the dates panel and the suggestion cards, or go straight to a story for milestone 1.

## Decisions (2026-10-19, Olivier)

All seven review questions are closed.

| #   | question                     | decision                                                                                                                                                                                                                                |
| --- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Self entity                  | **Exists:** the `User` entity in settings. `personal_relation` edges attach to it directly (see Graph shapes).                                                                                                                          |
| 2   | 29 Feb                       | Fires on **28 Feb** in non-leap years.                                                                                                                                                                                                  |
| 3   | Default birthday reminders   | **Opt-in.** Offered with one click on the first upcoming-birthdays panel; no rules are created until the user accepts.                                                                                                                  |
| 4   | `colleague` personal vs work | **Accepted:** `colleague` is a personal kind ("we worked together", no hierarchy). Hierarchy stays in `reports_to` / `manages`.                                                                                                         |
| 5   | Source grammar for Google    | **Resolved by reading Story 54.0 (done):** `source = 'google_contacts:<sub>'`, new `MergeSource` `'google_contacts'` ranked after `outlook`. See Sync, rule 1. No phase 2 is pending.                                                   |
| 6   | Google deletes               | **Confirmed:** remote deletes are off by default per account and need an explicit per-account toggle, on top of `canWriteRemote`.                                                                                                       |
| 7   | Monica v3                    | **Tracked** as DW-286 in `_bmad-output/implementation-artifacts/deferred-work.md` (renumbered from DW-217, which `dev` already uses): re-read the v3 data model and relationships design when it ships (announced for the end of 2026). |
