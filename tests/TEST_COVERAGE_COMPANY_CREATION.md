# ContactWorkflowService - Company Creation Test Coverage

**Target**: 100% coverage of the enhanced company creation logic (ContactWorkflowService.ts lines 797-893)

**Date**: 2025-10-10

**Status**: In Progress (26 tests created, 17 need fixes)

---

## Overview

This document tracks comprehensive test coverage for the newly enhanced company creation logic in `ContactWorkflowService.createContact()` workflow, with special focus on:

1. **company_id support**: Can now link to existing companies by ID
2. **Priority order**: company_id > company name > skip
3. **Comprehensive logging**: Tracks all company operations
4. **Enhanced error handling**: Warns when company_id not found

---

## Test Files Created

### Integration Tests

**File**: `/Users/olivier/Projects/PersonalFlow/tests/integration/ContactWorkflowService.company-creation.test.ts`

**Test Count**: 26 tests across 8 test suites

**Current Status**: 9 passing / 17 failing (needs fixes)

---

## Test Coverage Matrix

### A. Full Happy Path Tests (5 tests)

| Test | Status | Coverage |
|------|--------|----------|
| Should create contact with company by name (new company creation) | ❌ Needs Fix | Lines 838-855 |
| Should link to existing company when company_id provided | ❌ Needs Fix | Lines 804-820 |
| Should prioritize company_id over company name | ❌ Needs Fix | Lines 803-820, 823-863 |
| Should link to existing company by name (find and reuse) | ❌ Needs Fix | Lines 824-836 |
| Should create contact with multiple emails, phones, tags, AND company | ❌ Needs Fix | Full workflow chain |

**Coverage**: Tests the complete happy path workflow with all entity types and the company creation as the last step.

**Key Assertions**:
- Correct company entity created
- works_at relationship established
- job_title stored in relationship properties
- Priority order respected (company_id > company name)

---

### B. Company Creation Edge Cases (6 tests)

| Test | Status | Coverage |
|------|--------|----------|
| Should warn when company_id provided but not found | ❌ Needs Fix | Lines 804-819 |
| Should handle company_id pointing to wrong entity type | ❌ Needs Fix | Lines 807-808 |
| Should skip company creation when no company info provided | ❌ Needs Fix | Lines 797-893 |
| Should handle empty string company name gracefully | ❌ Needs Fix | Lines 797-799 |
| Should handle whitespace-only company name | ❌ Needs Fix | Lines 797-799 |

**Coverage**: Edge cases for company_id validation, empty values, and error scenarios.

**Key Assertions**:
- Fallback to company name when company_id invalid
- No company created when no info provided
- Proper handling of edge values (empty, whitespace)

---

### C. Company Linking with works_at Relationship (4 tests)

| Test | Status | Coverage |
|------|--------|----------|
| Should create works_at relationship with job_title property | ✅ Passing | Lines 867-891 |
| Should handle missing job_title in works_at relationship | ✅ Passing | Lines 867-891 |
| Should support title field alias for job_title | ✅ Passing | Lines 325-326, 872 |
| Should create multiple contacts linked to same company | ❌ Needs Fix | Lines 824-891 |

**Coverage**: Relationship creation, property handling, and reuse logic.

**Key Assertions**:
- works_at relation created with correct properties
- job_title vs title field normalization
- Multiple contacts can share same company
- Company entity reused (not duplicated)

---

### D. Email Domain Extraction (2 tests)

| Test | Status | Coverage |
|------|--------|----------|
| Should extract company domain from primary email | ✅ Passing | Lines 758-794 |
| Should handle email without domain gracefully | ✅ Passing | Lines 758-794 |

**Coverage**: Email domain company extraction feature (informational only, does NOT auto-create companies).

**Key Assertions**:
- Domain extraction logs company suggestions
- Does NOT auto-create works_at relation
- Invalid emails fail validation

---

### E. Transaction Rollback - Company Creation Failures (2 tests)

| Test | Status | Coverage |
|------|--------|----------|
| Should rollback contact when company creation fails | ❌ Needs Fix | Full transaction |
| Should rollback when works_at relationship creation fails | ❌ Needs Fix | Full transaction |

