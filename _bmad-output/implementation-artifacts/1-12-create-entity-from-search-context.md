# Story 1.12: Create Entity from Search Context

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to create a new contact when my search returns no results,
So that I can quickly add someone I'm looking for.

## Acceptance Criteria

1. **Given** I search for a contact name **When** no matching contacts are found **Then** I see a "No results" message with option to "Create [search term] as new contact"

2. **Given** I see the "Create as new contact" option **When** I click it **Then** the contact creation form opens with the search term pre-filled as the name

3. **Given** I searched for "John Smith" and clicked create **When** the form opens **Then** the first name field contains "John" and last name contains "Smith"

## Tasks / Subtasks

- [x] Task 1: Create name parsing utility (AC: #3)
  - [x] 1.1: Create `src/renderer/src/utils/nameParser.ts`
  - [x] 1.2: Implement `parseNameFromSearch(searchTerm: string): ParsedName`
  - [x] 1.3: Handle single word → first name only
  - [x] 1.4: Handle two words → first name + last name
  - [x] 1.5: Handle three+ words → first name + rest as last name
  - [x] 1.6: Handle edge cases (empty, whitespace-only, special chars)
  - [x] 1.7: Write unit tests in `tests/unit/utils/nameParser.test.ts`

- [x] Task 2: Enhance VirtualizedDataTable EmptyState (AC: #1)
  - [x] 2.1: Add optional `onCreateFromSearch` callback prop to EmptyState component
  - [x] 2.2: Add optional `searchTerm` prop to display in create button
  - [x] 2.3: Show "Create '{searchTerm}' as new contact" button when callback provided
  - [x] 2.4: Style button with Plus icon as secondary action below "Clear search"
  - [x] 2.5: Pass props through TableLayout → VirtualizedTable → EmptyState

- [x] Task 3: Wire up Contacts page to handle create-from-search (AC: #1, #2)
  - [x] 3.1: Add state for `searchTermForCreate` in useContactsLogic hook
  - [x] 3.2: Pass `onCreateFromSearch` callback from ContactsPage through VirtualizedContactTable
  - [x] 3.3: In callback: parse name, open ContactModal with initialData
  - [x] 3.4: Track analytics event 'contact_created_from_search'

- [x] Task 4: Pre-fill ContactModal with parsed name (AC: #2, #3)
  - [x] 4.1: Verify ContactModal accepts `initialData` prop (it does - line 58)
  - [x] 4.2: Pass `{ firstName, lastName }` from parsed search term
  - [x] 4.3: Verify InformationStep uses initialData for default values
  - [x] 4.4: Focus on next empty field (email) after pre-fill

- [x] Task 5: Add translation keys (AC: #1)
  - [x] 5.1: Add to en.json under "search" namespace
  - [x] 5.2: Add to fr.json for French locale

- [x] Task 6: Test coverage
  - [x] 6.1: Unit tests for nameParser utility (edge cases)
  - [x] 6.2: Component test for EmptyState with create option
  - [x] 6.3: Integration test for search → create flow on Contacts page

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What                    | Location                                                               | Use Instead Of      |
| ----------------------- | ---------------------------------------------------------------------- | ------------------- |
| ContactModal            | `src/renderer/src/components/ContactModal/ContactModal.tsx`            | New modal           |
| VirtualizedDataTable    | `src/renderer/src/ui/VirtualizedDataTable/`                            | New table           |
| EmptyState (table)      | `src/renderer/src/ui/VirtualizedDataTable/components/EmptyState.tsx`   | New empty state     |
| EmptyState (generic)    | `src/renderer/src/components/ui/EmptyState.tsx`                        | Alternative pattern |
| useContactsLogic        | `src/renderer/src/pages/contacts/useContactsLogic.ts`                  | New hook            |
| VirtualizedContactTable | `src/renderer/src/components/ContactTable/VirtualizedContactTable.tsx` | New table           |

### CRITICAL: Architecture Understanding

**Search Flow:**

1. `VirtualizedContactTable` uses `VirtualizedDataTable` with `searchColumn="name"`
2. `VirtualizedDataTable` uses `DataTableToolbar` for search input
3. When no results, `EmptyState` is rendered inside `VirtualizedTable`
4. Currently EmptyState only shows "No results match your search" + "Clear search" button

**What Needs to Change:**

The EmptyState component at `src/renderer/src/ui/VirtualizedDataTable/components/EmptyState.tsx` needs to be enhanced to optionally show a "Create" action.

### Name Parsing Utility

Create at `src/renderer/src/utils/nameParser.ts`:

```typescript
/**
 * Name parsing utility for search-to-create flow
 */

export interface ParsedName {
  firstName: string;
  lastName: string;
}

/**
 * Parse a search term into first and last name components.
 *
 * @example
 * parseNameFromSearch("John") // { firstName: "John", lastName: "" }
 * parseNameFromSearch("John Smith") // { firstName: "John", lastName: "Smith" }
 * parseNameFromSearch("Mary Jane Watson") // { firstName: "Mary", lastName: "Jane Watson" }
 * parseNameFromSearch("  ") // { firstName: "", lastName: "" }
 */
export function parseNameFromSearch(searchTerm: string): ParsedName {
  const trimmed = searchTerm.trim();

  if (!trimmed) {
    return { firstName: '', lastName: '' };
  }

  // Split on whitespace
  const parts = trimmed.split(/\s+/);

  if (parts.length === 1) {
    return { firstName: parts[0], lastName: '' };
  }

  // First word is first name, rest is last name
  const [firstName, ...lastParts] = parts;
  return {
    firstName,
    lastName: lastParts.join(' '),
  };
}
```

### EmptyState Enhancement Pattern

Modify `src/renderer/src/ui/VirtualizedDataTable/components/EmptyState.tsx`:

```tsx
import React from 'react';
import { Search, Plus } from 'lucide-react';
import { Button } from '../../shadcn/button';
import { TableCell, TableRow } from '../../Table';

interface EmptyStateProps {
  columnsLength: number;
  hasSearchFilter: boolean;
  emptyMessage: string;
  onClearSearch: () => void;
  // NEW PROPS for create-from-search:
  searchTerm?: string;
  onCreateFromSearch?: (searchTerm: string) => void;
  createFromSearchLabel?: string; // e.g., "Create as new contact"
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  columnsLength,
  hasSearchFilter,
  emptyMessage,
  onClearSearch,
  searchTerm,
  onCreateFromSearch,
  createFromSearchLabel = 'Create as new contact',
}) => (
  <TableRow>
    <TableCell colSpan={columnsLength} className="h-24 text-center py-8">
      {hasSearchFilter ? (
        <div className="flex flex-col items-center justify-center py-6 space-y-2">
          <Search
            className="h-6 w-6 text-muted-foreground"
            aria-hidden="true"
          />
          <p className="text-sm text-muted-foreground">
            No results match your search.
          </p>
          <div className="flex items-center gap-2 mt-2">
            <Button variant="outline" size="sm" onClick={onClearSearch}>
              Clear search
            </Button>
            {onCreateFromSearch && searchTerm && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onCreateFromSearch(searchTerm)}
              >
                <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                {createFromSearchLabel}: "{searchTerm}"
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-6">
          <p className="text-sm text-muted-foreground">{emptyMessage}</p>
        </div>
      )}
    </TableCell>
  </TableRow>
);
```

### Prop Threading Pattern

The props need to be threaded through these components:

1. **VirtualizedDataTableProps** (index.tsx) - Add optional props:

   ```typescript
   onCreateFromSearch?: (searchTerm: string) => void;
   createFromSearchLabel?: string;
   ```

2. **TableLayoutProps** (TableLayout.tsx) - Pass through:

   ```typescript
   searchTerm?: string; // from table filter state
   onCreateFromSearch?: (searchTerm: string) => void;
   createFromSearchLabel?: string;
   ```

3. **VirtualizedTable → EmptyState** - Final destination

### useContactsLogic Enhancement

Add to `src/renderer/src/pages/contacts/useContactsLogic.ts`:

```typescript
import { parseNameFromSearch } from '../../utils/nameParser';

// In the hook, add:
const handleCreateFromSearch = useCallback(
  (searchTerm: string) => {
    const { firstName, lastName } = parseNameFromSearch(searchTerm);
    setInitialContactData({ firstName, lastName });
    setShowAddModal(true);
    trackFeatureUsage('contact_created_from_search');
  },
  [trackFeatureUsage]
);

// Add to return:
return {
  ...existingReturns,
  handleCreateFromSearch,
  initialContactData, // For passing to ContactModal
};
```

### ContactModal Integration

`ContactModal` already accepts `initialData` prop (line 58 of ContactModal.tsx):

```typescript
/** Initial data to populate the form */
initialData?: Partial<ContactFormData>;
```

In `ContactModals.tsx`, pass the initialData:

```tsx
<ContactModal
  variant="wizard"
  mode="create"
  open={showAddModal}
  onOpenChange={(open) => !open && handleCloseModals()}
  initialData={initialContactData} // <-- Add this
  onSubmit={handleSubmitCreate}
/>
```

### Architecture Compliance

**Naming Conventions (CRITICAL):**

- Frontend: `camelCase` (firstName, lastName, searchTerm)
- Utility functions: `camelCase` (parseNameFromSearch)
- File names: `camelCase.ts` for utilities

**Component Styling:**

- Use Tailwind CSS utilities
- Use shadcn/ui Button component
- Use lucide-react icons (Search, Plus)

**Testing Framework:** Vitest

- Unit tests in `tests/unit/utils/`
- Component tests with `@testing-library/react`
- Coverage target: 80%+ for new code

### Files to Modify

```
src/renderer/src/ui/VirtualizedDataTable/components/EmptyState.tsx  # Add create option
src/renderer/src/ui/VirtualizedDataTable/components/TableLayout.tsx  # Thread props
src/renderer/src/ui/VirtualizedDataTable/VirtualizedTable.tsx       # Thread props
src/renderer/src/ui/VirtualizedDataTable/index.tsx                  # Add props to interface
src/renderer/src/components/ContactTable/VirtualizedContactTable.tsx # Pass callbacks
src/renderer/src/pages/contacts/useContactsLogic.ts                 # Add handler
src/renderer/src/pages/contacts/ContactModals.tsx                   # Pass initialData
src/renderer/src/i18n/locales/en.json                               # Add translation keys
src/renderer/src/i18n/locales/fr.json                               # Add French translations
```

### Files to Create

```
src/renderer/src/utils/nameParser.ts              # Name parsing utility
tests/unit/utils/nameParser.test.ts               # Unit tests
tests/unit/components/EmptyState.create.test.tsx  # Component tests
```

### Translation Keys Needed

Add to `src/renderer/src/i18n/locales/en.json`:

```json
{
  "search": {
    "noResults": "No results match your search",
    "clearSearch": "Clear search",
    "createAsContact": "Create as new contact"
  }
}
```

Add to `src/renderer/src/i18n/locales/fr.json`:

```json
{
  "search": {
    "noResults": "Aucun résultat ne correspond à votre recherche",
    "clearSearch": "Effacer la recherche",
    "createAsContact": "Créer comme nouveau contact"
  }
}
```

### Previous Story Intelligence (Story 1.11)

**Patterns from Story 1.11:**

- Recent entities component pattern
- Mixed entity type handling
- formatDistanceToNow from date-fns

**Previous Commits Relevant:**

- `47003515 fix(review): address code review issues for Story 1.9` - React key patterns
- `dac2cf1b feat(story-1.9): add career history timeline` - Component enhancement pattern
- `7497b1c1 refactor(crud): split EntityCRUDService` - Service facade pattern

### NOT IN SCOPE (Future Stories)

**Command Palette (Cmd+K)** - This is Story 3-3, NOT part of this story. The current story focuses on:

1. Contacts page table search only
2. No global command palette integration

If Cmd+K is requested, defer to Epic 3 implementation.

### Pre-mortem Risk Analysis

| Risk                                       | Severity  | Mitigation                                      |
| ------------------------------------------ | --------- | ----------------------------------------------- |
| **Search term lost after modal close**     | 🟡 Medium | Clear searchTermForCreate after modal closes    |
| **Name parsing for non-Latin scripts**     | 🟢 Low    | Basic split works; international names deferred |
| **Button text too long in narrow screens** | 🟢 Low    | Use responsive text or tooltip                  |
| **VirtualizedDataTable prop drilling**     | 🟡 Medium | Accept complexity for composition               |

### Edge Cases to Handle

1. **Empty search term** → Don't show create button
2. **Whitespace-only search** → Treat as empty
3. **Single character search** → Allow (could be initial)
4. **Very long name** → Truncate in button, full in form
5. **Special characters in search** → Pass through to form

### Testing Requirements

**Required Tests:**

1. `parseNameFromSearch("")` returns empty strings
2. `parseNameFromSearch("   ")` returns empty strings
3. `parseNameFromSearch("John")` returns { firstName: "John", lastName: "" }
4. `parseNameFromSearch("John Smith")` returns { firstName: "John", lastName: "Smith" }
5. `parseNameFromSearch("Mary Jane Watson")` returns { firstName: "Mary", lastName: "Jane Watson" }
6. EmptyState renders create button when `onCreateFromSearch` provided
7. EmptyState does NOT render create button when no callback
8. Create button calls callback with searchTerm
9. ContactModal receives initialData and pre-fills fields
10. Analytics event fired on create-from-search

### API Contract

No new IPC channels needed. Uses existing:

- Contact creation via `ContactModal` → `useContactsCRUD`

### References

- [Source: src/renderer/src/ui/VirtualizedDataTable/components/EmptyState.tsx] - Current empty state
- [Source: src/renderer/src/components/ContactModal/ContactModal.tsx:58] - initialData prop
- [Source: src/renderer/src/pages/contacts/useContactsLogic.ts] - Contact page logic
- [Source: _bmad-output/planning-artifacts/epics/epic-01-core-contact-management.md#Story 1.12] - Requirements
- [Source: docs/04-specification/patterns/naming-conventions.md] - Naming conventions

## Dev Agent Record

### Agent Model Used

Claude Opus 4.5

### Debug Log References

- All tests pass (6,394 unit tests)
- TypeScript compilation passes
- ESLint passes with 0 warnings

### Completion Notes List

- ✅ Created nameParser utility with comprehensive edge case handling
- ✅ Enhanced EmptyState component with create-from-search functionality
- ✅ Threaded props through VirtualizedDataTable → TableLayout → VirtualizedTable → EmptyState
- ✅ Added handleCreateFromSearch to useContactsLogic hook
- ✅ Wired ContactsPage → VirtualizedContactTable → onCreateFromSearch
- ✅ ContactModal receives initialData with pre-filled firstName/lastName
- ✅ Added translation keys in en.json and fr.json
- ✅ Analytics tracking for 'contact_created_from_search' event
- ✅ 36 new tests added (16 nameParser + 12 EmptyState + 8 integration)

### File List

**Created:**

- src/renderer/src/utils/nameParser.ts
- tests/unit/utils/nameParser.test.ts
- tests/unit/components/EmptyState.create.test.tsx
- tests/unit/pages/ContactsPage.createFromSearch.test.tsx

**Modified:**

- src/renderer/src/ui/VirtualizedDataTable/components/EmptyState.tsx
- src/renderer/src/ui/VirtualizedDataTable/VirtualizedTable.tsx
- src/renderer/src/ui/VirtualizedDataTable/components/TableLayout.tsx
- src/renderer/src/ui/VirtualizedDataTable/index.tsx
- src/renderer/src/components/ContactTable/VirtualizedContactTable.tsx
- src/renderer/src/pages/contacts/useContactsLogic.ts
- src/renderer/src/pages/contacts/index.tsx
- src/renderer/src/pages/contacts/ContactModals.tsx
- src/renderer/src/i18n/locales/en.json
- src/renderer/src/i18n/locales/fr.json

## Senior Developer Review (AI)

### Review Date: 2026-02-07

### Reviewer: Claude Opus 4.5 (Adversarial Mode)

**Round 1 Findings Fixed:**

- M3: Removed dead React/testing-library imports from integration test file
- L3: Added `setInitialContactData(undefined)` in `handleAddContact` to clear stale data

**Round 2 Findings Fixed:**

- M1: Added i18n support to EmptyState component with `noResultsMessage` and `clearSearchLabel` props
- M1: Updated prop threading through VirtualizedDataTable → TableLayout → VirtualizedTable → EmptyState
- M1: VirtualizedContactTable now passes translated strings from `accessibility` namespace

**Deferred (Nice to Have):**

- L1: Task 4.4 focus behavior not explicitly tested (UX enhancement)
- L2: Long search term truncation (edge case)
- L3: Test file naming (cosmetic)

**Verdict:** ✅ APPROVED FOR MERGE

## Change Log

| Date       | Change                                              | Author          |
| ---------- | --------------------------------------------------- | --------------- |
| 2026-02-07 | Implemented create-from-search feature (Story 1.12) | Claude Opus 4.5 |
| 2026-02-07 | Fixed code review issues (M3, L3)                   | Claude Opus 4.5 |
| 2026-02-07 | Added i18n support to EmptyState (M1)               | Claude Opus 4.5 |
