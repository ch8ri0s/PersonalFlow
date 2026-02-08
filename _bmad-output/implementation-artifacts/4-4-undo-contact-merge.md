# Story 4.4: Undo Contact Merge

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to undo a merge operation and restore the original contacts,
So that I can recover from incorrect merges.

## Acceptance Criteria

1. **Given** I just merged contacts **When** I click "Undo" in the success toast within 30 seconds **Then** the merge is reversed **And** both original contacts are restored with their original data

2. **Given** I merged contacts some time ago **When** I go to the audit log or merge history **Then** I see past merge operations with option to "Undo Merge"

3. **Given** I undo a merge **When** the undo executes **Then** both original contacts are restored **And** their original relationships are restored **And** their original observations are restored **And** an audit log entry records the undo action

4. **Given** the merged contact was modified after the merge **When** I undo the merge **Then** I am warned that post-merge changes may be lost **And** I can choose to proceed or cancel the undo

5. **Given** a merge involved more than 2 contacts **When** I undo the merge **Then** all original contacts are restored separately

## Tasks / Subtasks

- [ ] Task 1: Implement immediate undo from toast (AC: #1)
  - [ ] 1.1: Wire success toast "Undo" button to merge:undo IPC
  - [ ] 1.2: Store merge ID in toast action closure
  - [ ] 1.3: Show loading state during undo
  - [ ] 1.4: Navigate to restored contact(s) on success
  - [ ] 1.5: Handle undo failure gracefully

- [ ] Task 2: Create MergeHistory view (AC: #2)
  - [ ] 2.1: Wire MergeHistoryView to merge:get-history IPC
  - [ ] 2.2: Display merge entries with timestamp, entities, user
  - [ ] 2.3: Add undo button for each undoable entry
  - [ ] 2.4: Show "undone" status for already-undone merges
  - [ ] 2.5: Add pagination for large history

- [ ] Task 3: Implement undo with snapshot restoration (AC: #3)
  - [ ] 3.1: Verify MergeSnapshotService restores entity data
  - [ ] 3.2: Verify relationship restoration from snapshots
  - [ ] 3.3: Verify observation restoration
  - [ ] 3.4: Record undo action in merge_history table

- [ ] Task 4: Implement post-merge modification warning (AC: #4)
  - [ ] 4.1: Check if merged entity updated_at > merge timestamp
  - [ ] 4.2: Show warning dialog with changes summary
  - [ ] 4.3: Allow user to proceed or cancel
  - [ ] 4.4: Record warning acknowledgment if proceed

- [ ] Task 5: Handle N-way merge undo (AC: #5)
  - [ ] 5.1: Restore all original entities from snapshots
  - [ ] 5.2: Restore all original relationships
  - [ ] 5.3: Show success message with count of restored contacts
  - [ ] 5.4: Navigate to duplicates page after N-way undo

- [ ] Task 6: Test coverage
  - [ ] 6.1: Unit tests for undo within 30 seconds
  - [ ] 6.2: Unit tests for merge history retrieval
  - [ ] 6.3: Unit tests for post-modification warning
  - [ ] 6.4: Integration test for N-way undo

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What                         | Location                                                               | Use Instead Of  |
| ---------------------------- | ---------------------------------------------------------------------- | --------------- |
| EntityMergeService.undoMerge | `src/services/kg/workflows/EntityMergeService.ts`                      | New undo logic  |
| MergeSnapshotService         | `src/services/kg/workflows/merge/MergeSnapshotService.ts`              | New snapshots   |
| MergeHistoryService          | `src/services/kg/workflows/merge/MergeHistoryService.ts`               | New history     |
| ContactSnapshotRepository    | `src/repositories/ContactSnapshotRepository.ts`                        | New repository  |
| MergeHistoryRepository       | `src/repositories/MergeHistoryRepository.ts`                           | New repository  |
| merge:undo handler           | `src/electron/handlers/migrated/mergeHandlers.ts`                      | New IPC handler |
| MergeHistoryView             | `src/renderer/src/components/DuplicateManagement/MergeHistoryView.tsx` | New history UI  |
| useMergeUndo hook            | `src/renderer/src/hooks/mergeOperations/useMergeUndo.ts`               | New hook        |
| useMergeHistory hook         | `src/renderer/src/hooks/mergeOperations/useMergeHistory.ts`            | New hook        |

### CRITICAL: Undo Infrastructure Exists

The undo system is **fully implemented** in the backend. This story focuses on:

1. **Wiring** frontend components to backend undo
2. **Handling** the post-modification warning case
3. **Polish** for merge history browsing

**Existing Service Architecture:**

```typescript
// EntityMergeService undo flow
async undoMerge(mergeId: string): Promise<ServiceResult<UndoResult>> {
  return this.transactionManager.runInTransaction(async (tx) => {
    // 1. Find merge history entry
    const history = await this.historyRepo.findById(mergeId);
    if (!history || history.is_undone) {
      return { success: false, error: 'Merge not found or already undone' };
    }

    // 2. Get snapshots for all source entities
    const snapshots = await this.snapshotRepo.findByMergeId(mergeId);

    // 3. Restore each original entity
    for (const snapshot of snapshots) {
      await this.restoreFromSnapshot(snapshot, tx);
    }

    // 4. Hard-delete the merged entity (or revert soft-delete)
    await this.entityRepo.hardDelete(history.target_entity_id, tx);

    // 5. Mark merge as undone
    await this.historyRepo.markAsUndone(mergeId, { reason: 'User requested' }, tx);

    return {
      success: true,
      data: { restoredEntityIds: snapshots.map(s => s.entity_id) }
    };
  });
}
```

### Snapshot Structure

```typescript
// From ContactSnapshotRepository
interface ContactSnapshot {
  id: string;
  entity_id: string;
  entity_type: string;
  snapshot_data: {
    // Complete entity properties at time of merge
    first_name: string;
    last_name: string;
    job_title: string;
    // ... all entity properties
  };
  snapshot_relationships: Array<{
    relation_id: string;
    relation_type: string;
    target_entity_id: string;
    properties?: Record<string, unknown>;
    direction: 'outgoing' | 'incoming';
  }>;
  merge_history_id: string;
  created_at: string;
  expires_at: string; // 90-day TTL
}
```

### IPC Operations (Existing)

```typescript
// From mergeOperations.ts
interface MergeOperations {
  undo: (mergeId: string) => Promise<ServiceResult<UndoResult>>;

  canUndo: (mergeId: string) => Promise<ServiceResult<CanUndoResult>>;

  getHistory: (params?: {
    entityId?: string;
    limit?: number;
    offset?: number;
  }) => Promise<
    ServiceResult<{
      entries: MergeHistoryEntry[];
      total: number;
      hasMore: boolean;
    }>
  >;
}

interface UndoResult {
  success: boolean;
  restoredEntityIds: string[];
  deletedMergeId: string;
  message: string;
}

interface CanUndoResult {
  canUndo: boolean;
  reason?: string;
  deadline?: string; // Snapshot expiration
  snapshotAvailable: boolean;
}
```

### Merge History Entry

```typescript
interface MergeHistoryEntry {
  mergeId: string;
  resultingEntityId: string;
  mergedEntityIds: string[];
  entityType: string;
  performedAt: string;
  performedBy?: string;
  canUndo: boolean;
  undoDeadline?: string; // When snapshots expire
  snapshotId?: string;
  metadata?: {
    fieldSelections?: Record<string, string>;
    relationshipCount?: number;
    observationCount?: number;
  };
  isUndone?: boolean;
  undoneAt?: string;
}
```

### Post-Modification Warning Dialog

```tsx
// Check if merged entity was modified after merge
interface PostMergeModification {
  hasModifications: boolean;
  modifiedFields: string[];
  lastModifiedAt: string;
  mergedAt: string;
}

// Warning dialog content
<AlertDialog open={showWarning}>
  <AlertDialogContent>
    <AlertDialogHeader>
      <AlertDialogTitle>{t('merge.undoWarningTitle')}</AlertDialogTitle>
      <AlertDialogDescription>
        {t('merge.undoWarningDescription', {
          count: modifications.modifiedFields.length,
          lastModified: formatDate(modifications.lastModifiedAt),
        })}
        <ul className="mt-2 list-disc pl-4">
          {modifications.modifiedFields.map((field) => (
            <li key={field}>{formatFieldName(field)}</li>
          ))}
        </ul>
      </AlertDialogDescription>
    </AlertDialogHeader>
    <AlertDialogFooter>
      <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
      <AlertDialogAction onClick={proceedWithUndo}>
        {t('merge.undoAnyway')}
      </AlertDialogAction>
    </AlertDialogFooter>
  </AlertDialogContent>
</AlertDialog>;
```

### Immediate Undo from Toast

```tsx
// Using useMergeNotifications from Story 4.3
const showMergeSuccess = (result: MergeResult) => {
  toast.custom(
    (t) => (
      <div className="flex items-center gap-4 bg-white p-4 rounded-lg shadow-lg">
        <CheckCircle className="h-5 w-5 text-green-500" />
        <span>
          {t('merge.success', { count: result.mergedEntityIds.length })}
        </span>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            handleUndo(result.mergeId);
            toast.dismiss(t);
          }}
        >
          {t('common.undo')}
        </Button>
      </div>
    ),
    { duration: 30000 } // 30 seconds as per AC #1
  );
};
```

### Database Schema (Existing)

**contact_snapshots table:**

```sql
CREATE TABLE contact_snapshots (
  id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  snapshot_data JSON NOT NULL,        -- Complete entity state
  snapshot_relationships JSON,         -- Relations at snapshot time
  merge_history_id TEXT,              -- Link to merge operation
  snapshot_reason TEXT,               -- 'pre_merge' | 'manual'
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME,                -- 90-day TTL default
  FOREIGN KEY (merge_history_id) REFERENCES merge_history(id)
);

CREATE INDEX idx_snapshots_merge ON contact_snapshots(merge_history_id);
CREATE INDEX idx_snapshots_entity ON contact_snapshots(entity_id);
CREATE INDEX idx_snapshots_expires ON contact_snapshots(expires_at);
```

### Snapshot Immutability

**ContactSnapshotRepository enforces immutability:**

```typescript
// From ContactSnapshotRepository
class ContactSnapshotRepository extends BaseRepository<ContactSnapshot> {
  async update(): Promise<never> {
    throw new Error('Snapshots are immutable and cannot be updated');
  }

  // Only create and find operations are allowed
  async create(data: CreateSnapshotParams): Promise<ContactSnapshot>;
  async findById(id: string): Promise<ContactSnapshot | null>;
  async findByMergeId(mergeId: string): Promise<ContactSnapshot[]>;
  async findByEntityId(entityId: string): Promise<ContactSnapshot[]>;

  // Cleanup expired snapshots
  async deleteExpired(): Promise<number>;
}
```

### Naming Conventions

**Backend/Database (snake_case):**

- `merge_history_id`, `snapshot_data`, `expires_at`, `is_undone`, `undone_at`

**Frontend (camelCase):**

- `mergeHistoryId`, `snapshotData`, `expiresAt`, `isUndone`, `undoneAt`

### Files to Modify

```
src/renderer/src/components/DuplicateManagement/MergeHistoryView.tsx
src/renderer/src/components/DuplicateManagement/useMergeNotifications.ts
src/renderer/src/hooks/mergeOperations/useMergeUndo.ts
src/renderer/src/hooks/mergeOperations/useMergeHistory.ts
```

### Files to Create

```
src/renderer/src/components/DuplicateManagement/UndoWarningDialog.tsx
tests/unit/hooks/mergeOperations/useMergeUndo.test.ts
tests/unit/components/DuplicateManagement/MergeHistoryView.test.tsx
tests/integration/undo-merge.test.ts
```

### Translation Keys Needed

```json
{
  "merge": {
    "success": "Merged {{count}} contacts",
    "undone": "Merge undone successfully",
    "undoFailed": "Could not undo merge",
    "undoWarningTitle": "Undo Merge",
    "undoWarningDescription": "The merged contact has been modified since the merge. {{count}} field(s) were changed on {{lastModified}}.",
    "undoAnyway": "Undo Anyway",
    "snapshotExpired": "Cannot undo - snapshot has expired",
    "alreadyUndone": "This merge has already been undone",
    "historyTitle": "Merge History",
    "restoredContacts": "Restored {{count}} contacts"
  }
}
```

### Testing Requirements

**Required Tests:**

1. Undo within 30 seconds restores contacts
2. Undo after 30 seconds still works (if snapshot exists)
3. Undo fails gracefully when snapshot expired
4. Merge history shows past merges
5. Undo button disabled for already-undone merges
6. Post-modification warning displays correctly
7. Proceeding with warning completes undo
8. Canceling warning aborts undo
9. N-way merge undo restores all contacts
10. Audit log entry created for undo

### API Contract

**Undo Request:**

```typescript
interface UndoMergeRequest {
  mergeId: string;
  acknowledgeModifications?: boolean; // User confirmed warning
}
```

**Undo Response:**

```typescript
interface UndoMergeResponse {
  success: boolean;
  restoredEntityIds: string[];
  deletedMergeId: string;
  message: string;
}
```

### Dependencies

- **Story 4.3:** Merge creates the history entries and snapshots

### Pre-mortem Risk Analysis

| Risk                     | Severity | Mitigation                                    |
| ------------------------ | -------- | --------------------------------------------- |
| Snapshot expired         | High     | Check canUndo before UI, show expiration date |
| Data loss on undo        | High     | Warning dialog for post-merge changes         |
| Orphaned relationships   | Medium   | Restore relationships from snapshot           |
| N-way undo complexity    | Medium   | Clear UI showing all contacts restored        |
| Concurrent modifications | Low      | Check updated_at before undo                  |

### Undo Integrity Requirement (NFR-D4)

**Undo merge must restore both entities with pre-merge relationships:**

```typescript
// Verification in undoMerge
async undoMerge(mergeId: string): Promise<ServiceResult<UndoResult>> {
  const history = await this.historyRepo.findById(mergeId);
  const snapshots = await this.snapshotRepo.findByMergeId(mergeId);

  // Verify we have snapshots for ALL source entities
  const missingSnapshots = history.source_entity_ids.filter(
    id => !snapshots.some(s => s.entity_id === id)
  );

  if (missingSnapshots.length > 0) {
    return {
      success: false,
      error: `Missing snapshots for entities: ${missingSnapshots.join(', ')}`
    };
  }

  // Proceed with restoration...
}
```

### References

- [Source: src/services/kg/workflows/EntityMergeService.ts:undoMerge] - Undo logic
- [Source: src/services/kg/workflows/merge/MergeSnapshotService.ts] - Snapshot handling
- [Source: src/repositories/ContactSnapshotRepository.ts] - Snapshot storage
- [Source: src/repositories/MergeHistoryRepository.ts] - History storage
- [Source: _bmad-output/planning-artifacts/epics.md#Story 4.4] - Requirements
- [FR9] - Undo contact merge
- [NFR-D4] - Undo merge integrity

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List
