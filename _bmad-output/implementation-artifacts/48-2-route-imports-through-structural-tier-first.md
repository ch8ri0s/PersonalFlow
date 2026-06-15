# Story 48.2: Route Imports Through the Structural Tier First

Status: ready-for-dev

## Story

As a user importing contacts,
I want imported contacts to have their obvious relationships wired immediately from the import data,
so that my graph is connected the instant an import finishes, without waiting on AI inference.

## Acceptance Criteria

1. **AC1 — CSV import calls `StructuralRelationService` after entity creation.**
   `src/services/kg/workflows/helpers/BulkImportCSV.ts` (or the `BulkImportService` that orchestrates it) calls `StructuralRelationService.wireRelations` for each imported contact row immediately after the entity is created/upserted.
   The `source` field passed to `wireRelations` is `'csv-import'`.
   The call is synchronous in the import pipeline (no async defer) — structural wiring completes before the row is marked as processed.

2. **AC2 — LinkedIn import calls `StructuralRelationService` after entity creation.**
   The LinkedIn enrichment / contact-creation path (handler in `src/electron/handlers/migrated/linkedinHandlers.ts` or equivalent) calls `StructuralRelationService.wireRelations` after the contact entity is persisted.
   The `source` field is `'linkedin-import'`.

3. **AC3 — Apple Contacts import calls `StructuralRelationService` after entity creation.**
   The Apple Contacts sync import path calls `StructuralRelationService.wireRelations` after each contact entity is created/upserted.
   The `source` field is `'apple-contacts-import'`.

4. **AC4 — Gmail import calls `StructuralRelationService` after entity creation.**
   The Gmail contact suggestion / entity creation path calls `StructuralRelationService.wireRelations` after the entity is persisted.
   The `source` field is `'gmail-import'`.

5. **AC5 — Structural wiring is always before inference scheduling.**
   In each import pipeline, `StructuralRelationService.wireRelations` is called first. Only after it completes (or if it fails gracefully) does any inference scheduling occur. Inference scheduling must NOT block the import success response.

6. **AC6 — Import completes with structural relations wired, regardless of AI provider state.**
   A test simulates the AI/inference provider as unavailable (mocked to throw) and asserts:
   - The import still succeeds (returns success result).
   - `works_at` / `has_email` structural relations exist in the DB after the import.
   - No error is surfaced to the caller from the structural wiring failure path.

7. **AC7 — No regression on existing import behaviour.**
   Existing integration tests for CSV, LinkedIn, Apple Contacts, and Gmail import continue to pass. No new IPC channels. No change to import result shapes exposed to the renderer.

8. **AC8 — Performance: structural wiring adds no ML latency.**
   A performance assertion test (or dev-notes contract) verifies structural wiring of a 1,000-row CSV import adds no per-row network or ML calls. The assertion: `StructuralRelationService.wireRelations` completes for 1,000 rows in < 2s total on a test DB.

## Tasks / Subtasks

- [ ] Task 1: Identify exact call sites in each import pipeline (AC1–AC4)
  - [ ] 1.1: Read `src/services/kg/workflows/helpers/BulkImportCSV.ts` fully — find the point where entity create/upsert result is available per row
  - [ ] 1.2: Find the LinkedIn entity-creation call site (check `src/electron/handlers/migrated/linkedinHandlers.ts` and any workflow service it calls)
  - [ ] 1.3: Find the Apple Contacts import entity-creation path (`src/services/kg/integrations/appleContacts/` or similar)
  - [ ] 1.4: Find the Gmail import entity-creation path (`src/electron/handlers/migrated/gmailHandlers.ts` or the Gmail workflow service)

- [ ] Task 2: Wire CSV import (AC1)
  - [ ] 2.1: Inject `StructuralRelationService` into `BulkImportCSV` or the orchestrating `BulkImportService` via constructor (narrow interface — only `wireRelations` needed)
  - [ ] 2.2: Call `await structuralRelationService.wireRelations({ entityId, fields: mappedRow, source: 'csv-import', userId })` after each entity creation succeeds
  - [ ] 2.3: `fields` = the mapped CSV row object — pass all available string fields; the service only acts on keys in `STRUCTURAL_RELATION_RULES`

