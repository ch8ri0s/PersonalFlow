# Test Plan: Merge Field Selection & Knowledge Graph Cleanup

**Feature**: Deduplication and Merge Optimization (002)
**Related Spec**: [spec.md](./spec.md) - FR-044 through FR-055
**Date**: 2025-12-08
**Status**: Draft

## Overview

This test plan covers the comprehensive validation of contact and company modifications during merge operations with field selection. It ensures:
1. Field selections are correctly applied
2. Relationship handling (emails, phones, companies) works correctly
3. Non-selected fields and relations are properly deleted from the Knowledge Graph
4. Merge history is complete, accurate, and visible in the History tab

## Test Categories

### 1. Unit Tests (MergeFieldSelectionService)

**Location**: `tests/unit/services/kg/workflows/merge/MergeFieldSelectionService.test.ts`

| Test ID | Test Case | Expected Result | Status |
|---------|-----------|-----------------|--------|
| U-001 | De-duplicate identical values (2 "Alice" → 1 option) | Single option with merged source_entity_ids | ✅ Exists |
| U-002 | Track source_entity_ids for each unique value | Each option contains all contributing entity IDs | ✅ Exists |
| U-003 | Auto-select when all candidates have same value | is_auto_selected = true | ✅ Exists |
| U-004 | No auto-select when values differ | is_auto_selected = false for all | ✅ Exists |
| U-005 | Handle empty/null field values | Exclude from options | ✅ Exists |
| U-006 | De-duplicate emails by address (case-insensitive) | alice@example.com = ALICE@EXAMPLE.COM | ✅ Exists |
| U-007 | De-duplicate phones by exact value (no normalization) | +1-555-1234 ≠ 5551234 | ✅ Exists |
| U-008 | Preserve type and is_primary from source relation | Properties carried through | ✅ Exists |
| U-009 | Validation: fail when first_name is null/empty | is_valid = false with error | ✅ Exists |
| U-010 | Validation: fail when last_name is null/empty | is_valid = false with error | ✅ Exists |
| U-011 | Validation: pass with empty email/phone selections | is_valid = true (0 is valid) | ✅ Exists |
| U-012 | Build preview with correct full_name | first_name + " " + last_name | ✅ Exists |
| U-013 | Build preview with only selected emails | Filter by selected_email_ids | ✅ Exists |
| U-014 | Build preview with only selected phones | Filter by selected_phone_ids | ✅ Exists |

### 2. Integration Tests (Merge Operations)

**Location**: `tests/integration/merge-field-selection.integration.test.ts`

| Test ID | Test Case | Expected Result | Status |
|---------|-----------|-----------------|--------|
| I-001 | Merge 2 contacts with different names, select correct name | Merged contact has selected first_name | ✅ Exists |
| I-002 | Preserve representative ID after merge | merged_entity_id = representative ID | ✅ Exists |
| I-003 | Delete duplicate contacts after merge | is_current = 0 for duplicates | ✅ Exists |
| I-004 | Transfer selected emails, delete non-selected | deleted_relation_count > 0 | ✅ Exists |
| I-005 | Create merge history record | merge_history_id is valid | ✅ Exists |
| I-006 | Handle merge with 0 emails selected | No emails on merged contact | ✅ Exists |
| I-007 | Merge 3 contacts with overlapping phones | 2 selected phones retained, 1 deleted | ✅ Exists |

### 3. NEW: Knowledge Graph Cleanup Tests

**Location**: `tests/integration/merge-field-selection.integration.test.ts` (extend)

| Test ID | Test Case | Expected Result | Status |
|---------|-----------|-----------------|--------|
| KG-001 | Non-selected email entities are soft-deleted | Email entity is_current = 0 | 🔴 TODO |
| KG-002 | Non-selected phone entities are soft-deleted | Phone entity is_current = 0 | 🔴 TODO |
| KG-003 | Non-selected has_email relations are deleted | Relation no longer exists | 🔴 TODO |
| KG-004 | Non-selected has_phone relations are deleted | Relation no longer exists | 🔴 TODO |
| KG-005 | Orphaned email entities without relations are cleaned | No orphan Email entities | 🔴 TODO |
| KG-006 | Orphaned phone entities without relations are cleaned | No orphan Phone entities | 🔴 TODO |
| KG-007 | Company relation updated (not deleted) for representative | Company relation intact | 🔴 TODO |
| KG-008 | Non-representative company relations are deleted | Relations removed | 🔴 TODO |
| KG-009 | Merge within transaction (atomicity) | All-or-nothing on failure | 🔴 TODO |
| KG-010 | Referential integrity maintained after merge | No dangling references | 🔴 TODO |

