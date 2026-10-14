# Story 9.4: Apple Contacts Import Deduplication

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want Apple Contacts import to detect duplicates against my existing Knowledge Graph contacts,
so that I don't end up with duplicate entries when importing contacts that already exist from Gmail, CSV, or manual creation.

## Acceptance Criteria

**AC1: Pre-Import Duplicate Check**

- **Given** an Apple Contact is being imported
- **When** no sync state exists for that `apple_identifier`
- **Then** the system checks for duplicates by name and email against existing KG contacts
- **And** uses `SearchService.findDuplicates()` with `similarity_threshold: 0.7`

**AC2: Exact Email Match Links to Existing Contact**

- **Given** an Apple Contact has an email that exactly matches an existing KG contact's email
- **When** the import processes that contact
- **Then** the existing contact is updated (not duplicated)
- **And** the `apple_identifier` is saved to the sync state for future syncs
- **And** `result.updated` is incremented

**AC3: Fuzzy Name Match Flagged as Conflict**

- **Given** an Apple Contact's name fuzzy-matches an existing KG contact (score >= 0.7) but no email match
- **When** the import processes that contact
- **Then** the contact is still created (to avoid data loss)
- **And** the match is recorded in `result.conflicts`
- **And** the conflict includes `{ apple_identifier, existing_contact_id, similarity_score, match_reason }`

**AC4: No Match Creates New Contact**

- **Given** an Apple Contact has no duplicate match in the KG
- **When** the import processes that contact
- **Then** a new contact entity is created
- **And** `result.created` is incremented

**AC5: Sync State Contacts Skip Dedup**

- **Given** an Apple Contact already has a sync state entry (previously imported)
- **When** the import processes that contact
- **Then** the existing contact is updated directly via `apple_identifier` lookup (current behavior)
- **And** no duplicate check is performed (already linked)

**AC6: Import Summary Shows Conflicts**

- **Given** the import completes with flagged duplicates
- **When** the user sees the import summary
- **Then** the summary includes the number of potential duplicates found
- **And** conflicts are available in the `SyncResult` for the frontend to display

**AC7: Dedup Errors Don't Block Import**

- **Given** the duplicate check fails for a contact (e.g., search service error)
- **When** the import processes that contact
- **Then** the contact is created normally (fail-open)
- **And** the error is logged but does not increment `result.errors`

## Tasks / Subtasks