- [ ] Task 3: Wire LinkedIn import (AC2)
  - [ ] 3.1: Inject `StructuralRelationService` into the LinkedIn handler/service
  - [ ] 3.2: Call `wireRelations` with `source: 'linkedin-import'` and the LinkedIn profile fields after entity persist

- [ ] Task 4: Wire Apple Contacts import (AC3)
  - [ ] 4.1: Inject and call with `source: 'apple-contacts-import'`

- [ ] Task 5: Wire Gmail import (AC4)
  - [ ] 5.1: Inject and call with `source: 'gmail-import'`

- [ ] Task 6: Tests (AC6, AC7, AC8)
  - [ ] 6.1: Integration test per import source: create 1 contact with `company` + `email` → assert `works_at` and `has_email` structural relations exist with `tier: 'structural'`
  - [ ] 6.2: Degradation test: mock AI provider as unavailable → import still succeeds, structural relations present
  - [ ] 6.3: Performance test: 1,000-row CSV import → structural wiring completes in < 2s
  - [ ] 6.4: Regression: run existing import integration test suites and assert zero new failures

## Dev Notes

### Dependency on Story 48.1

This story requires Story 48.1 to be merged (i.e., `StructuralRelationService` and the `tier` column migration must be on `dev` first). Do not start implementation until `48-1` is `done` in sprint-status.

### Import Pipeline Locations (to verify)

| Import source | Likely call site |
|---|---|
| CSV bulk import | `src/services/kg/workflows/helpers/BulkImportCSV.ts` → `BulkImportService` |
| LinkedIn enrichment | `src/electron/handlers/migrated/linkedinHandlers.ts` or `src/services/kg/integrations/linkedin/` |
| Apple Contacts | `src/services/kg/integrations/appleContacts/` or `src/electron/handlers/migrated/` |
| Gmail contacts | `src/electron/handlers/migrated/gmailHandlers.ts` or `src/services/kg/integrations/gmail/` |

The implementer MUST read each call-site file fully before modifying it (per CLAUDE.md). Do not guess locations.

### Injection Pattern

`StructuralRelationService` should be passed as a constructor dependency (not instantiated inside import services). It needs `RelationshipServiceFacade` and `EntityServiceFacade` — both already available in the `Services` bag passed to handlers.

If the import service is created in `registerHandlers.ts` or a composition root, add `StructuralRelationService` construction there and pass it in.

### `wireRelations` is Fire-and-Forget for Inference Safety

The structural wiring call itself is **awaited** (synchronous within the import flow), but any exception from it must be caught and logged — it must not propagate to the import caller. Pattern:
```typescript
try {
  await structuralRelationService.wireRelations({ entityId, fields, source });
} catch (err) {
  logger.warn('Structural wiring failed, continuing import', { entityId, err });
}
```

This ensures NFR-RT5 (graceful degradation) — a wiring failure never aborts an import.

### `fields` Object Mapping

Pass the raw import field object as `fields`. The registry only acts on keys in `STRUCTURAL_RELATION_RULES`. Extra keys are silently ignored. Example for CSV:
```typescript
fields: {
  company: row.company,       // → works_at
  email: row.email,           // → has_email
  phone: row.phone,           // → has_phone
  linkedin_url: row.linkedin_url, // → has_social_profile
  first_name: row.first_name, // ignored (no rule)
  last_name: row.last_name,   // ignored
}
```

### Performance Contract

`StructuralRelationService.wireRelations` is pure DB operations (no HTTP, no ML). The 1,000-row < 2s assertion is conservative for a local SQLite write. If performance degrades, batch-check `relationExists` using `RelationshipServiceFacade.batchCheckRelationExists` (already implemented) before the per-relation create loop.

### References

- [Source: `src/services/kg/workflows/helpers/BulkImportCSV.ts`] — CSV import helper
- [Source: `src/services/kg/RelationshipServiceFacade.ts`] — `batchCheckRelationExists` for batch perf optimization
- [Source: Story 48.1] — `StructuralRelationService`, `wireRelations` signature, `source` values
- [Source: Epic 48, Story 48.2] — FR-RT3 coverage

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log References

### Completion Notes List

### File List
