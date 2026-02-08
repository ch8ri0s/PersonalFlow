# Story 3.1: Text Search for Contacts

Status: ready-for-dev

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

- [ ] Task 1: Create unified text search hook (AC: #1, #2)
  - [ ] 1.1 Create `useContactTextSearch` hook in `src/renderer/src/hooks/domain/`
  - [ ] 1.2 Implement debounced search with 100ms target response time
  - [ ] 1.3 Call SearchService.fullTextSearch via IPC
  - [ ] 1.4 Support search across name, email, company, job title, notes fields

- [ ] Task 2: Implement fuzzy matching with highlighting (AC: #2, #3)
  - [ ] 2.1 Update search results to include highlight positions
  - [ ] 2.2 Create `HighlightedText` component for rendering matches
  - [ ] 2.3 Handle partial name matching with fuzzy algorithm

- [ ] Task 3: Integrate search into ContactTable (AC: #1, #3)
  - [ ] 3.1 Add search input to ContactTable header
  - [ ] 3.2 Filter table results based on search query
  - [ ] 3.3 Show company name highlights when searching by company

- [ ] Task 4: Handle empty results state (AC: #4)
  - [ ] 4.1 Create empty state component for no search results
  - [ ] 4.2 Add "Create new contact" action button
  - [ ] 4.3 Pre-populate new contact form with search term (existing Story 1.12 integration)

- [ ] Task 5: Write unit and integration tests
  - [ ] 5.1 Test useContactTextSearch hook with mock data
  - [ ] 5.2 Test HighlightedText component rendering
  - [ ] 5.3 Test empty state behavior
  - [ ] 5.4 Test 100ms performance requirement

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

### Debug Log References

### Completion Notes List

### File List
