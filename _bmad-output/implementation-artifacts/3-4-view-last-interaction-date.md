# Story 3.4: View Last Interaction Date

Status: ready-for-dev

## Story

As a user,
I want to see when I last interacted with a contact,
So that I can prioritize follow-ups and understand relationship freshness.

## Acceptance Criteria

1. **Given** I am viewing a contact profile **When** the contact has recorded interactions (emails, meetings, notes) **Then** I see "Last interaction: X days ago" or specific date

2. **Given** I am viewing search results or a contact list **When** contacts have interaction history **Then** the last interaction date is displayed alongside each contact

3. **Given** a contact has no recorded interactions **When** I view their profile **Then** I see "No interactions recorded" instead of a date

4. **Given** I add an observation or note to a contact **When** the note is saved **Then** the last interaction date updates to today

## Tasks / Subtasks

- [ ] Task 1: Create last interaction service method (AC: #1, #2, #3)
  - [ ] 1.1 Add `getLastInteractionDate` to InteractionService or RelationshipService
  - [ ] 1.2 Query most recent Note, Meeting, Call, or Activity entity related to contact
  - [ ] 1.3 Return null if no interactions exist

- [ ] Task 2: Create frontend hook for interaction date (AC: #1, #2)
  - [ ] 2.1 Create `useLastInteraction` hook
  - [ ] 2.2 Fetch and cache last interaction date
  - [ ] 2.3 Format date as "X days ago" or specific date

- [ ] Task 3: Add to ContactDetail page (AC: #1, #3)
  - [ ] 3.1 Display last interaction in contact header/summary
  - [ ] 3.2 Show "No interactions recorded" for contacts without history
  - [ ] 3.3 Style appropriately with icon

- [ ] Task 4: Add to search results and contact list (AC: #2)
  - [ ] 4.1 Include last_interaction_date in contact list queries
  - [ ] 4.2 Display in VirtualizedContactTable columns
  - [ ] 4.3 Display in CommandPalette search results (Story 3.3)

- [ ] Task 5: Update on new observations (AC: #4)
  - [ ] 5.1 Trigger last interaction refresh when note is saved
  - [ ] 5.2 Use existing observation/note save hooks
  - [ ] 5.3 Invalidate cached interaction date

- [ ] Task 6: Write tests
  - [ ] 6.1 Test service method for date calculation
  - [ ] 6.2 Test hook with various interaction scenarios
  - [ ] 6.3 Test empty state display
  - [ ] 6.4 Test date formatting

## Dev Notes

### Architecture Compliance

- **Entity Types**: Note, Meeting, Call, Activity are all entities in KG
- **Relations**: Interactions are linked via relations (has_note, has_meeting, etc.)
- **Query Pattern**: Query relations from contact, find latest created_at

### Key Implementation Patterns

```typescript
// Query to find last interaction
// Get all related entities of type Note, Meeting, Call, Activity
// Sort by created_at DESC, take first

interface LastInteraction {
  date: string;
  type: 'note' | 'meeting' | 'call' | 'activity' | 'email';
  summary?: string;
}
```

### Existing Services to Leverage

- `src/services/kg/RelationshipServiceFacade.ts` - traverse relations
- `src/electron/handlers/migrated/interactionHandlers.ts` - interaction queries
- `src/renderer/src/hooks/domain/useContactNotes.ts` - reference pattern

### Date Formatting

Use existing date-fns or built-in Intl for relative dates:

```typescript
import { formatDistanceToNow } from 'date-fns';
// "3 days ago", "2 weeks ago", etc.
```

### Project Structure Notes

- Service: Add method to existing InteractionService
- Hook: `src/renderer/src/hooks/domain/useLastInteraction.ts`
- Component: `src/renderer/src/components/shared/LastInteractionBadge.tsx`

### Testing Standards

- Unit tests for date calculation logic
- Component tests for display variants
- Integration tests for real-time updates

### References

- [Source: src/services/kg/RelationshipService.types.ts - relation traversal]
- [Source: src/renderer/src/hooks/domain/useContactNotes.ts - hook pattern]
- [Source: Epic 3 - relationship freshness requirement]

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