- [x] Task 1: Add dedup check to `processImportContact` in `AppleContactsImportSync.ts` (AC: #1, #2, #3, #4, #5, #7)
  - [x] 1.1: Add `searchService` to `ImportSyncDeps` interface (already present — verified)
  - [x] 1.2: In `processImportContact`, after the sync-state check returns null (no existing sync), call `deps.searchService.findDuplicates()` with the contact's `first_name`, `last_name`, and first email
  - [x] 1.3: Extract first email from `appleContact.emailAddresses[0]?.value` for the dedup query properties
  - [x] 1.4: If `findDuplicates` returns a match with email overlap, treat as "update existing" — call `updateEntity` on the matched entity and save a new sync state linking `apple_identifier` to the matched `contact_id`
  - [x] 1.5: If `findDuplicates` returns a name-only fuzzy match (no email overlap), create the contact normally but push a conflict record to `result.conflicts` (change `conflicts` from `number` to an array)
  - [x] 1.6: If `findDuplicates` fails or returns no matches, proceed with `createEntity` (current behavior)
  - [x] 1.7: Wrap the dedup call in try/catch — on error, log and fall through to create (fail-open)

- [x] Task 2: Update `SyncResult` type for structured conflicts (AC: #3, #6)
  - [x] 2.1: In `src/types/sync.ts`, change `conflicts` field from `number` to `number | ImportConflict[]`
  - [x] 2.2: Define `ImportConflict` interface: `{ apple_identifier: string; existing_contact_id: string; similarity_score: number; match_reason: string }`
  - [x] 2.3: Update `processBatches` and `syncFromApple` to initialize `conflicts` as `[]` instead of `0`
  - [x] 2.4: Keep backward compat: any code reading `result.conflicts` as a number should handle both (use `Array.isArray()` guard or keep a separate `conflict_count` field)

- [x] Task 3: Update tests to verify dedup behavior (AC: #1-#7)
  - [x] 3.1: In `AppleContactsSyncService.import.test.ts`, update test 3.1 to assert `searchService.findDuplicates` is called when no sync state exists
  - [x] 3.2: Update test 3.3 to verify that an email-matching duplicate triggers `updateEntity` on the existing contact (not `createEntity`)
  - [x] 3.3: Update test 3.5 to verify conflicts array contains structured records with `apple_identifier`, `existing_contact_id`, `similarity_score`
  - [x] 3.4: Add test: dedup is NOT called when sync state already exists (AC #5)
  - [x] 3.5: Add test: dedup failure (searchService throws) falls through to create (AC #7)
  - [x] 3.6: Add test: no match from findDuplicates proceeds to create new contact (AC #4)
  - [x] 3.7: Verify `import-2000.test.ts` still passes (large batch test — dedup adds per-contact overhead)

## Dev Notes

### Existing Infrastructure — DO NOT Reinvent

The dedup infrastructure already exists. Reuse these exact patterns:

**`BulkImportDuplication.findDuplicateContact()`** in `src/services/kg/workflows/helpers/BulkImportDuplication.ts` — canonical pattern:

```typescript
const duplicateResult = await this.searchService.findDuplicates({
  entity_type: 'Contact',
  properties: { first_name, last_name, email },
  similarity_threshold: 0.7,
  max_results: 1,
});
if (duplicateResult.success && duplicateResult.data?.length > 0) {
  return { success: true, data: duplicateResult.data[0].entity };
}
```

**`SearchService.findDuplicates()`** signature:

```typescript
findDuplicates(options: DuplicateSearchOptions): Promise<ServiceResult<SearchResult[]>>
// DuplicateSearchOptions: { entity_type, properties: Record<string,any>, similarity_threshold?, max_results? }
// SearchResult: { entity: Entity, score?: number, similarity?: number, highlights?: string[] }
```

**`ImportSyncDeps.searchService`** — already exists in the deps interface. No interface change needed.

### Key Files to Modify

| File                                                                       | Change                                                             |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `src/services/kg/integrations/AppleContactsImportSync.ts`                  | Add dedup logic in `processImportContact` after sync-state check   |
| `src/types/sync.ts`                                                        | Update `SyncResult.conflicts` type, add `ImportConflict` interface |
| `tests/unit/services/integrations/AppleContactsSyncService.import.test.ts` | Update tests 3.1, 3.3, 3.5; add tests for AC #4, #5, #7            |

### Key Files — Read Only (Reference)

| File                                                         | Purpose                                         |
| ------------------------------------------------------------ | ----------------------------------------------- |
| `src/services/kg/workflows/helpers/BulkImportDuplication.ts` | Canonical dedup pattern to follow               |
| `src/services/kg/SearchServiceFacade.ts:211`                 | `findDuplicates` method                         |
| `src/services/kg/integrations/AppleContactsSyncService.ts`   | Facade — delegates to ImportSync, provides deps |

### Architecture Constraints

- **Backend `snake_case`**: All properties passed to `findDuplicates` must be `snake_case` (`first_name`, `last_name`, not `firstName`)
- **`ServiceResult<T>` wrapper**: Always check `.success` before accessing `.data`
- **Fail-open on dedup errors**: Import must never fail because dedup broke. Wrap in try/catch, log, and continue with create
- **`AppleContact` field mapping**: `givenName` -> `first_name`, `familyName` -> `last_name`, `emailAddresses[0].value` -> `email`
- **`is_current = 1` filter**: `findDuplicates` already filters by `is_current` internally — no extra filtering needed
- **Activity tracking**: Dedup doesn't change the activity registry flow — it runs inside `processImportContact` which is already tracked

### Testing Patterns

- Tests mock `searchService.findDuplicates` as `vi.fn()` — mock is already set up in the test factory
- Import tests use `createSampleMacContact()` helper — check existing tests for the exact shape
- Existing tests 3.1, 3.3, 3.5 already have placeholder expectations for dedup — update them to assert on actual `findDuplicates` calls
- **7 pre-existing failures** in `writeback.test.ts` are unrelated — ignore them

### Performance Note

`findDuplicates` uses FTS + vector similarity internally. For large imports (2000+ contacts), this adds ~5-10ms per contact. The existing batch processing in `processBatches` handles this fine since contacts are processed sequentially within batches.

### Project Structure Notes

- Alignment: follows the existing `free functions + Deps interface` extraction pattern used across all Apple Contacts modules
- No new files needed — only modifications to existing files
- `ImportConflict` type goes in `src/types/sync.ts` alongside existing `SyncResult`

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-09-mac-contacts-sync.md#Epic-9, Story 9.1 AC] "duplicates with existing contacts are flagged for review"
- [Source: src/services/kg/workflows/helpers/BulkImportDuplication.ts] Canonical dedup pattern
- [Source: src/services/kg/integrations/AppleContactsImportSync.ts] Target file for dedup logic
- [Source: tests/unit/services/integrations/AppleContactsSyncService.import.test.ts] Tests 3.1, 3.3, 3.5

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (1M context)

### Debug Log References

- Zod UUID v4 validation issue: `SyncStateSchema.strict()` rejects non-v4 UUIDs for `contact_id`. Test mocks updated to use proper v4 format (`xxxxxxxx-xxxx-4xxx-axxx-xxxxxxxxxxxx`).
- ESLint complexity limit (15): `checkForDuplicate` refactored by extracting `handleEmailMatch()` and `classifyMatch()` helpers.

### Completion Notes List

- **Task 1**: Added `checkForDuplicate()`, `handleEmailMatch()`, and `classifyMatch()` helper functions to `AppleContactsImportSync.ts`. The dedup check runs after sync-state lookup returns null; email matches update existing entities with sync state linkage; fuzzy name matches push structured `ImportConflict` records; errors fail-open.
- **Task 2**: Added `ImportConflict` interface to `src/types/sync.ts`. Updated `SyncResult.conflicts` type to `number | ConflictData[] | ImportConflict[]`. Changed `syncFromApple` to initialize `conflicts: []`. Frontend `conflictCount()` helper already handles both number and array — no frontend changes needed.
- **Task 3**: Rewrote tests 3.1–3.3 with proper assertions; added tests 3.4 (sync state skip), 3.5 (fail-open), 3.6 (no match → create), 3.7 (array initialization). All 21 import tests + 53 large-batch tests pass. No regressions.

### Change Log

- 2026-03-15: Implemented Story 9-4 — Apple Contacts import deduplication with pre-import duplicate check, email match update, fuzzy name conflict flagging, fail-open error handling, and structured ImportConflict records.
- 2026-03-16: **Code review fixes** — 2 HIGH, 3 MEDIUM issues fixed:
  - H1: `classifyMatch` now uses `match.similarity` + `match.highlights` instead of `properties.email` (emails are separate KG entities, not Contact properties)
  - H2: Added `total_processed++` on error early returns in `resolveContactId`
  - M1: Email-match path now continues to sync contact methods and company relationships (previously returned early)
  - M2: Simplified `SyncResult.conflicts` type from `number | ConflictData[] | ImportConflict[]` to `ConflictData[] | ImportConflict[]`
  - M3: Test 3.2 mock data updated to realistic KG structure (no `properties.email`)
  - Refactored `processImportContact` → extracted `resolveContactId` helper to stay under ESLint cognitive complexity limit

### Senior Developer Review (AI)

- **Reviewer**: Olivier (via BMAD code review workflow)
- **Date**: 2026-03-16
- **Outcome**: Approved with fixes applied
- **Issues found**: 2 HIGH, 3 MEDIUM, 1 LOW — all HIGH and MEDIUM fixed
- **Tests**: 21/21 passing, typecheck clean, lint clean

### File List

- `src/services/kg/integrations/AppleContactsImportSync.ts` (modified) — dedup logic with `checkForDuplicate`, `handleEmailMatch`, `classifyMatch`, `resolveContactId` helpers; email match classification uses search result hints
- `src/types/sync.ts` (modified) — `ImportConflict` interface; `SyncResult.conflicts` simplified to `ConflictData[] | ImportConflict[]`
- `tests/unit/services/integrations/AppleContactsSyncService.import.test.ts` (modified) — dedup tests 3.1–3.7 with realistic mock data