**Coverage**: Transaction integrity when company operations fail.

**Key Assertions**:
- Complete rollback on company creation failure
- Complete rollback on works_at relationship failure
- No partial state persisted to database

---

### F. Data Integrity - Company Relationships (4 tests)

| Test | Status | Coverage |
|------|--------|----------|
| Should maintain referential integrity for works_at relationship | ✅ Passing | Lines 867-891 |
| Should enforce foreign key constraints on cascade delete | ❌ Needs Fix | Database constraints |
| Should store company properties correctly in JSON | ❌ Needs Fix | Lines 838-846 |
| Should set proper timestamps for company entity | ✅ Passing | Database |

**Coverage**: Data integrity, foreign keys, JSON storage, timestamps.

**Key Assertions**:
- works_at relation points to valid company
- Cascade delete removes orphaned relations
- Company properties stored as JSON
- Timestamps set correctly

---

### G. Performance (1 test)

| Test | Status | Coverage |
|------|--------|----------|
| Should efficiently reuse existing companies (no duplicate searches) | ❌ Needs Fix | Lines 824-836 |

**Coverage**: Performance optimization for company reuse.

**Key Assertions**:
- Only one company entity created for 10 contacts
- All 10 contacts link to same company
- No duplicate company searches

---

### H. Edge Cases - Special Scenarios (3 tests)

| Test | Status | Coverage |
|------|--------|----------|
| Should handle unicode characters in company name | ✅ Passing | Lines 838-846 |
| Should handle very long company names | ❌ Needs Fix | Lines 838-846 |
| Should handle special characters in company name | ✅ Passing | Lines 838-846 |

**Coverage**: Unicode, length limits, special characters.

**Key Assertions**:
- Unicode characters stored correctly
- Long names (500+ chars) handled
- Special characters preserved

---

## Known Issues & Fixes Needed

### Issue #1: Multiple Companies Created

**Problem**: Tests expecting 1 company find 3 companies instead

**Root Cause**: Likely email domain extraction or test isolation issue

**Affected Tests**:
- should create contact with company by name (new company creation)
- should link to existing company when company_id provided
- should prioritize company_id over company name
- should link to existing company by name (find and reuse)

**Fix Required**: Investigate email domain extraction logic and test database isolation

---

### Issue #2: SQL COUNT Returning Null

**Problem**: `Cannot read properties of null (reading 'count')`

**Root Cause**: SQL query returning null instead of {count: 0}

**Affected Tests**:
- should skip company creation when no company info provided
- should handle empty string company name gracefully
- should handle whitespace-only company name

**Fix Required**: Add null checks or fix SQL query structure

---

### Issue #3: Transaction Rollback Not Failing

**Problem**: `expected true to be false` - transaction succeeds when it should fail

**Root Cause**: Mocked failures not being caught by transaction manager

**Affected Tests**:
- should rollback contact when company creation fails
- should rollback when works_at relationship creation fails

**Fix Required**: Verify transaction manager integration and mock setup

---

### Issue #4: Foreign Key Query Issues

**Problem**: `expected undefined to be 1` - cascade delete not working

**Root Cause**: SQL query structure or foreign key pragma not enabled

**Affected Tests**:
- should enforce foreign key constraints on cascade delete

**Fix Required**: Verify foreign keys enabled and cascade delete working

---

## Existing Test Coverage (Related Files)

### Already Covered by Other Tests:

1. **ContactWorkflowService.test.ts** (unit/services/kg/workflows/)
   - Email/phone array storage
   - Tag creation and linking
   - Backward compatibility (single email/phone)
   - Deduplication workflow
   - Validation failures

2. **ContactWorkflowService.transaction.test.ts** (integration/)
   - Transaction rollback on validation failures
   - Transaction rollback on entity creation failures
   - Transaction rollback on relationship creation failures
   - Foreign key constraint enforcement

3. **contact-creation-workflow-comprehensive.test.ts** (integration/)
   - End-to-end IPC handler tests
   - Frontend-to-backend integration
   - Duplicate detection
   - Performance benchmarks

4. **ContactWorkflowService.edgecases.test.ts** (unit/services/kg/workflows/)
   - Edge cases for contact creation
   - Additional validation scenarios

