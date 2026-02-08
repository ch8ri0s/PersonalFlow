# Story 5.4: Review Gmail Suggestions

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to review and approve contacts discovered from Gmail,
So that I control what enters my Knowledge Graph.

## Acceptance Criteria

1. **Given** contacts have been discovered from Gmail **When** I open the Suggestions Inbox **Then** I see Gmail-sourced contacts in a dedicated section **And** each suggestion shows name, email, inferred company, and confidence

2. **Given** I am reviewing a Gmail suggestion **When** I click "Approve" **Then** the contact is created in the Knowledge Graph **And** any associated company relationships are created **And** the suggestion is removed from the inbox

3. **Given** I have many Gmail suggestions **When** I want to approve multiple at once **Then** I can select multiple suggestions and batch approve **And** I can filter suggestions by confidence level

4. **Given** I click "Dismiss" on a suggestion **When** the action completes **Then** the suggestion is removed from the inbox **And** it is not added to the Knowledge Graph **And** that email address is remembered to avoid re-suggesting

## Tasks / Subtasks

- [ ] Task 1: Create SuggestionsInbox page (AC: #1, #3)
  - [ ] 1.1: Create `src/renderer/src/pages/SuggestionsInboxPage.tsx`
  - [ ] 1.2: Add route to React Router configuration
  - [ ] 1.3: Create sidebar navigation item for Suggestions Inbox
  - [ ] 1.4: Implement Gmail section with source badge
  - [ ] 1.5: Add empty state for no suggestions

- [ ] Task 2: Create SuggestionCard component (AC: #1, #2, #4)
  - [ ] 2.1: Create `src/renderer/src/components/suggestions/SuggestionCard.tsx`
  - [ ] 2.2: Display name, email, company, and confidence badge
  - [ ] 2.3: Add "Approve" button with loading state
  - [ ] 2.4: Add "Dismiss" button with confirmation
  - [ ] 2.5: Show source icon (Gmail, manual, etc.)

- [ ] Task 3: Implement suggestion approval flow (AC: #2)
  - [ ] 3.1: Create `useSuggestionApproval` hook
  - [ ] 3.2: Add `suggestion:approve` IPC handler
  - [ ] 3.3: Create contact entity in KG on approval
  - [ ] 3.4: Create company entity if new company suggested
  - [ ] 3.5: Create `works_at` relationship if company linked
  - [ ] 3.6: Remove suggestion from inbox after approval

- [ ] Task 4: Implement batch operations (AC: #3)
  - [ ] 4.1: Add checkbox selection to SuggestionCard
  - [ ] 4.2: Create bulk action toolbar (Approve All Selected, Dismiss All Selected)
  - [ ] 4.3: Add `suggestion:batch-approve` IPC handler
  - [ ] 4.4: Implement progress indicator for batch operations
  - [ ] 4.5: Show success/error summary after batch completion

- [ ] Task 5: Implement filtering and sorting (AC: #3)
  - [ ] 5.1: Create confidence level filter (High >80%, Medium 50-80%, Low <50%)
  - [ ] 5.2: Add source filter (Gmail, Manual, etc.)
  - [ ] 5.3: Add sort options (confidence, date discovered, name)
  - [ ] 5.4: Persist filter preferences in local storage

- [ ] Task 6: Implement dismissal with blocklist (AC: #4)
  - [ ] 6.1: Create dismissed email blocklist in database
  - [ ] 6.2: Add `suggestion:dismiss` IPC handler
  - [ ] 6.3: Add email to blocklist on dismissal
  - [ ] 6.4: Check blocklist during future scans
  - [ ] 6.5: Add "View Dismissed" section for recovery (optional)

- [ ] Task 7: Add confidence indicators (AC: #1)
  - [ ] 7.1: Use existing ConfidenceBadge component from Epic 2
  - [ ] 7.2: Show confidence for name extraction
  - [ ] 7.3: Show confidence for company association
  - [ ] 7.4: Add tooltip explaining confidence factors

- [ ] Task 8: Test coverage
  - [ ] 8.1: Unit tests for SuggestionCard component
  - [ ] 8.2: Unit tests for useSuggestionApproval hook
  - [ ] 8.3: Unit tests for batch operations
  - [ ] 8.4: Unit tests for suggestion handlers
  - [ ] 8.5: Integration test for approval flow

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What                      | Location                                                      | Use Instead Of             |
| ------------------------- | ------------------------------------------------------------- | -------------------------- |
| ServiceResult pattern     | `src/types/ServiceResult.ts`                                  | Custom error handling      |
| ConfidenceBadge           | `src/renderer/src/components/ai/ConfidenceBadge.tsx`          | New confidence UI          |
| EntityServiceFacade       | `src/services/kg/EntityServiceFacade.ts`                      | Custom entity creation     |
| RelationshipServiceFacade | `src/services/kg/RelationshipServiceFacade.ts`                | Custom relation creation   |
| SuggestionService         | Story 5.2 creates this                                        | Custom suggestion handling |
| BulkApproveConfirmDialog  | `src/renderer/src/components/ai/BulkApproveConfirmDialog.tsx` | New bulk dialog            |
| useSuggestions hook       | `src/renderer/src/hooks/ai/useSuggestions.ts`                 | New suggestion hook        |

### CRITICAL: Architecture Decisions Already Made

From `architecture.md`:

- **Human Confirmation Required**: AI-suggested changes require human approval (FR30)
- **Batch Operations**: Support bulk approve/dismiss
- **Confidence Display**: Show AI confidence indicators (Epic 2)
- **Privacy First**: User controls what enters their KG

### Existing Suggestion Infrastructure (Epic 2)

Epic 2 created the AI suggestion infrastructure that this story extends:

```typescript
// Existing components to reuse
import { ConfidenceBadge } from '@/components/ai/ConfidenceBadge';
import { BulkApproveConfirmDialog } from '@/components/ai/BulkApproveConfirmDialog';
import { useSuggestions } from '@/hooks/ai/useSuggestions';

// Existing repository
import { AISuggestionRepository } from '@/repositories/AISuggestionRepository';
```

### SuggestionCard Design

```typescript
// src/renderer/src/components/suggestions/SuggestionCard.tsx
interface SuggestionCardProps {
  suggestion: {
    id: string;
    source: 'gmail' | 'manual' | 'ai';
    email: string;
    name?: string;
    company?: {
      name: string;
      isNew: boolean;
      matchConfidence: number;
    };
    confidence: number;
    discoveredAt: Date;
  };
  selected: boolean;
  onSelect: (id: string) => void;
  onApprove: (id: string) => Promise<void>;
  onDismiss: (id: string) => Promise<void>;
}
```

### Approval Flow

```typescript
// src/renderer/src/hooks/suggestions/useSuggestionApproval.ts
interface ApprovalResult {
  contactId: string;
  companyId?: string;
  relationId?: string;
}

async function approveSuggestion(
  suggestionId: string
): Promise<ServiceResult<ApprovalResult>> {
  // 1. Get suggestion details
  // 2. Create contact entity
  // 3. Create or link company entity
  // 4. Create works_at relationship
  // 5. Remove suggestion from inbox
  // 6. Return created entity IDs
}
```

### Architecture Compliance

**Naming Conventions (CRITICAL):**

- Backend fields: `snake_case` (suggestion_id, discovered_at)
- Frontend props: `camelCase` (suggestionId, discoveredAt)
- Transform at IPC boundary

**Accessibility Requirements:**

- Keyboard navigation for suggestion list
- Screen reader announcements for actions
- Focus management after approve/dismiss
- DialogDescription for confirmation modals

**React Keys:**

- Use `suggestion.id` as key, NEVER array index

### Dependency on Previous Stories

- **Story 5.2**: SuggestionService must be implemented
- **Story 5.3**: Company extraction must be working
- **Epic 2**: AI confidence infrastructure must exist

### Files to Create

```
src/renderer/src/pages/SuggestionsInboxPage.tsx
src/renderer/src/components/suggestions/SuggestionCard.tsx
src/renderer/src/components/suggestions/SuggestionFilters.tsx
src/renderer/src/components/suggestions/BatchActionToolbar.tsx
src/renderer/src/hooks/suggestions/useSuggestionApproval.ts
src/renderer/src/hooks/suggestions/useSuggestionFilters.ts
src/electron/handlers/migrated/suggestionHandlers.ts
src/services/kg/SuggestionApprovalService.ts
tests/unit/components/suggestions/SuggestionCard.test.tsx
tests/unit/hooks/useSuggestionApproval.test.ts
tests/unit/handlers/suggestionHandlers.test.ts
tests/unit/services/SuggestionApprovalService.test.ts
```

### Files to Modify

```
src/renderer/src/App.tsx                           # Add route
src/renderer/src/components/layout/Sidebar.tsx     # Add nav item
src/electron/handlers/registerHandlers.ts          # Register handlers
src/main/preload.ts                                # Add IPC channels
```

### Pre-mortem Risk Analysis

| Risk                                      | Severity | Mitigation                                   |
| ----------------------------------------- | -------- | -------------------------------------------- |
| Batch approval fails mid-way              | Medium   | Transaction rollback, show partial success   |
| Duplicate contact created on approval     | Medium   | Check for existing contact before creation   |
| Company relationship wrong                | Low      | Allow editing after approval, show in review |
| Dismissed email re-suggested after rescan | Low      | Proper blocklist persistence and checking    |
| Performance with 1000+ suggestions        | Medium   | Virtual scrolling, pagination                |

### UX Considerations

1. **Clear feedback**: Show toast on approve/dismiss
2. **Undo support**: "Undo dismiss" for 10 seconds
3. **Progress**: Show batch operation progress
4. **Empty state**: Clear message when inbox is empty
5. **Confidence explanation**: Tooltip explaining what affects confidence

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story-5.4] - Acceptance criteria
- [Source: src/renderer/src/components/ai/ConfidenceBadge.tsx] - Confidence UI
- [Source: src/renderer/src/components/ai/BulkApproveConfirmDialog.tsx] - Batch confirm
- [Source: src/hooks/ai/useSuggestions.ts] - Suggestion hook patterns
- [Source: Epic 2 stories] - AI infrastructure patterns

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List