### 4. NEW: Merge History Tests

**Location**: `tests/integration/merge-history.integration.test.ts` (new file)

| Test ID | Test Case | Expected Result | Status |
|---------|-----------|-----------------|--------|
| MH-001 | Merge history records field_selections | JSON contains first_name, last_name, company_id | 🔴 TODO |
| MH-002 | Merge history records selected_email_ids | Array of kept email IDs | 🔴 TODO |
| MH-003 | Merge history records selected_phone_ids | Array of kept phone IDs | 🔴 TODO |
| MH-004 | Merge history records deleted_email_ids | Array of removed email IDs | 🔴 TODO |
| MH-005 | Merge history records deleted_phone_ids | Array of removed phone IDs | 🔴 TODO |
| MH-006 | Merge history contains source_entity_ids | All duplicate IDs listed | 🔴 TODO |
| MH-007 | Merge history contains contact snapshots | Pre-merge state preserved | 🔴 TODO |
| MH-008 | Merge history visible in History tab | UI displays merge records | 🔴 TODO |
| MH-009 | Merge history supports filtering by date range | Filter works correctly | 🔴 TODO |
| MH-010 | Merge history supports filtering by entity type | Contact/Company filter works | 🔴 TODO |

### 5. Company Merge Tests

**Location**: `tests/integration/company-merge.integration.test.ts` (new file)

| Test ID | Test Case | Expected Result | Status |
|---------|-----------|-----------------|--------|
| CM-001 | Merge 2 duplicate companies | One company remains, other soft-deleted | 🔴 TODO |
| CM-002 | Contact-Company relations transferred to representative | Relations point to merged company | 🔴 TODO |
| CM-003 | Non-selected company relations deleted | Relations removed from KG | 🔴 TODO |
| CM-004 | Company observations transferred | Observations on merged company | 🔴 TODO |
| CM-005 | Company field selection (name, domain, industry) | Selected values applied | 🔴 TODO |
| CM-006 | Merge history for company merges | Complete audit trail | 🔴 TODO |

### 6. E2E Tests (UI Workflow)

**Location**: `tests/e2e/merge-field-selection.electron.test.ts`

| Test ID | Test Case | Expected Result | Status |
|---------|-----------|-----------------|--------|
| E2E-001 | Field selection UI displays all options | Radio buttons for single-value, checkboxes for multi | 🔴 TODO |
| E2E-002 | Auto-selection highlights identical values | Visual indicator for auto-selected | 🔴 TODO |
| E2E-003 | Preview updates on selection change | Real-time preview refresh | 🔴 TODO |
| E2E-004 | Validation error displayed for missing required fields | Error message visible | 🔴 TODO |
| E2E-005 | Merge confirmation shows summary | Count of entities to merge/delete | 🔴 TODO |
| E2E-006 | History tab shows recent merges | Merge record visible | 🔴 TODO |
| E2E-007 | History tab allows expanding merge details | field_selections visible | 🔴 TODO |
| E2E-008 | Undo merge from History tab | Entities restored | 🔴 TODO |
| E2E-009 | Keyboard navigation in field selection | Tab/Arrow keys work | 🔴 TODO |
| E2E-010 | Screen reader announces merge results | ARIA live region | 🔴 TODO |

## Test Data Requirements

### Contact Test Data

```typescript
// Minimal duplicate set
const duplicateContacts = [
  { first_name: 'John', last_name: 'Doe', emails: ['john@work.com'], phones: ['+1-555-1111'] },
  { first_name: 'Johnny', last_name: 'Doe', emails: ['john@personal.com', 'john@work.com'], phones: ['+1-555-2222'] },
  { first_name: 'J.', last_name: 'Doe', emails: ['jdoe@example.com'], phones: ['+1-555-1111', '+1-555-3333'] },
];

// Expected merge result (selecting specific fields)
const expectedMergedContact = {
  first_name: 'John', // selected from contact 1
  last_name: 'Doe',   // common to all
  emails: ['john@work.com', 'john@personal.com'], // selected subset
  phones: ['+1-555-1111'], // selected single phone
};
```

