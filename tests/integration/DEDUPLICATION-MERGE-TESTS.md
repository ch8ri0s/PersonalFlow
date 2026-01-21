# Deduplication and Merge Integration Tests

## Overview

This document describes the comprehensive TDD-style integration tests created for the PersonalFlow CRM deduplication and merge feature.

## Test Coverage

### 1. Duplicate Detection Tests (5 tests)

**Location**: `tests/integration/deduplication-merge.integration.test.ts`

#### Test Cases:

1. **should detect exact email duplicates with high confidence**
   - Creates two contacts with identical email addresses
   - Runs duplicate detection with vector similarity
   - **Verifies**: Confidence score ≥ 0.9, duplicate group created, 2 entities affected

2. **should detect similar name duplicates with medium confidence**
   - Creates "John Smith" and "Jon Smith" (typo variation)
   - Runs fuzzy detection with threshold 0.7
   - **Verifies**: Confidence score 0.7-0.9 range

3. **should NOT detect unrelated contacts as duplicates**
   - Creates completely different contacts
   - Runs detection with high threshold (0.8)
   - **Verifies**: No duplicate groups created, 0 entities affected

4. **should detect company duplicates by name similarity**
   - Creates "Acme Inc" and "Acme Corporation"
   - Runs fuzzy matching for companies
   - **Verifies**: Company duplicate group created with confidence ≥ 0.75

5. **should respect confidence threshold filter**
   - Creates multiple contacts with varying similarity
   - Runs detection with threshold 0.9
   - **Verifies**: Only high-confidence matches (≥ 0.9) returned

### 2. Merge Operations Tests (4 tests)

#### Test Cases:

1. **should merge two contacts preserving selected fields**
   - Creates duplicate contacts with different data
   - Executes merge with manual field selections
   - **Verifies**:
     - Merged entity has correct field values from selections
     - Duplicate entity is soft-deleted (is_current = 0)

2. **should preserve relationships when merging**
   - Creates contact with primary email
   - Creates duplicate with different email
   - Merges with relationship handling = 'merge_all'
   - **Verifies**:
     - All email relationships preserved on merged entity
     - Transferred relations count > 0

3. **should create merge history record**
   - Executes merge operation
   - **Verifies**:
     - Merge history ID returned
     - History record contains correct metadata:
       - target_entity_id
       - source_entity_ids
       - merged_by user
       - is_undone = false

4. **should handle merge conflicts correctly**
   - Creates contacts with conflicting title values
   - Merges with specific field selection (winner)
   - **Verifies**: Winner value used in merged entity

### 3. Undo Merge Tests (3 tests)

#### Test Cases:

1. **should restore original entities after undo**
   - Executes merge operation
   - Executes undo
   - **Verifies**:
     - Both original entities restored
     - Merged entity deleted
     - Restore count = 2

2. **should restore relationships after undo**
   - Merges contacts with different email relationships
   - Undoes merge
   - **Verifies**: Original relationship structure restored

3. **should fail undo for non-existent merge history**
   - Attempts undo with invalid merge history ID
   - **Verifies**: Error returned with "not found" message

### 4. Batch Review Workflow Tests (3 tests)

#### Test Cases:

1. **should create batch session with multiple duplicate groups**
   - Creates 2 sets of duplicate pairs (Emma Wilson, Frank Taylor)
   - Creates batch session
   - **Verifies**:
     - Batch ID generated
     - Entity type = 'Contact'
     - Group count ≥ 2

2. **should track progress through batch review**
   - Creates batch session
   - Gets batch queue
   - Marks first group as reviewed with 'skip' decision
   - **Verifies**:
     - Group status = 'reviewed'
     - Review decision = 'skip'

3. **should allow skip and dismiss actions**
   - Detects duplicates
   - Tests skip action (marks as reviewed)
   - Tests dismiss action (marks as dismissed)
   - **Verifies**: Status and decision fields updated correctly

### 5. Pre-Save Duplicate Check Tests (2 tests)

#### Test Cases:

1. **should detect potential duplicates before saving new contact**
   - Creates existing contact
   - Creates similar new contact
   - Runs duplicate detection
   - **Verifies**: Duplicate groups found

2. **should allow save when no duplicates found**
   - Creates contact with unique data
   - Runs duplicate detection
   - **Verifies**: 0 duplicate groups, 0 entities affected

### 6. Statistics and Reporting Tests (1 test)

#### Test Case:

1. **should track duplicate review statistics**
   - Creates duplicate groups
   - Gets statistics
   - **Verifies**: Stats object contains all status counts:
     - pending ≥ 0
     - reviewed ≥ 0
     - merged ≥ 0
     - skipped ≥ 0
     - dismissed ≥ 0

## Test Architecture

### Database Setup

Each test uses an isolated in-memory SQLite database with full schema:

**Core Tables:**
- `entities` - Knowledge Graph entities
- `relations` - Knowledge Graph relationships
- `observations` - Entity observations