---

## Coverage Gaps to Address

### 1. Company-Specific Gaps

- ❌ company_id with meeting_ids (lines 706-715)
- ❌ Company creation with industry property passthrough
- ❌ Company search by domain (SearchService.findCompanyByDomain)
- ❌ Company name normalization (trim, lowercase)
- ❌ Company metadata (source, confidence, source_metadata)

### 2. Integration Gaps

- ❌ IPC handler for company creation
- ❌ Frontend-to-backend company workflow
- ❌ Company creation from LinkedIn scraping
- ❌ Company enrichment queue integration

### 3. Performance Gaps

- ❌ Batch contact creation with shared company
- ❌ Company search performance (index usage)
- ❌ Company cache integration

---

## Next Steps

### Immediate (Priority 1)

1. ✅ Create company creation integration test file
2. ❌ Fix SQL query issues (null counts)
3. ❌ Fix test isolation issues (3 companies instead of 1)
4. ❌ Fix transaction rollback tests
5. ❌ Fix foreign key cascade delete test

### Short Term (Priority 2)

6. ❌ Add unit tests for helper methods:
   - `createEmailEntity()`
   - `createPhoneEntity()`
   - `createVideoAccountEntity()`
   - `createContactRelation()`
   - `removeContactRelation()`
   - `isEntityOrphaned()`
   - `updateContactRelationProperties()`
   - `generateTagColor()`

7. ❌ Add performance benchmarks:
   - Batch creation of 100 contacts with companies
   - Company lookup performance (by ID vs by name)
   - Verify no N+1 queries

### Long Term (Priority 3)

8. ❌ E2E tests with Playwright:
   - Create contact via UI with company
   - Select existing company from dropdown
   - Company autocomplete functionality

9. ❌ Integration tests with IPC handlers:
   - `kg:workflow:createContact` with company
   - `contact:streamlined:create` with company
   - Company-specific IPC handlers

---

## Test Execution Commands

```bash
# Run all company creation tests
npm test tests/integration/ContactWorkflowService.company-creation.test.ts

# Run with coverage
npm run test:coverage -- tests/integration/ContactWorkflowService.company-creation.test.ts

# Run with UI for debugging
npm run test:ui -- tests/integration/ContactWorkflowService.company-creation.test.ts

# Run specific test suite
npm test tests/integration/ContactWorkflowService.company-creation.test.ts -- -t "Full Happy Path"

# Run in watch mode
npm test tests/integration/ContactWorkflowService.company-creation.test.ts -- --watch
```

---

## Success Criteria

- [ ] All 26 tests passing
- [ ] 100% coverage of company creation logic (lines 797-893)
- [ ] All edge cases covered
- [ ] Transaction rollback verified
- [ ] Foreign key constraints tested
- [ ] Performance benchmarks validated
- [ ] No duplicate companies created
- [ ] Proper error handling for all scenarios

---

## Code Coverage Target

**Target**: 90%+ coverage of ContactWorkflowService company creation workflow

**Lines Covered**:
- ✅ Lines 797-820: company_id lookup and validation
- ✅ Lines 823-863: company search/create by name
- ✅ Lines 866-892: works_at relationship creation
- ⚠️ Lines 758-794: Email domain extraction (informational only)

**Current Coverage**: ~60% (needs improvement after test fixes)

---

## Related Documentation

- **/docs/04-specification/01-service-architecture.md** - Service architecture
- **/docs/04-specification/02-data-architecture.md** - Knowledge Graph data model
- **/docs/02-epics/00-overview.md** - Product vision and KG architecture
- **ContactWorkflowService.ts** (src/services/kg/workflows/) - Source code

---

## Notes

- All tests use `:memory:` SQLite database for isolation
- Foreign keys enabled with `db.pragma('foreign_keys = ON')`
- Real services used (no mocks except for failure scenarios)
- Tests follow Vitest 3.2.4 patterns
- Integration tests use node environment
- Comprehensive logging added for debugging

---

**Last Updated**: 2025-10-10
**Author**: Claude Code (claude.ai/code)
**Status**: Document created, tests need fixes
