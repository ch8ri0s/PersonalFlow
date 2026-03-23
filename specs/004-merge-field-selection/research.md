# Research: Merge Field Selection

**Feature**: 004-merge-field-selection
**Date**: 2025-12-07

## 1. Existing Merge Architecture

### Decision: Extend Existing Services

**Rationale**: The current architecture already supports field-level merge via `custom_properties` in `EntityMergeService.mergeEntities()`. We extend this pattern rather than replacing it.

**Current Flow**:
```
EntityMergeService.mergeEntities({
  primary_entity_id,
  duplicate_entity_ids,
  merge_strategy: 'manual',
  custom_properties: { field_name: selected_value },
  merge_relations: true
})
```

**Extension Needed**:
- Support N duplicate entities (currently optimized for 2)
- Add relation selection (currently transfers all relations)
- Track which relations to delete vs transfer

**Alternatives Considered**:
1. **New MergeService**: Rejected - duplicates existing transaction handling
2. **Replace MergeOperationsService**: Rejected - breaks existing functionality
3. **Extend with MergeFieldSelectionService**: Chosen - single responsibility for field selection logic

### Key Files
- `/src/services/kg/workflows/EntityMergeService.ts` - Main orchestrator
- `/src/services/kg/workflows/merge/MergeOperationsService.ts` - Property merging
- `/src/services/kg/workflows/merge/MergeValidationService.ts` - Validation

---

## 2. Email/Phone Relation Handling

### Decision: Selective Relation Transfer with Deletion

**Rationale**: Current `transferEntityRelations()` transfers ALL relations. We need selective transfer where user chooses which emails/phones to keep.

**Current Implementation** (`MergeOperationsService.ts:197-245`):
```typescript
async transferEntityRelations(
  sourceEntityId: string,
  targetEntityId: string,
  relationTypes?: string[]
): Promise<ServiceResult<number>>
// Transfers all relations of specified types from source to target
```

**New Implementation Pattern**:
```typescript
interface RelationSelection {
  relation_id: string;
  keep: boolean;
}

async mergeRelationsSelectively(
  primaryEntityId: string,
  duplicateEntityIds: string[],
  selectedRelations: RelationSelection[]
): Promise<ServiceResult<void>>
// 1. Keep selected relations, re-link to primary entity if from duplicate
// 2. Delete non-selected relations
// 3. Delete duplicate entities (after relations handled)
```

**Alternatives Considered**:
1. **Transfer all, delete unwanted after**: Rejected - extra DB operations
2. **New relation table for merge tracking**: Rejected - overcomplicated
3. **Selective transfer with delete**: Chosen - direct and atomic

---

## 3. UI Component Patterns

### Decision: Radio Groups for Single-Select, Checkboxes for Multi-Select

**Rationale**: Follows shadcn/ui patterns already used in PersonalFlow.

**Single-Select Fields (first_name, last_name, company)**:
- Use `RadioGroup` component from shadcn/ui
- Display unique values only (de-duplicated)
- Auto-select if all values identical
- Show source contact badge for each option

**Multi-Select Fields (emails, phones)**:
- Use `Checkbox` component from shadcn/ui
- Display all unique values (de-duplicated by value)
- Allow 0 to N selections
- Group by type (work/personal) if available

**Preview Panel**:
- Real-time update using React state
- Computed from current selections
- Show merged contact card format

**Alternatives Considered**:
1. **Dropdown menus**: Rejected - poor UX for field-by-field selection
2. **Drag and drop**: Rejected - overcomplicated for simple selection
3. **Radio/Checkbox groups**: Chosen - familiar, accessible, keyboard-navigable

---

## 4. De-duplication Logic

### Decision: Value-Based De-duplication with Source Tracking

**Rationale**: Users should see each unique value once, but we need to track which entity it came from for the merge operation.

