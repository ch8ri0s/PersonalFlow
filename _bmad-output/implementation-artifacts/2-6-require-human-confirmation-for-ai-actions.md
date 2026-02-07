# Story 2.6: Require Human Confirmation for AI Actions

Status: ready-for-dev

## Story

As a user,
I want all AI suggestions to require my explicit approval,
So that I maintain control over what enters my Knowledge Graph.

## Acceptance Criteria

1. **Given** the AI extracts entities from imported data **When** extraction completes **Then** entities appear in the Suggestions Inbox, not the main contact list **And** no changes are made to the Knowledge Graph without my action

2. **Given** I am viewing an AI suggestion **When** I click "Approve" or "Accept" **Then** the suggestion is applied to the Knowledge Graph **And** an audit log entry is created with timestamp and action type

3. **Given** I am viewing an AI suggestion **When** I click "Dismiss" or "Reject" **Then** the suggestion is removed from the inbox **And** it is not applied to the Knowledge Graph **And** an audit log entry records the dismissal

4. **Given** I want to review suggestions later **When** I click "Defer" or simply leave the suggestion **Then** it remains in the Suggestions Inbox for future review

## Tasks / Subtasks

- [ ] Task 1: Create Suggestions Inbox data model (AC: #1, #4)
  - [ ] 1.1: Design `ai_suggestions` table schema (id, type, payload, status, created_at)
  - [ ] 1.2: Create database migration for ai_suggestions table
  - [ ] 1.3: Define SuggestionStatus enum ('pending', 'approved', 'dismissed', 'deferred')
  - [ ] 1.4: Create AISuggestionRepository for data access

- [ ] Task 2: Implement suggestion staging instead of direct KG insert (AC: #1)
  - [ ] 2.1: Modify EntityExtractionService to stage results to ai_suggestions
  - [ ] 2.2: Ensure no direct entity creation from AI extraction
  - [ ] 2.3: Add source_context field to track extraction origin
  - [ ] 2.4: Link suggestions to parent import operation if applicable

- [ ] Task 3: Implement approval flow with KG insert (AC: #2)
  - [ ] 3.1: Create `suggestion:approve` IPC handler
  - [ ] 3.2: On approval, create entity from suggestion payload
  - [ ] 3.3: Update suggestion status to 'approved'
  - [ ] 3.4: Create audit log entry with action details

- [ ] Task 4: Implement dismissal flow (AC: #3)
  - [ ] 4.1: Create `suggestion:dismiss` IPC handler
  - [ ] 4.2: Update suggestion status to 'dismissed'
  - [ ] 4.3: Retain suggestion record for audit (soft delete)
  - [ ] 4.4: Create audit log entry for dismissal

- [ ] Task 5: Implement deferral/pending state (AC: #4)
  - [ ] 5.1: Keep suggestion in 'pending' status by default
  - [ ] 5.2: Add `suggestion:defer` IPC handler for explicit defer
  - [ ] 5.3: Support bulk operations (approve all, dismiss all)
  - [ ] 5.4: Add filtering/sorting in Suggestions Inbox UI

- [ ] Task 6: Create Suggestions Inbox UI (AC: #1, #2, #3, #4)
  - [ ] 6.1: Create SuggestionsInbox page/panel component
  - [ ] 6.2: Display suggestions with type, preview, confidence
  - [ ] 6.3: Add Approve/Dismiss/Defer action buttons
  - [ ] 6.4: Add navigation to Suggestions Inbox from sidebar

- [ ] Task 7: Implement audit logging (AC: #2, #3)
  - [ ] 7.1: Create audit log entries for all suggestion actions
  - [ ] 7.2: Include timestamp, user_id, action_type, suggestion_id
  - [ ] 7.3: Store original suggestion payload in audit record
  - [ ] 7.4: Ensure audit entries are immutable (append-only)

- [ ] Task 8: Test coverage
  - [ ] 8.1: Unit tests for AISuggestionRepository CRUD
  - [ ] 8.2: Unit tests for approval flow entity creation
  - [ ] 8.3: Integration tests for full suggestion lifecycle
  - [ ] 8.4: Component tests for SuggestionsInbox UI

## Dev Notes

### CRITICAL: This is a BROWNFIELD project - Check for existing suggestion patterns

Review existing codebase for any staging or suggestion patterns before creating new infrastructure.

### Existing Components (CHECK BEFORE CREATING)

| Component               | Location                                                  | Purpose                       |
| ----------------------- | --------------------------------------------------------- | ----------------------------- |
| EntityExtractionService | `src/services/kg/intelligence/EntityExtractionService.ts` | Extraction that needs staging |
| AuditLogService         | (may not exist yet)                                       | Audit logging for actions     |
| AIAssistantPanel        | `src/renderer/src/components/AIAssistant/`                | AI interaction UI             |
| ContactListService      | `src/services/kg/workflows/ContactListService.ts`         | Contact list display          |

### Architecture Compliance

**Suggestions Table Schema:**

```sql
-- Migration: add-ai-suggestions-table
CREATE TABLE ai_suggestions (
  id TEXT PRIMARY KEY,
  suggestion_type TEXT NOT NULL,      -- 'contact', 'company', 'relationship'
  payload TEXT NOT NULL,               -- JSON blob with extracted entity data
  confidence REAL NOT NULL,            -- 0.0 - 1.0
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending', 'approved', 'dismissed', 'deferred'
  source_context TEXT,                 -- 'gmail_import', 'text_extraction', etc.
  parent_operation_id TEXT,            -- Link to import batch if applicable
  reviewed_at TEXT,                    -- Timestamp of action
  reviewed_by TEXT,                    -- User who took action
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_suggestions_status ON ai_suggestions(status);
CREATE INDEX idx_suggestions_type ON ai_suggestions(suggestion_type);
CREATE INDEX idx_suggestions_created ON ai_suggestions(created_at);
```

**Repository Pattern:**

```typescript
// repositories/AISuggestionRepository.ts
interface AISuggestion {
  id: string;
  suggestion_type: 'contact' | 'company' | 'relationship';
  payload: Record<string, unknown>;
  confidence: number;
  status: 'pending' | 'approved' | 'dismissed' | 'deferred';
  source_context?: string;
  parent_operation_id?: string;
  reviewed_at?: string;
  reviewed_by?: string;
  created_at: string;
  updated_at: string;
}

class AISuggestionRepository extends BaseRepository<AISuggestion> {
  async findPending(limit = 50): Promise<AISuggestion[]> {
    return this.db
      .prepare(
        `
      SELECT * FROM ai_suggestions
      WHERE status = 'pending'
      ORDER BY confidence DESC, created_at ASC
      LIMIT ?
    `
      )
      .all(limit);
  }

  async approve(id: string, userId: string): Promise<void> {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `
      UPDATE ai_suggestions
      SET status = 'approved', reviewed_at = ?, reviewed_by = ?, updated_at = ?
      WHERE id = ?
    `
      )
      .run(now, userId, now, id);
  }
}
```

**Approval Service Flow:**

```typescript
// services/SuggestionApprovalService.ts
class SuggestionApprovalService {
  async approveSuggestion(
    suggestionId: string,
    userId: string
  ): Promise<ServiceResult<Entity>> {
    // 1. Get suggestion
    const suggestion = await this.suggestionRepo.findById(suggestionId);
    if (!suggestion) {
      return error('SUGGESTION_NOT_FOUND', 'Suggestion not found');
    }

    // 2. Create entity from payload
    const entity = await this.entityService.createEntity(
      suggestion.suggestion_type,
      suggestion.payload
    );

    // 3. Update suggestion status
    await this.suggestionRepo.approve(suggestionId, userId);

    // 4. Create audit log entry
    await this.auditLog.log({
      action: 'suggestion_approved',
      entity_id: entity.id,
      suggestion_id: suggestionId,
      user_id: userId,
      payload: suggestion.payload,
    });

    return success(entity);
  }
}
```

**Naming Conventions (CRITICAL):**

- Backend/Database: `snake_case` (suggestion_type, source_context, reviewed_at)
- Frontend/React: `camelCase` (suggestionType, sourceContext, reviewedAt)
- IPC channels: `suggestion:approve`, `suggestion:dismiss`, `suggestion:defer`

### Technical Requirements

1. **Data Integrity (NFR-D)**
   - No entity creation without explicit user approval
   - Audit log entries are immutable (append-only)
   - Suggestion records retained for audit (soft delete)
   - Transactional approval (entity + status + audit)

2. **Performance Requirements (NFR-P)**
   - Suggestion list load: <100ms for 100 items
   - Approval action: <200ms
   - Batch operations: <1s for 50 items

3. **Audit Requirements**
   - Every action logged with timestamp
   - Original payload preserved in audit
   - User attribution for all actions
   - Audit log tamper-resistant (NFR-S9)

4. **UI Requirements**
   - Suggestions sorted by confidence (highest first)
   - Clear visual distinction between types
   - Bulk action support (approve/dismiss all)
   - Filter by type, confidence, date

### Testing Requirements

**Test Framework:** Vitest + Testing Library
**Coverage Target:** 80%+ for new code

**Required Tests:**

1. Unit: Extraction results go to suggestions, not entities
2. Unit: Approval creates entity from suggestion
3. Unit: Dismissal updates status but retains record
4. Unit: Audit log entry created for each action
5. Integration: Full suggestion lifecycle (extract → approve → entity)
6. Integration: Bulk approval creates multiple entities
7. Component: SuggestionsInbox displays pending suggestions
8. Component: Action buttons trigger correct handlers

### File Structure Requirements

```
src/
├── database/
│   └── migrations/
│       └── 20260207000000-add-ai-suggestions.ts  # NEW
├── repositories/
│   └── AISuggestionRepository.ts                 # NEW
├── services/
│   └── kg/
│       ├── workflows/
│       │   └── SuggestionApprovalService.ts      # NEW
│       └── intelligence/
│           └── EntityExtractionService.ts        # MODIFY - Stage to suggestions
├── electron/
│   └── handlers/
│       └── migrated/
│           └── suggestionHandlers.ts             # NEW - IPC handlers
└── renderer/
    └── src/
        ├── pages/
        │   └── SuggestionsInbox.tsx              # NEW - Main inbox page
        ├── components/
        │   └── suggestions/
        │       ├── SuggestionCard.tsx            # NEW
        │       ├── SuggestionActions.tsx         # NEW
        │       └── BulkActions.tsx               # NEW
        └── hooks/
            └── useSuggestions.ts                 # NEW - Suggestions data hook
tests/
├── unit/
│   ├── repositories/
│   │   └── AISuggestionRepository.test.ts        # NEW
│   └── services/
│       └── SuggestionApprovalService.test.ts     # NEW
└── integration/
    └── suggestions/
        └── suggestion-lifecycle.integration.test.ts  # NEW
```

### UI Wireframe

```
┌─────────────────────────────────────────────────────────┐
│ Suggestions Inbox                    [Approve All] [×]  │
├─────────────────────────────────────────────────────────┤
│ Filter: [All Types ▾]  [All Confidence ▾]  [Sort: Conf] │
├─────────────────────────────────────────────────────────┤
│ ┌─────────────────────────────────────────────────────┐ │
│ │ 👤 Contact Suggestion               [High] 92%      │ │
│ │ John Smith - Software Engineer                      │ │
│ │ john.smith@techcorp.com                             │ │
│ │ Source: Gmail Import                                │ │
│ │                                                     │ │
│ │ [✓ Approve]  [✕ Dismiss]  [⏸ Defer]                │ │
│ └─────────────────────────────────────────────────────┘ │
│                                                         │
│ ┌─────────────────────────────────────────────────────┐ │
│ │ 🏢 Company Suggestion             [Low • Review] 45%│ │
│ │ TechCorp Inc                                        │ │
│ │ Industry: Unknown                                   │ │
│ │ Source: Text Extraction                             │ │
│ │                                                     │ │
│ │ [✓ Approve]  [✕ Dismiss]  [⏸ Defer]                │ │
│ └─────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────┘
```

### References

- [Source: Architecture.md] - AI requires user confirmation (FR34)
- [Source: PRD] - Suggestions Inbox UX pattern
- [Source: CLAUDE.md#Naming Conventions] - snake_case/camelCase rules
- [Source: Epic 2 description] - Human-in-the-loop for all AI actions
