# Quickstart: Merge Field Selection Implementation

**Feature**: 004-merge-field-selection
**Date**: 2025-12-07

## Overview

This guide provides step-by-step implementation instructions for the Merge Field Selection feature. Follow the order below for TDD-compliant development.

---

## Phase 1: Backend Service Layer

### 1.1 Create MergeFieldSelectionService

**File**: `src/services/kg/workflows/merge/MergeFieldSelectionService.ts`

**Purpose**: Handle field de-duplication, option generation, and selection validation.

**Key Methods**:
```typescript
class MergeFieldSelectionService extends BaseService {
  // Generate field options from candidates
  generateFieldOptions(candidates: Entity[]): FieldSelectionOptions;

  // Generate relation options (emails/phones)
  generateRelationOptions(
    candidates: Entity[],
    relations: Relation[]
  ): { emails: RelationOption[]; phones: RelationOption[] };

  // Validate user selections
  validateSelections(selections: MergeFieldSelections): ValidationResult;

  // Build preview from selections
  buildPreview(
    selections: MergeFieldSelections,
    options: FieldSelectionOptions
  ): MergePreview;
}
```

**Test First**: `tests/unit/services/kg/workflows/merge/MergeFieldSelectionService.test.ts`

### 1.2 Extend EntityMergeService

**File**: `src/services/kg/workflows/EntityMergeService.ts`

**Changes**:
1. Add new method `mergeWithFieldSelections()`
2. Accept `MergeFieldSelections` parameter
3. Call `MergeOperationsService.mergeRelationsSelectively()`

**Key Addition**:
```typescript
async mergeWithFieldSelections(
  request: MergeWithFieldSelectionsRequest
): Promise<ServiceResult<MergeResult>> {
  return this.transactionManager.withTransaction(async () => {
    // 1. Validate selections
    // 2. Create snapshots for all entities
    // 3. Update representative with selected field values
    // 4. Transfer selected relations to representative
    // 5. Delete non-selected relations
    // 6. Delete duplicate entities
    // 7. Create merge history record
    // 8. Update duplicate group status
  });
}
```

### 1.3 Extend MergeOperationsService

**File**: `src/services/kg/workflows/merge/MergeOperationsService.ts`

**New Method**:
```typescript
async mergeRelationsSelectively(
  representativeId: string,
  duplicateIds: string[],
  selectedEmailIds: string[],
  selectedPhoneIds: string[]
): Promise<ServiceResult<RelationMergeResult>> {
  // 1. Get all relations for all contacts
  // 2. Re-link selected relations to representative
  // 3. Delete non-selected relations
  // 4. Return counts for audit
}
```

---

## Phase 2: IPC Handlers

### 2.1 Add New Handlers

**File**: `src/electron/handlers/migrated/mergeHandlers.ts`

**New Channels**:
- `merge:get-candidates` - Get candidates with field options
- `merge:execute-with-selections` - Execute merge with selections
- `merge:preview-with-selections` - Get merge preview
- `merge:validate-selections` - Validate selections

**Pattern**:
```typescript
ipcMain.handle('merge:get-candidates', async (_, request) => {
  const validated = GetMergeCandidatesRequestSchema.parse(request);
  return duplicateReviewService.getMergeCandidates(validated.duplicate_group_id);
});
```

### 2.2 Update Preload API

**File**: `src/main/preload.ts`

**Add to merge section**:
```typescript
merge: {
  // ... existing methods
  getCandidates: (groupId: string) =>
    ipcRenderer.invoke('merge:get-candidates', { duplicate_group_id: groupId }),
  executeWithSelections: (request: MergeWithFieldSelectionsRequest) =>
    ipcRenderer.invoke('merge:execute-with-selections', request),
  previewWithSelections: (request: PreviewMergeRequest) =>
    ipcRenderer.invoke('merge:preview-with-selections', request),
  validateSelections: (selections: MergeFieldSelections) =>
    ipcRenderer.invoke('merge:validate-selections', { field_selections: selections }),
}
```

---

## Phase 3: Frontend Hooks

### 3.1 Create useMergeFieldSelection Hook

**File**: `src/renderer/src/hooks/mergeOperations/useMergeFieldSelection.ts`

**State Management**:
```typescript
interface UseMergeFieldSelectionReturn {
  // State
  candidates: MergeCandidate[];
  fieldOptions: FieldOptions;
  selections: MergeFieldSelections;
  preview: MergePreview | null;
  validationErrors: ValidationError[];
  isValid: boolean;
  isLoading: boolean;

  // Actions
  loadCandidates: (groupId: string) => Promise<void>;
  selectField: (field: string, value: string | null) => void;
  toggleEmail: (emailId: string) => void;
  togglePhone: (phoneId: string) => void;
  selectAllEmails: () => void;
  selectAllPhones: () => void;
  clearEmailSelection: () => void;
  clearPhoneSelection: () => void;
  executeMerge: () => Promise<MergeResult>;
}
```

### 3.2 Update useMergePreview Hook

**File**: `src/renderer/src/hooks/mergeOperations/useMergePreview.ts`

**Changes**:
- Accept `MergeFieldSelections` as input
- Compute preview locally (no IPC for real-time updates)
- Debounce updates for performance

