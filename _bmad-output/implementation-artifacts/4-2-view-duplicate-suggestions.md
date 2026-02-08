# Story 4.2: View Duplicate Suggestions

Status: ready-for-dev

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

- [ ] Task 1: Create DuplicateReviewPage route and component (AC: #1)
  - [ ] 1.1 Add `/duplicates` route to router
  - [ ] 1.2 Create `DuplicateReviewPage.tsx` component
  - [ ] 1.3 Display list of duplicate suggestions sorted by confidence
  - [ ] 1.4 Show count badge in navigation when duplicates exist
  - [ ] 1.5 Add empty state for no duplicates

- [ ] Task 2: Create DuplicatePairCard component (AC: #1, #2)
  - [ ] 2.1 Display both contacts in compact card format
  - [ ] 2.2 Show confidence score as percentage or badge
  - [ ] 2.3 Display match reasons (email match, name similarity, etc.)
  - [ ] 2.4 Add "Review" button to open comparison view

- [ ] Task 3: Create DuplicateComparisonModal component (AC: #2, #3)
  - [ ] 3.1 Side-by-side contact display with all fields
  - [ ] 3.2 Visual highlighting of differences (color coding)
  - [ ] 3.3 Show which contact each value came from
  - [ ] 3.4 Field selection for manual merge preview
  - [ ] 3.5 Action buttons: Merge, Not a Duplicate, Skip

- [ ] Task 4: Create merge preview functionality (AC: #3)
  - [ ] 4.1 Generate merged result preview from field selections
  - [ ] 4.2 Show preview in third column or panel
  - [ ] 4.3 Allow toggling between source values
  - [ ] 4.4 Highlight selected values visually

- [ ] Task 5: Implement dismiss functionality (AC: #4)
  - [ ] 5.1 Add `duplicate:dismiss` IPC handler
  - [ ] 5.2 Store dismissed pairs in database
  - [ ] 5.3 Exclude dismissed pairs from future suggestions
  - [ ] 5.4 Show undo toast for accidental dismissal

- [ ] Task 6: Create useDuplicateSuggestions hook
  - [ ] 6.1 Fetch suggestions with pagination
  - [ ] 6.2 Provide dismiss, approve actions
  - [ ] 6.3 Handle real-time updates when new duplicates found
  - [ ] 6.4 Cache suggestions for performance

- [ ] Task 7: Write tests
  - [ ] 7.1 Test duplicate list rendering
  - [ ] 7.2 Test comparison view display
  - [ ] 7.3 Test merge preview generation
  - [ ] 7.4 Test dismiss functionality
  - [ ] 7.5 Test accessibility (keyboard navigation, screen reader)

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

### Debug Log References

### Completion Notes List

### File List
