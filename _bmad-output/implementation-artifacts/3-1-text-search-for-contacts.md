# Story 3.1: Text Search for Contacts

Status: done

## Story

As a user,
I want to search for contacts by name, email, company, or any stored field,
So that I can quickly find the person I'm looking for.

## Acceptance Criteria

1. **Given** I have contacts in my Knowledge Graph **When** I type a search query in the search field **Then** results appear within 100ms showing matching contacts **And** matches are found across name, email, company, job title, and notes fields

2. **Given** I search for a partial name like "Joh" **When** results are displayed **Then** I see contacts with names starting with or containing "Joh" (fuzzy matching) **And** matching characters are highlighted in the results

3. **Given** I search for a company name **When** results are displayed **Then** I see all contacts who work at that company **And** the company name is highlighted in the results

4. **Given** no contacts match my search **When** results are displayed **Then** I see "No results found" with option to create a new contact

## Tasks / Subtasks

- [x] Task 1: Create unified text search hook (AC: #1, #2) ✅
  - [x] 1.1 Create `useContactTextSearch` hook in `src/renderer/src/hooks/domain/`
  - [x] 1.2 Implement debounced search with 100ms target response time
  - [x] 1.3 Call SearchService.fullTextSearch via IPC
  - [x] 1.4 Support search across name, email, company, job title, notes fields

- [x] Task 2: Implement fuzzy matching with highlighting (AC: #2, #3) ✅
  - [x] 2.1 Update search results to include highlight positions (done in Task 1)
  - [x] 2.2 Create `HighlightedText` component for rendering matches
  - [x] 2.3 Handle partial name matching with fuzzy algorithm (substring matching)

- [x] Task 3: Integrate search into ContactTable (AC: #1, #3) ✅
  - [x] 3.1 Add search input to ContactsPage header
  - [x] 3.2 Filter table results based on backend search query
  - [x] 3.3 Pass search results with highlighting data to table

- [x] Task 4: Handle empty results state (AC: #4) ✅
  - [x] 4.1 Create empty state component for no search results
  - [x] 4.2 Add "Create new contact" action button
  - [x] 4.3 Pre-populate new contact form with search term (existing Story 1.12 integration)

- [x] Task 5: Write unit and integration tests ✅
  - [x] 5.1 Test useContactTextSearch hook with mock data (15 tests)
  - [x] 5.2 Test HighlightedText component rendering (22 tests)
  - [x] 5.3 Test empty state behavior (13 tests)
  - [x] 5.4 Test 100ms performance requirement (E2E test created + debounce timing validated in unit tests)

## Dev Notes

### Architecture Compliance

- **SearchService already exists** at `src/services/kg/SearchServiceFacade.ts` with `fullTextSearch()` method
- **IPC Channel**: Use existing `search:fullText` or similar pattern
- **Performance**: SearchService already has optimized full-text search via SQLite FTS5

### Key Implementation Patterns

```typescript
// SearchService.types.ts already has:
export interface SearchOptions {
  query: string;
  entity_types?: EntityType[];
  limit?: number;
  offset?: number;
  include_relations?: boolean;
}

export interface SearchResult<T = Entity> {
  entity: T;
  score?: number;
  similarity?: number;
  highlights?: string[];
}
```

### Existing Components to Leverage

- `src/renderer/src/pages/Network/components/SearchInput.tsx` - Reference for search input patterns
- `src/renderer/src/components/ContactTable/VirtualizedContactTable.tsx` - Integration point
- Empty state handling from Story 1.12's `onCreateFromSearch` callback

### Project Structure Notes

- Hook goes in: `src/renderer/src/hooks/domain/useContactTextSearch.ts`
- Component goes in: `src/renderer/src/components/shared/HighlightedText.tsx`
- Export via barrel exports in respective index files

### Testing Standards

- Unit tests in `tests/unit/hooks/useContactTextSearch.test.ts`
- Component tests in `tests/unit/components/shared/HighlightedText.test.tsx`
- Use vitest with happy-dom environment for component tests

### References

- [Source: CLAUDE.md - SearchService is one of 7 core services]
- [Source: src/services/kg/SearchService.types.ts - fullTextSearch interface]
- [Source: src/renderer/src/components/ContactTable/VirtualizedContactTable.tsx - integration point]

## Dev Agent Record

### Agent Model Used

Claude Opus 4.5 (claude-opus-4-5-20251101)

### Debug Log References

- Fixed test timing issues with fake timers using `vi.runAllTimersAsync()`
- Fixed React import missing in test file
- Fixed test assertions for adjacent range merging behavior
- Fixed import paths for shadcn UI components

### Completion Notes List

- Task 1: Created `useContactTextSearch` hook with 100ms debouncing, IPC integration
- Task 2: Created `HighlightedText` component with range merging and normalization
- Task 3: Integrated search input in ContactsPage header with backend search
- Task 4: Created `SearchEmptyState` component with "Create new contact" action
- Task 5: 50 unit tests written (15 + 22 + 13)

### File List

**New files created:**

- `src/renderer/src/hooks/domain/useContactTextSearch.ts` - Search hook
- `src/renderer/src/components/shared/HighlightedText.tsx` - Highlight component
- `src/renderer/src/components/contacts/SearchEmptyState.tsx` - Empty state component
- `src/renderer/src/components/contacts/index.ts` - Barrel export
- `tests/unit/hooks/useContactTextSearch.test.ts` - 15 tests
- `tests/unit/components/shared/HighlightedText.test.tsx` - 22 tests
- `tests/unit/components/contacts/SearchEmptyState.test.tsx` - 13 tests
- `tests/e2e/specs/search-performance.electron.test.ts` - 6 E2E performance tests

**Modified files:**

- `src/renderer/src/hooks/domain/index.ts` - Added export for search hook
- `src/renderer/src/components/shared/index.ts` - Added export for HighlightedText
- `src/renderer/src/pages/contacts/index.tsx` - Added search UI, empty state, highlight map, search error display
- `src/renderer/src/pages/contacts/useContactsLogic.ts` - Integrated search hook
- `src/renderer/src/components/ContactTable/VirtualizedContactTable.tsx` - Added highlightMap prop for search highlighting
- `src/renderer/src/components/ContactTable/useContactTableColumns.tsx` - Integrated HighlightedText for name/company columns

## Senior Developer Review (AI)

**Reviewer:** Claude Opus 4.5
**Date:** 2026-02-08
**Outcome:** Changes Requested → Fixed

### Issues Found and Fixed

| ID       | Severity | Issue                                                             | Status   |
| -------- | -------- | ----------------------------------------------------------------- | -------- |
| HIGH-1   | High     | HighlightedText component created but never integrated into table | ✅ Fixed |
| HIGH-2   | High     | E2E test file not documented in File List                         | ✅ Fixed |
| MEDIUM-1 | Medium   | React keys using array index in HighlightedText                   | ✅ Fixed |
| MEDIUM-2 | Medium   | Search error not displayed in UI                                  | ✅ Fixed |
| LOW-1    | Low      | Duplicate HighlightRange type definition                          | Deferred |
| LOW-2    | Low      | E2E test uses fallback selectors                                  | Deferred |

### Fixes Applied

1. **HIGH-1 Fix:** Integrated HighlightedText into VirtualizedContactTable
   - Added `highlightMap` prop to VirtualizedContactTable
   - Updated useContactTableColumns to accept and use highlightMap
   - Name and company columns now render with HighlightedText when search is active
   - ContactsPage builds highlight map from search results

2. **HIGH-2 Fix:** Documented `tests/e2e/specs/search-performance.electron.test.ts` in File List

3. **MEDIUM-1 Fix:** Replaced array index keys with stable position-based keys
   - Added `startPos` field to TextSegment interface
   - Keys now use format `{startPos}-{h|t}` for highlight/text segments

4. **MEDIUM-2 Fix:** Added search error display
   - Destructured `searchError` from useContactsLogic
   - Added error message below search input with proper ARIA role="alert"

### Verification

- TypeScript: ✅ No errors
- ESLint: ✅ No new errors (pre-existing errors in unrelated file)
- Unit Tests: ✅ 50/50 passing

---

## Senior Developer Review #2 (AI)

**Reviewer:** Claude Opus 4.5
**Date:** 2026-02-08
**Outcome:** Approved (minor fixes applied)

### Issues Found and Fixed

| ID       | Severity | Issue                                                    | Status   |
| -------- | -------- | -------------------------------------------------------- | -------- |
| MEDIUM-1 | Medium   | Missing i18n key `accessibility.noResultsFound`          | ✅ Fixed |
| LOW-1    | Low      | Duplicate HighlightRange type definition                 | Deferred |
| LOW-2    | Low      | E2E test uses fallback selectors                         | Deferred |
| LOW-3    | Low      | Hardcoded "Loading contacts..." string in table          | Deferred |

### Fixes Applied

1. **MEDIUM-1 Fix:** Added missing i18n translation key
   - Added `noResultsFound` key to `en.json`: "No results found"
   - Added `noResultsFound` key to `fr.json`: "Aucun résultat trouvé"

### Notes

- E2E test file has uncommitted changes from E2E infrastructure refactoring (switching from custom electronFixture to standard Playwright imports). This is valid test infrastructure improvement unrelated to Story 3.1 functionality.

### Verification

- TypeScript: ✅ No errors
- ESLint: ✅ 0 errors
- Unit Tests: ✅ 50/50 passing
- All ACs verified implemented