### Company Test Data

```typescript
// Minimal duplicate set
const duplicateCompanies = [
  { name: 'Acme Inc', domain: 'acme.com', industry: 'Tech' },
  { name: 'ACME Inc.', domain: 'acme-corp.com', industry: 'Technology' },
];
```

## Test Execution Commands

```bash
# Unit tests
npm run test:unit -- --run tests/unit/services/kg/workflows/merge/MergeFieldSelectionService.test.ts

# Integration tests
npm run test:unit -- --run tests/integration/merge-field-selection.integration.test.ts
npm run test:unit -- --run tests/integration/merge-history.integration.test.ts
npm run test:unit -- --run tests/integration/company-merge.integration.test.ts

# E2E tests
npm run test:e2e -- tests/e2e/merge-field-selection.electron.test.ts

# All merge-related tests
npm run test:unit -- --run --testNamePattern="[Mm]erge"
```

## Coverage Targets

| Module | Target | Current |
|--------|--------|---------|
| MergeFieldSelectionService | 95% | ~90% |
| MergeOperationsService | 90% | ~85% |
| MergeHistoryService | 90% | ~75% |
| EntityMergeService | 90% | ~85% |
| UI Components (Merge) | 80% | ~60% |

## Implementation Priority

1. **P1 (Critical)**: KG-001 through KG-006 - Non-selected field cleanup
2. **P1 (Critical)**: MH-001 through MH-007 - Complete merge history
3. **P2 (High)**: MH-008 through MH-010 - History UI visibility
4. **P2 (High)**: CM-001 through CM-006 - Company merge support
5. **P3 (Medium)**: E2E-001 through E2E-010 - UI workflow validation

## Gaps Identified

Based on analysis of current implementation:

### 1. Merge History Schema Gap (CRITICAL - FR-052 Violation)

**Current State**:
- `MergeHistoryRepository` stores `relationship_handling` as `Record<string, string>` with only strategy names (`{default: 'transfer'}`)
- `MergeOperationsService.mergeRelationsSelectively()` correctly tracks:
  - `deleted_email_ids`, `deleted_phone_ids`
  - `transferred_email_ids`, `transferred_phone_ids`
- BUT: `MergeHistoryService.createMergeHistoryRecord()` does NOT pass these IDs to the repository

**Required Fix**:
1. Add `relationship_changes` field to `MergeHistory` interface:
   ```typescript
   interface RelationshipChanges {
     transferred_email_ids: string[];
     transferred_phone_ids: string[];
     deleted_email_ids: string[];
     deleted_phone_ids: string[];
   }
   ```
2. Update `CreateMergeHistoryData` to accept `relationship_changes`
3. Update `MergeHistoryService.createMergeHistoryRecord()` to pass relation IDs
4. Update migration to add column (or extend JSON in `relationship_handling`)

**Files to Modify**:
- `src/repositories/MergeHistoryRepository.ts` - Add interface fields
- `src/services/kg/workflows/merge/MergeHistoryService.ts` - Pass relation IDs
- `src/services/kg/workflows/EntityMergeService.ts` - Pass merge result to history service

### 2. Orphaned Entity Cleanup Gap

**Current State**:
- Email/Phone entities may become orphaned after merge (entity exists but no relation points to it)
- `MergeOperationsService.deleteUnselectedRelation()` deletes the relation but NOT the entity

**Required Fix**:
- After merge, query for Email/Phone entities with no incoming relations
- Soft-delete orphaned entities (`is_current = 0`)
- Add to EntityMergeService cleanup phase

### 3. Company Merge Gap

**Current State**:
- Company merge workflow less developed than Contact merge
- Need dedicated tests and potentially service enhancements

### 4. Undo Functionality

**Current State**:
- Undo relies on `contact_snapshots` table
- Verify snapshots include all relation data for complete restore

## Acceptance Criteria

This test plan is complete when:
- [ ] All KG-001 through KG-010 tests pass
- [ ] All MH-001 through MH-010 tests pass
- [ ] All CM-001 through CM-006 tests pass
- [ ] Coverage targets met
- [ ] No orphaned entities after merge operations
- [ ] Merge history visible and complete in UI