**Algorithm**:
```typescript
interface FieldOption {
  value: string;
  source_entity_ids: string[];  // Which entities have this value
  display_label: string;
}

function deduplicateFieldValues(
  candidates: Entity[],
  fieldName: string
): FieldOption[] {
  const valueMap = new Map<string, string[]>();

  for (const entity of candidates) {
    const value = entity.properties[fieldName];
    if (!value) continue;

    const normalizedValue = normalizeValue(value, fieldName);
    const existing = valueMap.get(normalizedValue) || [];
    existing.push(entity.id);
    valueMap.set(normalizedValue, existing);
  }

  return Array.from(valueMap.entries()).map(([value, sourceIds]) => ({
    value,
    source_entity_ids: sourceIds,
    display_label: sourceIds.length > 1
      ? `${value} (${sourceIds.length} contacts)`
      : value
  }));
}
```

**Normalization Rules**:
- Names: Trim whitespace, preserve case
- Emails: Lowercase, trim whitespace
- Phones: No normalization (per spec - format differences shown as separate)

**Alternatives Considered**:
1. **No de-duplication**: Rejected - confusing UX with duplicate options
2. **Aggressive normalization**: Rejected - loses format information
3. **Value-based with source tracking**: Chosen - clean UX, preserves provenance

---

## 5. Representative Contact Selection

### Decision: Highest Confidence Score or First in Group

**Rationale**: The representative contact keeps its ID after merge. This should be the most "complete" or trusted contact.

**Selection Criteria** (in order):
1. Contact marked as `is_representative` in duplicate_group_members
2. Contact with highest confidence score in similarity matching
3. First contact in the group (fallback)

**Implementation**:
```typescript
function selectRepresentativeContact(
  groupMembers: DuplicateGroupMember[]
): string {
  // 1. Check for explicit representative flag
  const representative = groupMembers.find(m => m.is_representative);
  if (representative) return representative.entity_id;

  // 2. Highest confidence (already sorted by DuplicateGroupRepository)
  return groupMembers[0].entity_id;
}
```

**Alternatives Considered**:
1. **User selects representative**: Rejected - adds complexity to already complex UI
2. **Most complete contact**: Rejected - requires expensive field counting
3. **Existing representative flag**: Chosen - already computed during detection

---

## 6. Validation Rules

### Decision: Required Fields + Atomic Transaction

**Validation Requirements**:
1. First name: Required (at least one value selected)
2. Last name: Required (at least one value selected)
3. Company: Optional (can be empty)
4. Emails: Optional (0 or more)
5. Phones: Optional (0 or more)

**Pre-Merge Validation**:
```typescript
interface MergeValidationResult {
  valid: boolean;
  errors: {
    field: string;
    message: string;
  }[];
}

function validateMergeSelections(selections: MergeFieldSelections): MergeValidationResult {
  const errors = [];

  if (!selections.first_name) {
    errors.push({ field: 'first_name', message: 'First name is required' });
  }
  if (!selections.last_name) {
    errors.push({ field: 'last_name', message: 'Last name is required' });
  }

  return {
    valid: errors.length === 0,
    errors
  };
}
```

**Transaction Guarantee**:
- All operations within `TransactionManager.withTransaction()`
- Rollback on any failure
- Snapshot created before merge for undo

---

## 7. Performance Considerations

### Decision: Batch Operations for Relations

**Challenge**: Merging contacts with many emails/phones could be slow if done one-by-one.

**Optimization Strategy**:
1. **Batch relation queries**: Fetch all relations for all candidates in single query
2. **Batch updates**: Update/delete relations in batches of 50
3. **Preview caching**: Cache field options after initial computation
4. **Debounced preview**: Update preview with 100ms debounce on selection change

**Performance Targets**:
- Initial load (10 candidates, 50 relations): <500ms
- Preview update: <100ms
- Merge execution: <2s

---

## Summary

| Decision | Choice | Key Reason |
|----------|--------|------------|
| Architecture | Extend EntityMergeService | Reuse transaction handling |
| Relation handling | Selective transfer + delete | Direct and atomic |
| UI components | Radio/Checkbox groups | Familiar, accessible |
| De-duplication | Value-based with source tracking | Clean UX, preserves provenance |
| Representative | Existing flag or highest confidence | Already computed |
| Validation | Required name fields, optional rest | Matches contact model |
| Performance | Batch operations | Support large groups |
