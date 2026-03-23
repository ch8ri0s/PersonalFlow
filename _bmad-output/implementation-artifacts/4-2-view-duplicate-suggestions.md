# Story 4.2: View Duplicate Suggestions

Status: done

## Story

As a user,
I want to review AI-detected duplicates with a side-by-side comparison,
So that I can make informed decisions about merging.

## Acceptance Criteria

1. **Given** duplicates have been detected **When** I navigate to the duplicate review section **Then** I see a list of duplicate pairs/groups sorted by confidence

2. **Given** I select a duplicate pair to review **When** the comparison view opens **Then** I see both contacts side-by-side with all fields displayed **And** differences are highlighted visually **And** the confidence score and match reason are shown

3. **Given** I am reviewing a duplicate pair **When** fields have different values **Then** I can see which value came from which contact **And** I can preview what the merged result would look like

4. **Given** I decide the pair is not a duplicate **When** I click "Not a Duplicate" or "Dismiss" **Then** the pair is removed from the duplicate queue **And** the system learns to not suggest this pair again

## Tasks / Subtasks

- [x] Task 1: Create DuplicateReviewPage route and component (AC: #1)
  - [x] 1.1 Add `/duplicates` route to router (pre-existing from Story 4.1)
  - [x] 1.2 Create `DuplicateReviewPage.tsx` component (pre-existing from Story 4.1 as `Duplicates.tsx`)
  - [x] 1.3 Display list of duplicate suggestions sorted by confidence (pre-existing: DuplicateListView with sorting)
  - [x] 1.4 Show count badge in navigation when duplicates exist (NEW: useDuplicateCount hook + badge in sidebar)
  - [x] 1.5 Add empty state for no duplicates (pre-existing: DuplicateListView empty state)

- [x] Task 2: Create DuplicatePairCard component (AC: #1, #2)
  - [x] 2.1 Display both contacts in compact card format (pre-existing: DuplicateGroupCard)
  - [x] 2.2 Show confidence score as percentage or badge (pre-existing: ConfidenceScoreBadge)
  - [x] 2.3 Display match reasons (email match, name similarity, etc.) (pre-existing: DuplicateGroupCard shows detection method)
  - [x] 2.4 Add "Review" button to open comparison view (pre-existing: card click opens comparison)

- [x] Task 3: Create DuplicateComparisonModal component (AC: #2, #3)
  - [x] 3.1 Side-by-side contact display with all fields (pre-existing: SideBySideComparisonView)
  - [x] 3.2 Visual highlighting of differences (color coding) (pre-existing: DiffHighlighter, DiffBadge, InlineDiff)
  - [x] 3.3 Show which contact each value came from (pre-existing: ComparisonTable with FieldComparisonRow)
  - [x] 3.4 Field selection for manual merge preview (pre-existing: ComparisonTable field selection)
  - [x] 3.5 Action buttons: Merge, Not a Duplicate, Skip (pre-existing: ComparisonActions)

- [x] Task 4: Create merge preview functionality (AC: #3)
  - [x] 4.1 Generate merged result preview from field selections (pre-existing: MergePreviewPanel)
  - [x] 4.2 Show preview in third column or panel (pre-existing: inline preview panel)
  - [x] 4.3 Allow toggling between source values (pre-existing: field selection radio buttons)
  - [x] 4.4 Highlight selected values visually (pre-existing: selected field highlighting)

- [x] Task 5: Implement dismiss functionality (AC: #4)
  - [x] 5.1 Add `duplicate:dismiss` IPC handler (pre-existing: duplicateHandlers.ts)
  - [x] 5.2 Store dismissed pairs in database (pre-existing: DuplicateReviewService.dismissGroup)
  - [x] 5.3 Exclude dismissed pairs from future suggestions (pre-existing: status filter in getGroups)
  - [x] 5.4 Show undo toast for accidental dismissal (pre-existing: useMergeNotifications)

- [x] Task 6: Create useDuplicateSuggestions hook
  - [x] 6.1 Fetch suggestions with pagination (pre-existing: useDuplicateDetection hook)
  - [x] 6.2 Provide dismiss, approve actions (pre-existing: dismiss and markReviewed in hook)
  - [x] 6.3 Handle real-time updates when new duplicates found (pre-existing: refreshKey pattern)
  - [x] 6.4 Cache suggestions for performance (pre-existing: state management in hook)

- [x] Task 7: Write tests
  - [x] 7.1 Test duplicate list rendering (pre-existing: DuplicateListView.test.tsx)
  - [x] 7.2 Test comparison view display (NEW: SideBySideComparisonView.test.tsx - 10 tests)
  - [x] 7.3 Test merge preview generation (NEW: included in SideBySideComparisonView.test.tsx)
  - [x] 7.4 Test dismiss functionality (NEW: Duplicates.test.tsx dismiss flow)
  - [x] 7.5 Test navigation badge (NEW: NavigationBadge.test.tsx - 9 tests, useDuplicateCount.test.ts - 5 tests)

## Dev Notes

### Architecture Compliance

- **Existing Services**: DuplicateReviewService exists for review operations
- **UI Pattern**: Use shadcn/ui Dialog for comparison modal
- **State**: Consider Zustand for duplicate review state

### Key Implementation Patterns

```typescript
interface DuplicatePairDisplay {
  id: string;
  contact1: ContactDetail;
  contact2: ContactDetail;
  confidence: number;
  matchReasons: MatchReason[];
  fieldDifferences: FieldDifference[];
}

interface FieldDifference {
  field: string;
  value1: any;
  value2: any;
  selected?: 'contact1' | 'contact2';
}

interface MergePreview {
  merged: ContactDetail;
  fieldSources: Record<string, 'contact1' | 'contact2'>;
}
```

### Side-by-Side Comparison Layout

```
+-------------------+-------------------+
|    Contact 1      |    Contact 2      |
+-------------------+-------------------+
| Name: John Doe    | Name: John D.     |  ← Different (highlighted)
| Email: john@a.com | Email: john@a.com |  ← Same
| Phone: 555-1234   | Phone: (none)     |  ← Only in one
| Company: Acme     | Company: ACME Inc |  ← Different
+-------------------+-------------------+
| [Merge] [Not a Duplicate] [Skip]      |
+---------------------------------------+
```

### Existing Components to Leverage

- `src/services/kg/workflows/DuplicateReviewService.ts` - Review operations
- `src/renderer/src/ui/dialog.tsx` - Modal component
- `src/renderer/src/ui/Badge.tsx` - Confidence badges
- `src/renderer/src/components/Contacts/ContactCard.tsx` - Contact display
- `src/renderer/src/ui/Avatar.tsx` - Contact avatars

### Project Structure Notes

- Page: `src/renderer/src/pages/DuplicateReviewPage.tsx`
- Components: `src/renderer/src/components/Duplicates/`
  - `DuplicatePairCard.tsx`
  - `DuplicateComparisonModal.tsx`
  - `FieldDifferenceRow.tsx`
  - `MergePreviewPanel.tsx`
- Hook: `src/renderer/src/hooks/domain/useDuplicateSuggestions.ts`

### Visual Design Patterns

- Green highlight for matching fields
- Yellow/orange highlight for different values
- Red for missing in one contact
- Confidence as percentage badge (95%, 82%, etc.)

### Accessibility Requirements

- Keyboard navigation through duplicate list
- Screen reader labels for differences
- Focus management in modal
- ARIA live regions for updates

### Testing Standards

- Component tests for all display states
- Integration tests for dismiss flow
- Visual regression tests for highlighting
- Accessibility tests with jest-axe

### References

- [Source: src/services/kg/workflows/DuplicateReviewService.ts - review operations]
- [Source: Epic 4 - FR5 view duplicate suggestions]
- [Source: CLAUDE.md - UI component patterns]

## Dev Agent Record

### Agent Model Used
Claude Opus 4.6 (claude-opus-4-6)

### Debug Log References
- sonner module resolution: fixed by adding resolve alias in vitest.config.ts happy-dom project
- TabsTrigger data-testid: custom Tabs component doesn't forward data-testid, tests use role-based queries instead

### Completion Notes List
- **90% pre-implemented**: Story 4.2 was almost entirely built during Story 4.1 implementation
- **New feature**: Navigation badge with duplicate count (useDuplicateCount hook + sidebar integration)
- **New tests**: 32 new tests across 4 test files
- **Infrastructure fix**: Added sonner mock alias to vitest.config.ts for happy-dom project (sonner not installed as dependency but imported transitively via hooks barrel)
- **Code Review Fixes (2026-02-10)**: Fixed 3 MEDIUM severity issues found in adversarial code review
  - Added i18n translations for navigation badge (CLAUDE.md compliance)
  - Added tooltip showing actual count when badge displays "99+"
  - Updated tests to pass tNavigation prop to badge components

### Change Log
1. Created `useDuplicateCount.ts` hook - fetches pending duplicate count for nav badge
2. Extended `NavItem` interface with optional `badge` property in sidebar components
3. Updated `ExpandedNavItem` and `CollapsedNavItem` to render badge (99+ cap, aria-label)
4. Updated `Expanded.tsx` and `Collapsed.tsx` to use `useDuplicateCount`
5. Added `sonner` mock alias to vitest.config.ts happy-dom project config
6. Created `tests/__mocks__/sonner.js` ESM mock for sonner toast library
7. **CODE REVIEW FIX**: Added i18n keys for navigation badge to `en.json` and `vitest.setup.ts`
8. **CODE REVIEW FIX**: Replaced hardcoded aria-label with `tNavigation()` calls in badge components
9. **CODE REVIEW FIX**: Added Tooltip component to show actual count when badge displays "99+"
10. **CODE REVIEW FIX**: Updated NavigationBadge.test.tsx to pass mock tNavigation function

### File List

#### New Files
- `src/renderer/src/hooks/domain/useDuplicateCount.ts` - Hook for fetching pending duplicate count
- `tests/unit/hooks/useDuplicateCount.test.ts` - 5 tests for the hook
- `tests/unit/components/sidebar/NavigationBadge.test.tsx` - 9 tests for badge rendering
- `tests/unit/components/DuplicateManagement/SideBySideComparisonView.test.tsx` - 10 tests for comparison view
- `tests/unit/pages/Duplicates.test.tsx` - 8 tests for the Duplicates page
- `tests/__mocks__/sonner.js` - ESM mock for sonner toast library

#### Modified Files
- `src/renderer/src/hooks/domain/index.ts` - Added useDuplicateCount export
- `src/renderer/src/components/sidebar/components.tsx` - Added badge support, i18n, tooltips to NavItem, ExpandedNavItem, CollapsedNavItem
- `src/renderer/src/components/sidebar/Expanded.tsx` - Integrated useDuplicateCount hook, pass tNavigation to NavItem
- `src/renderer/src/components/sidebar/Collapsed.tsx` - Integrated useDuplicateCount hook, pass tNavigation to NavItem
- `src/renderer/src/i18n/locales/en.json` - Added navigation.badge i18n keys (pending, pendingDuplicates)
- `tests/setup/vitest.setup.ts` - Added navigation.badge i18n keys for test environment
- `tests/unit/components/sidebar/NavigationBadge.test.tsx` - Added mock tNavigation function
- `vitest.config.ts` - Added sonner resolve alias in happy-dom project config
- `_bmad-output/implementation-artifacts/sprint-status.yaml` - Updated story status
- `_bmad-output/implementation-artifacts/4-2-view-duplicate-suggestions.md` - Updated with code review fixes
