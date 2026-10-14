# Story 1.9: View Career History Timeline

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to see a contact's employment history as a timeline,
So that I can understand their career progression.

## Acceptance Criteria

1. **Given** I am viewing a contact profile **When** the contact has multiple works_at relationships **Then** I see a career history section showing companies in chronological order **And** each entry shows company name, job title, and date range

2. **Given** a contact has overlapping employment periods **When** I view the career history **Then** concurrent positions are displayed clearly (e.g., side-by-side or labeled)

3. **Given** a contact has a current position **When** I view the career history **Then** the current position is highlighted and shows "Present" instead of end date

## Tasks / Subtasks

- [x] Task 1: Verify EmploymentHistoryCard already satisfies AC #1 and #3 (AC: #1, #3)
  - [x] 1.1: Confirm card shows company name, job title, date range (exists lines 93-128 EmploymentRecord)
  - [x] 1.2: Confirm current position shows "Present" (exists lines 52-62 getDateRange)
  - [x] 1.3: Confirm sorting: current first, then by start date descending (exists lines 65-73 sortEmployment)
  - [x] 1.4: Write integration test to document existing timeline behavior (13 tests passing)

- [x] Task 2: Add visual timeline connector elements (AC: #1)
  - [x] 2.1: Add vertical timeline line (left edge) connecting employment entries
  - [x] 2.2: Add circular dot markers for each position on the timeline
  - [x] 2.3: Style current position dot with primary color, past positions with muted color
  - [x] 2.4: Ensure timeline styling doesn't break edit button hover behavior

- [x] Task 3: Implement overlapping employment detection and display (AC: #2)
  - [x] 3.1: Create `findOverlappingEmployment()` utility function in separate file
  - [x] 3.2: Add "Concurrent" badge for positions with overlapping date ranges
  - [x] 3.3: Optionally indent or visually group concurrent positions (used badge instead)
  - [x] 3.4: Unit test for overlap detection edge cases (17 tests passing)

- [x] Task 4: Polish timeline empty state (AC: #1)
  - [x] 4.1: Verify empty state exists (lines 213-231 in updated component)
  - [ ] 4.2: Add "Add Employment" button - DEFERRED (requires company linking flow not yet implemented)
  - [x] 4.3: Ensure empty state is accessible (Briefcase icon has aria-hidden, text is readable)

- [x] Task 5: Test coverage and accessibility
  - [x] 5.1: Unit test for chronological ordering logic (EmploymentHistoryCard.test.tsx)
  - [x] 5.2: Unit test for overlap detection with various date scenarios (overlapDetection.test.ts - 17 tests)
  - [x] 5.3: Component test for timeline visual elements rendering (8 new tests)
  - [x] 5.4: Accessibility test: timeline dots have aria-hidden, keyboard nav via edit button

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What                     | Location                                                           | Use Instead Of    |
| ------------------------ | ------------------------------------------------------------------ | ----------------- |
| EmploymentHistoryCard    | `src/renderer/src/components/Employment/EmploymentHistoryCard.tsx` | New component     |
| Sorting logic            | `EmploymentHistoryCard.tsx:78-89`                                  | New sorting       |
| Date formatting          | `EmploymentHistoryCard.tsx:94-121`                                 | New formatters    |
| "Present" display        | `EmploymentHistoryCard.tsx:111-114`                                | New current logic |
| Empty state              | `EmploymentHistoryCard.tsx:124-141`                                | New empty state   |
| Edit modal               | `EmploymentHistoryCard.tsx:218-227`                                | New modal         |
| EmploymentData interface | `EmploymentHistoryCard.tsx:17-25`                                  | New interface     |
| Badge component          | `src/renderer/src/ui/shadcn/badge.tsx`                             | New badge         |

### CRITICAL: Timeline Already 90% Implemented!

**EmploymentHistoryCard already provides (lines 144-214):**

- ✅ Sorted display (current first, then by date descending) - lines 78-89
- ✅ Company name with link to company detail - lines 164-171
- ✅ Position/title display - lines 183-190
- ✅ Date range with "Present" for current positions - lines 109-121
- ✅ "Current" badge for current employment - lines 172-180
- ✅ Empty state with Briefcase icon - lines 124-141
- ✅ Edit button on hover (Story 1.8) - lines 203-212
- ✅ Edit modal integration - lines 218-227

**What's MISSING (Story 1.9 scope):**

1. **Visual timeline connector lines** - vertical line between entries
2. **Timeline dot markers** - circular dots for each position
3. **Overlap detection** - identify concurrent employment periods
4. **"Concurrent" badge** - display for overlapping positions

### Timeline Visual Enhancement Pattern

Add timeline styling by wrapping the existing map with timeline elements:

```tsx
// In EmploymentHistoryCard, wrap CardContent with timeline container
<CardContent className="space-y-4">
  <div className="relative">
    {/* Vertical timeline line - only show if multiple entries */}
    {sortedEmployment.length > 1 && (
      <div
        className="absolute left-3 top-6 bottom-6 w-0.5 bg-border"
        aria-hidden="true"
      />
    )}

    {sortedEmployment.map((emp, index) => {
      const isOverlapping = overlappingIndices.has(index);

      return (
        <div
          key={`${emp.companyId}-${index}`}
          className="relative flex items-start gap-3"
        >
          {/* Timeline dot marker */}
          <div
            className={cn(
              'relative z-10 flex-shrink-0 w-6 h-6 rounded-full border-2 flex items-center justify-center bg-background',
              emp.isCurrent ? 'border-primary' : 'border-muted-foreground/30'
            )}
            aria-hidden="true"
          >
            <div
              className={cn(
                'w-2.5 h-2.5 rounded-full',
                emp.isCurrent ? 'bg-primary' : 'bg-muted-foreground/50'
              )}
            />
          </div>

          {/* Employment content - reuse existing structure */}
          <div className="flex-1 p-3 rounded-lg border bg-card hover:bg-accent/50 transition-colors group">
            <div className="flex items-center gap-2 flex-wrap">
              {/* Concurrent badge */}
              {isOverlapping && (
                <Badge variant="outline" className="text-xs">
                  {t('contacts.concurrent')}
                </Badge>
              )}
              {/* ... existing company link, current badge, etc. */}
            </div>
          </div>
        </div>
      );
    })}
  </div>
</CardContent>
```

### Overlap Detection Algorithm

Create in separate utility file for testability:

```typescript
// src/renderer/src/components/Employment/utils/overlapDetection.ts
import type { EmploymentData } from '../EmploymentHistoryCard';

/**
 * Find employment entries with overlapping date ranges.
 * Two positions overlap if their date ranges intersect.
 *
 * @param employment - Array of employment data
 * @returns Set of indices that have overlapping periods
 */
export function findOverlappingEmployment(
  employment: EmploymentData[]
): Set<number> {
  const overlappingIndices = new Set<number>();

  for (let i = 0; i < employment.length; i++) {
    for (let j = i + 1; j < employment.length; j++) {
      if (doPeriodsOverlap(employment[i], employment[j])) {
        overlappingIndices.add(i);
        overlappingIndices.add(j);
      }
    }
  }

  return overlappingIndices;
}

/**
 * Check if two employment periods overlap.
 * Handles cases: no dates, only start, only end, current position.
 */
function doPeriodsOverlap(a: EmploymentData, b: EmploymentData): boolean {
  // If either has no dates, can't determine overlap
  if (!a.startDate && !a.endDate && !a.isCurrent) return false;
  if (!b.startDate && !b.endDate && !b.isCurrent) return false;

  const aStart = a.startDate ? new Date(a.startDate) : new Date(0);
  const aEnd = a.isCurrent
    ? new Date()
    : a.endDate
      ? new Date(a.endDate)
      : new Date();
  const bStart = b.startDate ? new Date(b.startDate) : new Date(0);
  const bEnd = b.isCurrent
    ? new Date()
    : b.endDate
      ? new Date(b.endDate)
      : new Date();

  // Two ranges overlap if: start_a <= end_b AND start_b <= end_a
  return aStart <= bEnd && bStart <= aEnd;
}
```

### Architecture Compliance

**Naming Conventions (CRITICAL):**

- Backend/Database: `snake_case` (start_date, end_date, is_current)
- Frontend/React: `camelCase` (startDate, endDate, isCurrent)
- Already handled by contactDetailHandlers.ts transformer (lines 28-56)

**Component Styling:**

- Use Tailwind CSS v4 utilities
- Use `cn()` helper from ui/lib for conditional classes
- Follow existing EmploymentHistoryCard patterns

**Testing Framework:** Vitest

- Unit tests in `tests/unit/`
- Component tests with `@testing-library/react`
- Coverage target: 80%+ for new code

### Previous Story Intelligence (Story 1.8)

**Key Patterns Established:**

- EmploymentData interface with relationId (line 17-25)
- Edit modal integration pattern (lines 51-74)
- Date formatting helpers (lines 94-121)
- Group hover for edit button visibility (lines 155, 207)

**Files Modified in 1.8:**

- `EmploymentHistoryCard.tsx` - Added edit button, modal integration
- `EmploymentEditModal.tsx` - New component created
- `useEmploymentEditForm.ts` - Form state hook

**Reusable Patterns:**

- Badge component usage (lines 172-180)
- Date range display helper `getDateRange()` (lines 109-121)
- Hover group pattern for action buttons

### Git Intelligence (Recent Commits)

**7497b1c1 - refactor(crud): split EntityCRUDService into specialized services**

- Pattern: Facade → specialized services for SRP compliance

**a907e844 - feat(story-1.8): implement employment history editing**

- EmploymentHistoryCard edit capability
- Employment data enhanced with relationId

**b7dce438 - feat(story-1-7): implement view contacts by company**

- EmploymentHistoryCard original implementation
- Current/former badge handling
- Sorting logic established

### Files to Modify

```
src/renderer/src/components/Employment/EmploymentHistoryCard.tsx  # Add timeline UI, overlap detection
```

### Files to Create

```
src/renderer/src/components/Employment/utils/overlapDetection.ts  # Overlap detection logic
tests/unit/components/Employment/overlapDetection.test.ts         # Unit tests for overlap detection
tests/unit/components/Employment/EmploymentHistoryCard.timeline.test.tsx  # Timeline visual tests
```

### Translation Keys Needed

Add to `src/renderer/src/i18n/locales/en.json`:

```json
{
  "contacts": {
    "concurrent": "Concurrent",
    "addEmployment": "Add Employment"
  }
}
```

Also add to other locale files (fr.json, etc.) if multi-language support is active.

### Pre-mortem Risk Analysis

| Risk                                        | Severity  | Mitigation                                           |
| ------------------------------------------- | --------- | ---------------------------------------------------- |
| **Timeline line overlaps edit button**      | 🟡 Medium | Use z-index: dot marker z-10, edit button in content |
| **Overlap detection slow for many entries** | 🟢 Low    | O(n²) is fine for typical 5-15 entries               |
| **No start dates = all overlap**            | 🟡 Medium | Return false if no date info available               |
| **Timeline breaks on single entry**         | 🟢 Low    | Hide timeline line if sortedEmployment.length === 1  |
| **Edit button hidden by timeline**          | 🟡 Medium | Keep button inside content div, not timeline rail    |

### Edge Cases to Handle

1. **Single employment entry** → No vertical line, just dot marker
2. **No dates on any entry** → No overlap badges, timeline dots still show
3. **All current positions** → All overlap with each other (concurrent badge on all)
4. **Future start date** → Treat as valid, could be planned start
5. **Same start and end date** → Single day employment, can overlap

### Testing Requirements

**Required Tests:**

1. `findOverlappingEmployment()` returns empty set for non-overlapping positions
2. `findOverlappingEmployment()` detects overlapping date ranges correctly
3. `findOverlappingEmployment()` handles current positions (no end date)
4. `findOverlappingEmployment()` handles entries with no dates
5. Timeline dot renders with primary color for current position
6. Timeline dot renders with muted color for past positions
7. Concurrent badge appears only on overlapping entries
8. Timeline line is hidden when only one employment entry
9. Sorting remains correct (current first, then by date descending)
10. Edit button still works after timeline styling changes

### API Contract

No new IPC channels needed. Story uses existing:

- `contact:getDetail` - Already returns employment array with all needed data

### Existing Implementation to Preserve

**DO NOT MODIFY these working features:**

- Sorting logic (lines 78-89)
- Date formatting (lines 94-121)
- Company link navigation (lines 164-171)
- Current badge display (lines 172-180)
- Edit modal integration (lines 218-227)
- Empty state display (lines 124-141)

### References

- [Source: src/renderer/src/components/Employment/EmploymentHistoryCard.tsx] - Current implementation
- [Source: _bmad-output/implementation-artifacts/1-8-record-employment-history-with-dates.md] - Previous story patterns
- [Source: _bmad-output/planning-artifacts/epics/epic-01-core-contact-management.md#Story 1.9] - Requirements
- [Source: docs/04-specification/patterns/naming-conventions.md] - Naming conventions

## Dev Agent Record

### Agent Model Used

Claude Opus 4.5 (claude-opus-4-5-20251101)

### Debug Log References

N/A

### Completion Notes List

1. **Timeline visual elements added**: Vertical line connecting entries, circular dot markers for each position with primary/muted color styling based on isCurrent status.

2. **Overlap detection utility created**: `findOverlappingEmployment()` in `utils/overlapDetection.ts` with 17 unit tests covering all edge cases (no dates, current positions, adjacent periods, etc.).

3. **Concurrent badge display**: Positions with overlapping date ranges show "Concurrent" badge. Uses efficient O(n²) algorithm suitable for typical 5-15 entries.

4. **Translation keys added**: `contacts.concurrent` in both en.json ("Concurrent") and fr.json ("Simultané").

5. **Test coverage**: 48 tests in Employment directory (21 EmploymentHistoryCard + 17 overlapDetection + 10 EmploymentEditModal).

6. **Task 4.2 deferred**: "Add Employment" button in empty state requires company linking flow that's not yet implemented (TODO in ContactDetail.tsx:515).

### File List

**Modified Files:**

- `src/renderer/src/components/Employment/EmploymentHistoryCard.tsx` - Added timeline UI, overlap detection integration
- `src/renderer/src/i18n/locales/en.json` - Added "concurrent" translation key
- `src/renderer/src/i18n/locales/fr.json` - Added "concurrent" translation key

**New Files:**

- `src/renderer/src/components/Employment/utils/overlapDetection.ts` - Overlap detection utility
- `tests/unit/components/Employment/EmploymentHistoryCard.test.tsx` - Timeline and display tests (22 tests)
- `tests/unit/components/Employment/overlapDetection.test.ts` - Overlap detection tests (17 tests)

## Senior Developer Review (AI)

**Reviewer:** Olivier on 2026-02-07
**Review Agent:** Claude Opus 4.5 (claude-opus-4-5-20251101)
**Outcome:** ✅ APPROVED with fixes applied

### Issues Found & Fixed

| #   | Severity | Issue                                          | Fix Applied                                     |
| --- | -------- | ---------------------------------------------- | ----------------------------------------------- |
| 1   | HIGH     | React key anti-pattern using index             | Changed to `emp.relationId` for stable keys     |
| 2   | HIGH     | `doPeriodsOverlap` not exported for testing    | Exported function with JSDoc                    |
| 3   | HIGH     | Missing accessibility for timeline structure   | Added `aria-current="step"` on current position |
| 4   | MEDIUM   | O(n²) complexity not documented                | Added `@complexity` to JSDoc                    |
| 5   | MEDIUM   | Test gap for `getDateRange` with only end date | Added new test case                             |

### Verification

- ✅ All 49 tests passing (added 1 new test)
- ✅ TypeScript compilation clean
- ✅ ESLint with --max-warnings=0 clean
- ✅ All 3 Acceptance Criteria verified implemented

### Files Modified in Review

- `src/renderer/src/components/Employment/EmploymentHistoryCard.tsx` - React key fix, accessibility improvement
- `src/renderer/src/components/Employment/utils/overlapDetection.ts` - Export function, add JSDoc complexity
- `tests/unit/components/Employment/EmploymentHistoryCard.test.tsx` - Added edge case test