---

## Phase 4: Frontend Components

### 4.1 Create FieldSelectionPanel Component

**File**: `src/renderer/src/components/DuplicateManagement/components/FieldSelectionPanel.tsx`

**Props**:
```typescript
interface FieldSelectionPanelProps {
  fieldName: 'first_name' | 'last_name' | 'company';
  options: FieldOption[];
  selectedValue: string | null;
  onSelect: (value: string | null) => void;
  required?: boolean;
  error?: string;
}
```

**UI Pattern**:
- Radio group for options
- Show source contact badge
- Highlight auto-selected values
- Show validation error if required and empty

### 4.2 Create EmailPhoneSelector Component

**File**: `src/renderer/src/components/DuplicateManagement/components/EmailPhoneSelector.tsx`

**Props**:
```typescript
interface EmailPhoneSelectorProps {
  type: 'email' | 'phone';
  options: RelationOption[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
}
```

**UI Pattern**:
- Checkbox list for options
- Group by type (work/personal/mobile)
- Show source contact badge
- "Select All" / "Clear" buttons

### 4.3 Update SideBySideComparisonView

**File**: `src/renderer/src/components/DuplicateManagement/SideBySideComparisonView.tsx`

**Changes**:
1. Replace 2-column layout with N-candidate layout
2. Add FieldSelectionPanel for name/company fields
3. Add EmailPhoneSelector for emails/phones
4. Integrate with useMergeFieldSelection hook
5. Show validation errors inline
6. Update merge button to use new flow

### 4.4 Update MergePreviewPanel

**File**: `src/renderer/src/components/DuplicateManagement/MergePreviewPanel.tsx`

**Changes**:
1. Accept `MergePreview` prop instead of computing internally
2. Show selected emails/phones list
3. Update in real-time as selections change

---

## Phase 5: Integration Testing

### 5.1 Service Integration Tests

**File**: `tests/integration/merge-field-selection.integration.test.ts`

**Test Cases**:
1. Merge 2 contacts with different names → verify correct name selected
2. Merge 3 contacts with overlapping emails → verify de-duplication
3. Merge with 0 emails selected → verify contact has no emails
4. Merge with partial phone selection → verify correct phones kept/deleted
5. Verify representative ID preserved after merge
6. Verify duplicate contacts deleted
7. Verify non-selected relations deleted
8. Verify merge history created correctly
9. Verify undo restores all data

### 5.2 E2E Tests

**File**: `tests/e2e/merge-field-selection.electron.test.ts`

**Test Flows**:
1. Open duplicate group → Select fields → Preview → Confirm
2. Auto-selection of identical values
3. Validation error on missing required field
4. Multi-select emails/phones workflow
5. Cancel merge → verify no changes

---

## Implementation Order (TDD)

```
1. MergeFieldSelectionService (unit tests first)
   ├── generateFieldOptions()
   ├── generateRelationOptions()
   ├── validateSelections()
   └── buildPreview()

2. MergeOperationsService.mergeRelationsSelectively() (unit tests)

3. EntityMergeService.mergeWithFieldSelections() (integration tests)

4. IPC handlers (contract tests)
   ├── merge:get-candidates
   ├── merge:execute-with-selections
   ├── merge:preview-with-selections
   └── merge:validate-selections

5. useMergeFieldSelection hook (unit tests)

6. UI Components (visual tests via Storybook)
   ├── FieldSelectionPanel
   ├── EmailPhoneSelector
   ├── Updated SideBySideComparisonView
   └── Updated MergePreviewPanel

7. E2E tests (full workflow)
```

---

## Key Files Summary

| Layer | File | Action |
|-------|------|--------|
| Types | `src/types/merge.ts` | NEW |
| Contracts | `specs/004-merge-field-selection/contracts/merge-field-selection.contract.ts` | NEW |
| Service | `src/services/kg/workflows/merge/MergeFieldSelectionService.ts` | NEW |
| Service | `src/services/kg/workflows/merge/MergeOperationsService.ts` | UPDATE |
| Service | `src/services/kg/workflows/EntityMergeService.ts` | UPDATE |
| Handler | `src/electron/handlers/migrated/mergeHandlers.ts` | UPDATE |
| Preload | `src/main/preload.ts` | UPDATE |
| Hook | `src/renderer/src/hooks/mergeOperations/useMergeFieldSelection.ts` | NEW |
| Hook | `src/renderer/src/hooks/mergeOperations/useMergePreview.ts` | UPDATE |
| Component | `src/renderer/src/components/DuplicateManagement/components/FieldSelectionPanel.tsx` | NEW |
| Component | `src/renderer/src/components/DuplicateManagement/components/EmailPhoneSelector.tsx` | NEW |
| Component | `src/renderer/src/components/DuplicateManagement/SideBySideComparisonView.tsx` | UPDATE |
| Component | `src/renderer/src/components/DuplicateManagement/MergePreviewPanel.tsx` | UPDATE |
| Test | `tests/unit/services/kg/workflows/merge/MergeFieldSelectionService.test.ts` | NEW |
| Test | `tests/integration/merge-field-selection.integration.test.ts` | NEW |
| Test | `tests/e2e/merge-field-selection.electron.test.ts` | NEW |