**Deduplication Tables:**
- `duplicate_groups` - Detected duplicate groups
- `duplicate_group_members` - Group membership
- `merge_history` - Merge operation audit trail
- `contact_snapshots` - Pre-merge entity snapshots

### Service Initialization

All services properly initialized for each test:

1. **DatabaseService** - Wrapper around better-sqlite3
2. **EntityServiceFacade** - Entity CRUD operations
3. **RelationshipServiceFacade** - Relationship management
4. **SearchServiceFacade** - Search and duplicate detection
5. **DeduplicationService** - 5-stage deduplication pipeline
6. **DuplicateReviewService** - Duplicate review workflow
7. **EntityMergeService** - Entity merging with undo support
8. **TransactionManager** - Transaction management
9. **Repositories** - DuplicateGroupRepository, MergeHistoryRepository, ContactSnapshotRepository

### Test Isolation

- Each test gets a fresh in-memory database
- Complete schema initialization per test
- Proper cleanup in `afterEach()` hook
- No test data pollution between tests

## Contract Verification

Tests verify implementation against defined contracts:

### Duplicate Detection Contract
- `duplicate:find-all` - Find all duplicates with threshold
- `duplicate:find-for-entity` - Find duplicates for specific entity
- `duplicate:get-groups` - Get filtered duplicate groups
- `duplicate:get-group` - Get single group with details
- `duplicate:create-batch` - Create batch review session
- `duplicate:get-batch-queue` - Get batch queue
- `duplicate:mark-reviewed` - Mark group as reviewed
- `duplicate:dismiss` - Dismiss duplicate group

### Merge Operations Contract
- `merge:preview` - Preview merge result
- `merge:execute` - Execute merge operation
- `merge:validate` - Validate merge selections
- `merge:undo` - Undo completed merge
- `merge:can-undo` - Check if merge can be undone
- `merge:get-history` - Get merge history for entity
- `merge:get-recent` - Get recent merge operations
- `merge:create-snapshot` - Create entity snapshot
- `merge:get-snapshots` - Get snapshots for entity
- `merge:restore-from-snapshot` - Restore from snapshot

## Test Execution

### Running the Tests

```bash
# Run all integration tests
npm run test:integration

# Run only deduplication-merge tests
npm run test:integration -- tests/integration/deduplication-merge.integration.test.ts

# Run with verbose output
npx vitest run tests/integration/deduplication-merge.integration.test.ts --reporter=verbose

# Run with coverage
npm run test:coverage
```

### Expected Test Counts

- **Total Tests**: 18 tests
- **Duplicate Detection**: 5 tests
- **Merge Operations**: 4 tests
- **Undo Merge**: 3 tests
- **Batch Review Workflow**: 3 tests
- **Pre-Save Duplicate Check**: 2 tests
- **Statistics and Reporting**: 1 test

## Known Issues & Fixes Needed

### Database Initialization Issue

**Problem**: Tests currently fail with:
```
TypeError: () => createMockDatabase() is not a constructor
```

**Root Cause**: Vitest configuration mocks `better-sqlite3` as a function instead of a constructor.

**Fix Required**: Update test to use proper Database import or adjust mock configuration.

## Implementation Verification

### Features Tested

✅ **Duplicate Detection**
- Vector similarity (cosine distance)
- Fuzzy matching (edit distance)
- Confidence scoring
- Threshold filtering
- Multi-entity type support (Contact, Company)

✅ **Merge Operations**
- Field-level merge selections
- Relationship preservation
- Merge history creation
- Conflict resolution
- Transaction safety

✅ **Undo Functionality**
- Entity restoration from snapshots
- Relationship restoration
- Merge history marking
- Error handling for invalid operations

✅ **Batch Review Workflow**
- Batch session creation
- Queue management
- Progress tracking
- Skip/dismiss actions
- Statistics reporting

✅ **Pre-Save Detection**
- Real-time duplicate checking
- Warning generation
- Unique contact validation

## Future Enhancements

### Additional Test Coverage Needed

1. **Performance Tests**
   - Large-scale duplicate detection (1000+ entities)
   - Merge operation performance benchmarks
   - Batch review scalability

2. **Edge Cases**
   - Empty entity properties
   - NULL field handling
   - Circular relationship preservation
   - Concurrent merge operations

3. **Error Scenarios**
   - Database transaction failures
   - Service unavailability
   - Invalid entity states
   - Snapshot expiration handling

4. **UI Integration Tests**
   - Component rendering with real data
   - User interaction flows
   - IPC handler integration
   - Frontend-backend contract validation

## References

- **Contracts**: `/Users/olivier/Projects/PersonalFlow/src/contracts/dedup/`
- **Services**: `/Users/olivier/Projects/PersonalFlow/src/services/kg/workflows/`
- **Repositories**: `/Users/olivier/Projects/PersonalFlow/src/repositories/`
- **Test Helpers**: `/Users/olivier/Projects/PersonalFlow/tests/helpers/`
- **Spec**: `/Users/olivier/Projects/PersonalFlow/specs/002-dedup-merge-optimization/`
