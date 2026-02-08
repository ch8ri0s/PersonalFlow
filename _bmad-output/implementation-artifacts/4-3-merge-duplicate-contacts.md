# Story 4.3: Merge Duplicate Contacts

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to merge two or more duplicate contacts into a single entity,
So that I have one complete record instead of fragmented data.

## Acceptance Criteria

1. **Given** I am reviewing a duplicate pair **When** I click "Merge" **Then** I see a merge preview showing the combined result **And** I can choose which value to keep for conflicting fields

2. **Given** I confirm a merge **When** the merge executes **Then** a single contact entity remains with the union of all relationships **And** all observations from both contacts are preserved **And** all works_at relationships are preserved without duplicates **And** the secondary contact(s) are deleted

3. **Given** a merge is in progress **When** it completes **Then** I see a success message with "Undo" option **And** an audit log entry is created recording the merge

4. **Given** I want to merge more than 2 contacts **When** I select multiple contacts in the duplicate view **Then** I can merge them all into a single entity

## Tasks / Subtasks

- [ ] Task 1: Wire merge preview to existing UI (AC: #1)
  - [ ] 1.1: Connect MergePreviewPanel to merge:preview IPC
  - [ ] 1.2: Implement field source selection UI
  - [ ] 1.3: Show conflicts with suggested resolutions
  - [ ] 1.4: Update preview on field selection change
  - [ ] 1.5: Display relationship and observation counts

- [ ] Task 2: Implement merge execution flow (AC: #2)
  - [ ] 2.1: Wire "Confirm Merge" button to merge:execute IPC
  - [ ] 2.2: Pass field selections from preview
  - [ ] 2.3: Handle loading state during merge
  - [ ] 2.4: Navigate to merged contact on success

- [ ] Task 3: Handle relationships during merge (AC: #2)
  - [ ] 3.1: Verify EntityMergeService transfers all relationships
  - [ ] 3.2: Deduplicate works_at relationships (same company)
  - [ ] 3.3: Preserve has_email/has_phone relations
  - [ ] 3.4: Transfer knows relationships without duplicates

- [ ] Task 4: Handle observations during merge (AC: #2)
  - [ ] 4.1: Verify MergeOperationsService preserves observations
  - [ ] 4.2: Set entity_id to primary contact for all observations
  - [ ] 4.3: Preserve observation timestamps and order

- [ ] Task 5: Implement success notification with undo (AC: #3)
  - [ ] 5.1: Show success toast with "Undo" action button
  - [ ] 5.2: Store merge ID for undo capability
  - [ ] 5.3: Wire undo button to merge:undo IPC
  - [ ] 5.4: Navigate back to duplicates page after undo

- [ ] Task 6: Implement N-way merge (AC: #4)
  - [ ] 6.1: Enhance NWayMergeView for 3+ contacts
  - [ ] 6.2: Allow primary contact selection
  - [ ] 6.3: Show merge preview with all contacts
  - [ ] 6.4: Execute batch merge with EntityMergeService.mergeWithFieldSelections

- [ ] Task 7: Test coverage
  - [ ] 7.1: Unit tests for merge preview generation
  - [ ] 7.2: Unit tests for relationship deduplication
  - [ ] 7.3: Unit tests for observation transfer
  - [ ] 7.4: Integration test for N-way merge

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What                   | Location                                                            | Use Instead Of  |
| ---------------------- | ------------------------------------------------------------------- | --------------- |
| EntityMergeService     | `src/services/kg/workflows/EntityMergeService.ts`                   | New merge logic |
| MergeOperationsService | `src/services/kg/workflows/merge/MergeOperationsService.ts`         | New operations  |
| MergeValidationService | `src/services/kg/workflows/merge/MergeValidationService.ts`         | New validation  |
| MergeSnapshotService   | `src/services/kg/workflows/merge/MergeSnapshotService.ts`           | New snapshots   |
| MergeHistoryService    | `src/services/kg/workflows/merge/MergeHistoryService.ts`            | New audit trail |
| merge:execute handler  | `src/electron/handlers/migrated/mergeHandlers.ts`                   | New IPC handler |
| NWayMergeView          | `src/renderer/src/components/DuplicateManagement/NWayMergeView.tsx` | New N-way UI    |
| useMergeExecution hook | `src/renderer/src/hooks/mergeOperations/useMergeExecution.ts`       | New hook        |

### CRITICAL: Full Merge Infrastructure Exists

The merge system is **fully implemented** in the backend. This story focuses on:

1. **Wiring** frontend components to backend services
2. **Handling** edge cases in relationship deduplication
3. **Polish** for user experience

**Existing Service Architecture:**

```typescript
// EntityMergeService orchestrates merge with 4 helper services:
class EntityMergeService {
  constructor(
    private validation: MergeValidationService,
    private snapshot: MergeSnapshotService,
    private history: MergeHistoryService,
    private operations: MergeOperationsService
  ) {}

  async mergeEntities(params: MergeParams): Promise<ServiceResult<MergeResult>>;
  async previewMerge(
    params: PreviewParams
  ): Promise<ServiceResult<MergePreview>>;
  async undoMerge(mergeId: string): Promise<ServiceResult<UndoResult>>;
  async mergeWithFieldSelections(
    params: NWayMergeParams
  ): Promise<ServiceResult<MergeResult>>;
}
```

### Merge Workflow Steps (Already Implemented)

1. **Validate** - Check entities exist, same type, not already merged
2. **Snapshot** - Create pre-merge snapshots for undo
3. **Merge Properties** - Apply field selections or merge strategy
4. **Transfer Relations** - Move all relationships to primary entity
5. **Transfer Observations** - Move all observations to primary entity
6. **Soft Delete** - Mark duplicates as deleted (is_current = 0)
7. **Record History** - Create audit trail entry
8. **Return Result** - Include merge ID for undo

### IPC Operations (Existing)

```typescript
// From mergeOperations.ts
interface MergeOperations {
  preview: (params: {
    primaryEntityId: string;
    duplicateEntityIds: string[];
    fieldSelections?: Record<string, string>;
  }) => Promise<ServiceResult<MergePreview>>;

  execute: (params: {
    primaryEntityId: string;
    duplicateEntityIds: string[];
    fieldSelections: Record<string, string>;
    createSnapshot?: boolean; // Default true
  }) => Promise<ServiceResult<MergeResult>>;

  undo: (mergeId: string) => Promise<ServiceResult<UndoResult>>;

  canUndo: (mergeId: string) => Promise<ServiceResult<CanUndoResult>>;
}
```

### Merge Preview Interface

```typescript
interface MergePreview {
  primaryEntityId: string;
  duplicateEntityIds: string[];
  resultingEntity: Record<string, unknown>; // Preview of merged data
  conflicts: MergeFieldConflict[]; // Fields needing selection
  fieldSources: Record<string, string>; // field -> sourceEntityId
  relationshipsToTransfer: number; // Count
  observationsToMerge: number; // Count
  warnings: string[]; // E.g., "Duplicate emails found"
}

interface MergeFieldConflict {
  fieldName: string;
  primaryValue: unknown;
  duplicateValues: Array<{
    entityId: string;
    value: unknown;
  }>;
  suggestedSource: string; // Entity ID of suggested value
  suggestionReason?: string; // E.g., "Most recently updated"
}
```

### Relationship Deduplication Logic

```typescript
// From MergeOperationsService
async transferRelationships(
  primaryId: string,
  duplicateIds: string[],
  transaction: SQLiteTransaction
): Promise<number> {
  let transferred = 0;

  for (const duplicateId of duplicateIds) {
    // Get relations from duplicate
    const relations = await this.relationRepo.findByEntityId(duplicateId);

    for (const relation of relations) {
      // Skip if same relationship already exists on primary
      const existingOnPrimary = await this.relationRepo.findByTypeAndTarget(
        primaryId,
        relation.relation_type,
        relation.to_entity_id === duplicateId ? relation.from_entity_id : relation.to_entity_id
      );

      if (!existingOnPrimary) {
        // Transfer relation to primary
        await this.relationRepo.updateEntityId(
          relation.id,
          duplicateId,
          primaryId,
          transaction
        );
        transferred++;
      }
    }
  }

  return transferred;
}
```

### N-Way Merge Flow

```typescript
// Multiple contacts merged into one primary
interface NWayMergeParams {
  primaryEntityId: string;
  duplicateEntityIds: string[]; // 2+ duplicates
  fieldSelections: Record<string, string>; // field -> sourceEntityId
  relationshipHandling: 'merge_all' | 'primary_only' | 'manual';
}

// UI Flow:
// 1. Select primary contact (receives merged data)
// 2. Review field-by-field, select source for each
// 3. Preview merged result
// 4. Confirm merge
// 5. All duplicates soft-deleted, relationships transferred
```

### Success Toast with Undo

```tsx
// Using useMergeNotifications hook
const { showMergeSuccess } = useMergeNotifications();

const handleMergeComplete = (result: MergeResult) => {
  showMergeSuccess({
    mergeId: result.mergeId,
    mergedCount: result.mergedEntityIds.length,
    onUndo: async () => {
      const undoResult = await window.kg.merge.undo(result.mergeId);
      if (undoResult.success) {
        navigate('/duplicates');
        toast.success(t('merge.undone'));
      }
    },
  });

  // Navigate to merged contact
  navigate(`/contacts/${result.resultingEntityId}`);
};
```

### Database Schema (Existing)

**merge_history table:**

```sql
CREATE TABLE merge_history (
  id TEXT PRIMARY KEY,
  source_entity_ids JSON,       -- ["uuid1", "uuid2", ...]
  target_entity_id TEXT,        -- Result entity ID
  field_selections JSON,        -- { "firstName": "uuid1", ... }
  relationship_handling JSON,   -- How relations were merged
  merge_strategy TEXT,          -- 'manual' | 'auto' | 'ai_assisted'
  merged_at DATETIME,
  merged_by TEXT,
  is_undone BOOLEAN DEFAULT 0,
  undone_at DATETIME,
  undone_by TEXT,
  undo_reason TEXT,
  duplicate_group_id TEXT       -- Link to duplicate group
);

CREATE INDEX idx_merge_history_target ON merge_history(target_entity_id);
CREATE INDEX idx_merge_history_undone ON merge_history(is_undone);
```

### Naming Conventions

**Backend/Database (snake_case):**

- `source_entity_ids`, `target_entity_id`, `field_selections`, `merged_at`

**Frontend (camelCase):**

- `sourceEntityIds`, `targetEntityId`, `fieldSelections`, `mergedAt`

### Files to Modify

```
src/renderer/src/components/DuplicateManagement/MergePreviewPanel.tsx
src/renderer/src/components/DuplicateManagement/NWayMergeView.tsx
src/renderer/src/components/ContactIntelligence/DuplicateMergeModal.tsx
src/renderer/src/hooks/mergeOperations/useMergeExecution.ts
```

### Files to Create

```
tests/unit/hooks/mergeOperations/useMergeExecution.test.ts
tests/unit/components/DuplicateManagement/NWayMergeView.test.tsx
tests/integration/merge-flow.test.ts
```

### Testing Requirements

**Required Tests:**

1. Preview shows correct field conflicts
2. Field selection updates preview correctly
3. Merge transfers all relationships
4. Duplicate relationships are deduplicated
5. All observations are preserved
6. Merge history entry is created
7. Undo button appears in success toast
8. Undo restores original contacts
9. N-way merge handles 3+ contacts
10. Error handling for failed merges

### API Contract

**Merge Execute Request:**

```typescript
interface MergeExecuteRequest {
  primaryEntityId: string;
  duplicateEntityIds: string[];
  fieldSelections: Record<string, string>;
  createSnapshot?: boolean; // Default true
}
```

**Merge Execute Response:**

```typescript
interface MergeExecuteResponse {
  mergeId: string;
  resultingEntityId: string;
  mergedEntityIds: string[];
  fieldSelections: Record<string, string>;
  relationshipsTransferred: number;
  observationsMerged: number;
  timestamp: string;
  snapshotId?: string;
}
```

### Dependencies

- **Story 4.1:** Duplicates detected to merge
- **Story 4.2:** Duplicate review provides merge trigger

### Pre-mortem Risk Analysis

| Risk                           | Severity | Mitigation                                    |
| ------------------------------ | -------- | --------------------------------------------- |
| Relationship loss during merge | Critical | Snapshot before merge, verify transfer        |
| Observation loss               | Critical | Transfer all, verify count                    |
| Duplicate relationships        | Medium   | Deduplication logic in MergeOperationsService |
| N-way merge complexity         | Medium   | Preview before confirm, clear UI              |
| Undo window expiration         | Low      | 90-day snapshot retention, warn user          |

### Atomicity Requirement (NFR-D3)

**Merge must complete fully or roll back entirely:**

```typescript
// Transaction wrapper in EntityMergeService
async mergeEntities(params: MergeParams): Promise<ServiceResult<MergeResult>> {
  return this.transactionManager.runInTransaction(async (tx) => {
    // All operations use same transaction
    const snapshot = await this.snapshot.create(params.duplicateEntityIds, tx);
    const merged = await this.operations.merge(params, tx);
    const history = await this.history.record(merged, tx);

    return { success: true, data: merged };
  });
  // Transaction commits if no errors, rolls back otherwise
}
```

### References

- [Source: src/services/kg/workflows/EntityMergeService.ts] - Main merge service
- [Source: src/services/kg/workflows/merge/] - Helper services
- [Source: src/electron/handlers/migrated/mergeHandlers.ts] - IPC handlers
- [Source: src/renderer/src/ipc/operations/mergeOperations.ts] - Frontend types
- [Source: _bmad-output/planning-artifacts/epics.md#Story 4.3] - Requirements
- [FR4] - Merge duplicate contacts
- [NFR-D3] - Merge atomicity

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List
