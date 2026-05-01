---
epicNumber: 39
title: 'Visible Provenance on Merged Contacts'
status: 'draft'
dependencies: []
sourceFile: 'epics-observation-sourced.md'
---

## Epic 39: Visible Provenance on Merged Contacts

A user looking at a merged contact can see, for every field, which source the value came from and when. Pre-audit entities are clearly marked so the migration discontinuity doesn't confuse anyone.

**FRs covered:** FR-OS1, FR-OS2

### Story 39.1: Persist Field Provenance from Merge

As a PersonalFLOW maintainer,
I want `GoldenRecordBuilder` to persist the `fieldSources` and `fieldConfidence` it already computes in memory,
So that every field on a merged contact has a queryable record of where its value came from, without re-running the merge.

**Acceptance Criteria:**

**Given** a new SQLite migration `entity_field_provenance(entity_id TEXT NOT NULL, field TEXT NOT NULL, source TEXT NOT NULL, confidence REAL NOT NULL, set_at INTEGER NOT NULL, PRIMARY KEY(entity_id, field))` exists with a foreign key on `entity_id` referencing `entities(id)` ON DELETE CASCADE
**When** `npm run migration:up` is executed against a fresh dev DB
**Then** the table is created and the migration is recorded as applied

**Given** `GoldenRecordBuilder.build` runs as part of a contact merge in `EntityMergeService`
**When** the merge produces a `MergeResult` containing non-empty `fieldSources` and `fieldConfidence`
**Then** one row per field is upserted into `entity_field_provenance` keyed on `(entity_id, field)`, in the same SQL transaction as the merge's entity write, replacing any prior provenance for those fields

**Given** a field provenance row is upserted
**When** the upsert completes
**Then** `set_at` is set to `Date.now()` and `source` is one of the existing `MergeSource` literals (`apple_contacts`, `gmail`, `linkedin`, `csv`, `manual`, `import`, `api`, `sync`)

**Given** an existing entity is deleted via the standard cascade path
**When** the entity row is removed
**Then** all its `entity_field_provenance` rows are removed by the foreign key cascade

**Given** the field-provenance write fails (e.g. constraint violation)
**When** the merge transaction is committed
**Then** the entire merge transaction rolls back — no partial state where the entity is updated but provenance is missing

**Given** unit tests for the provenance persistence
**When** the test suite runs
**Then** there is at least one test for each of: single-source merge, two-source conflict where source priority decides, cascade delete cleanup, transaction rollback on provenance write failure

**Requirements covered:** FR1, NFR4

### Story 39.2: Show Source Badge in Merge Field Comparison UI

As a PersonalFLOW user reviewing a merged contact,
I want to see, for every field, which source the value came from and when it was set,
So that I can answer "why does this title say X?" without re-running the merge or guessing.

**Acceptance Criteria:**

**Given** a merged contact with `entity_field_provenance` rows for at least one field
**When** I open the contact in the Merge Field Comparison UI (`src/renderer/src/components/ContactIntelligence/components/MergeFieldComparison.tsx`)
**Then** each field with provenance shows a small source badge displaying the source name (e.g. "LinkedIn") and a tooltip on hover with the `set_at` timestamp formatted via the existing date utility

**Given** the badge component is rendered
**When** I inspect it visually
**Then** it uses existing color and typography tokens from `tailwind.css` / `globals.css` — no new design tokens are introduced

**Given** the contact provenance data is fetched
**When** the component mounts
**Then** the data is retrieved through a new IPC channel `kg:provenance:getByEntity` that follows the existing factory-pattern handler convention in `src/electron/handlers/migrated/`

**Given** the badge is keyboard-focusable and screen-reader accessible
**When** a screen reader navigates to it
**Then** the announced text matches the format `Source: {source_name}, set on {timestamp}`

**Given** the user is using i18n
**When** the badge text or tooltip is rendered
**Then** all strings use translation keys via `useTranslation()` — no hardcoded literals

**Given** integration tests for the IPC channel
**When** the test suite runs
**Then** there is a test that fetches provenance for an entity with mixed-source fields and asserts the response shape `{ field: string, source: string, confidence: number, set_at: number }[]`

**Requirements covered:** FR2, UX-DR1, NFR4

### Story 39.3: Honest Empty State for Pre-Audit Entities

As a PersonalFLOW user looking at a contact that existed before provenance shipped,
I want the UI to clearly tell me "no provenance was recorded for this contact" instead of showing a missing badge or an empty pill,
So that I don't assume something is broken or that the contact has no history.

**Acceptance Criteria:**

**Given** a contact with no rows in `entity_field_provenance` for any field
**When** I open it in the Merge Field Comparison UI
**Then** every field displays a single "Imported before provenance log" pre-audit marker using a muted/secondary visual treatment from existing tokens, instead of a per-field source badge

**Given** a contact that has provenance rows for some fields but not others
**When** I open it
**Then** fields with provenance show their source badge and fields without show the pre-audit marker — never an empty or broken pill

**Given** the pre-audit marker is rendered
**When** a screen reader navigates to it
**Then** the announced text matches `No source recorded — entity predates provenance log` via translation key

**Given** unit tests for the UI component
**When** the test suite runs
**Then** there is a test for each of: all-fields-have-provenance, no-fields-have-provenance, and mixed case

**Requirements covered:** UX-DR2, UX-DR3

---
