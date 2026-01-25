# Feature Specification: Deduplication System Improvements

**Feature Branch**: `feature/dedup-improvements`
**Created**: 2026-01-21
**Status**: Draft
**Input**: Code review findings from comprehensive deduplication analysis
**Parent Feature**: 008-golden-record-hash
**Priority**: P2 (Quality & Performance)

## Executive Summary

This feature addresses technical debt and improvements identified during the comprehensive code review of the golden record hash-based deduplication system (feature 008). The improvements focus on test coverage gaps, code quality enhancements, architectural refinements, and search integration optimizations.

**Key Goals:**

1. Close test coverage gaps (FR/SC validation)
2. Fix important code quality issues (SQL safety, atomic updates)
3. Enhance search service integration with hash keys
4. Add missing documentation and metrics

**Non-Goals:**

- Breaking changes to existing deduplication API
- Performance regression (maintain <100ms lookup)
- Modification of hash algorithm or key structure

## Background & Motivation

### Code Review Findings Summary

A comprehensive multi-agent code review (5 specialized agents) identified:

- **0 Critical issues**
- **3 Important issues** requiring attention
- **6 Minor improvements** for code quality
- **Test coverage:** 75% FR coverage, 60% SC coverage (target: 100%)

### Why This Matters

1. **Production Readiness**: Close gaps before wider deployment
2. **Maintainability**: Fix defensive coding patterns now vs tech debt later
3. **Performance**: Optimize search integration for better user experience
4. **Quality**: Achieve comprehensive test coverage for confidence

### Alignment with 008

This feature **extends and refines** 008-golden-record-hash without modifying core functionality:

- ✅ Hash-based exact matching (Stage 0) - **No changes**
- ✅ Primary + secondary key strategy - **No changes**
- ✅ SHA-256 with 16-char truncation - **No changes**
- ✅ Knowledge Graph storage - **No changes**
- ➕ **Adds:** Test coverage, code quality, search integration

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Reliable Hash Key Operations (Priority: P1)

When developers modify hash key logic or normalization code, comprehensive test coverage ensures no regressions are introduced, providing confidence that the O(1) exact-match guarantee remains intact.

**Why this priority**: Hash key reliability is foundational - any bug here affects all duplicate detection.

**Independent Test**: Run `npm test` and verify all functional requirements (FR-001 to FR-012) and success criteria (SC-001 to SC-005) have explicit validation tests.

**Acceptance Scenarios**:

1. **Given** `hashUtils.generateDedupeKey()` receives normalized input, **When** tests run, **Then** SHA-256 generation, 16-char truncation, and deterministic behavior are explicitly validated.

2. **Given** `hashUtils.isValidDedupeKey()` validates keys, **When** tests run, **Then** format validation (16-char lowercase hex) is explicitly tested.

3. **Given** SC-004 requires zero false positives, **When** integration tests run with 1000 contacts, **Then** hash collision rate is measured and verified to be zero.

4. **Given** SC-005 requires 100% exact match detection, **When** integration tests run with known exact duplicates, **Then** detection rate is measured and verified to be 100%.

---

### User Story 2 - Code Quality and Safety (Priority: P1)

Developers working on the deduplication codebase benefit from defensive coding patterns that prevent SQL injection, race conditions, and data corruption, reducing the likelihood of production incidents.

**Why this priority**: Data integrity and security cannot be compromised.

**Independent Test**: Code review tools (ESLint security rules, manual audit) verify that all SQL queries use parameterization and all critical updates are atomic.

**Acceptance Scenarios**:

1. **Given** `queryByArrayKey()` method receives a `keyType` parameter, **When** TypeScript compilation runs, **Then** type narrowing restricts `keyType` to `'email_keys' | 'phone_keys'` only.

2. **Given** `saveKeysToEntity()` updates entity properties, **When** concurrent updates occur, **Then** SQLite's `json_set()` ensures atomic updates without lost writes.

3. **Given** hash key regeneration happens during contact updates, **When** two processes update the same contact simultaneously, **Then** row-level locking (IMMEDIATE transaction) prevents data corruption.

---

### User Story 3 - Optimized Search Integration (Priority: P2)

Users searching for contacts by email or phone experience faster lookups when `SearchService.findByEmail/Phone()` leverages the existing hash key indexes instead of full-table property scans.

**Why this priority**: Improves UX for high-frequency operations (search).

**Independent Test**: Performance benchmark comparing search with vs without hash key optimization shows measurable improvement (target: <50ms for hash-based search).

**Acceptance Scenarios**:

1. **Given** `SearchService.findByEmail('john@example.com')` is called, **When** execution plan is analyzed, **Then** the query uses `idx_entities_dedupe_primary_key` index for O(1) lookup.

2. **Given** `SearchService.findByPhone('+41791234567')` is called, **When** normalized phone hash is computed, **Then** hash key lookup finds matches faster than property JSON extraction.

3. **Given** a contact has multiple emails stored, **When** searching by any secondary email, **Then** individual email_keys enable matching without full-text search.

---

### User Story 4 - Database Performance Visibility (Priority: P3)

Developers troubleshooting performance issues can verify that hash key lookups use database indexes as expected, preventing O(n) table scans from degrading performance at scale.

**Why this priority**: Performance validation is important but not blocking for feature functionality.

**Independent Test**: Integration test uses SQLite EXPLAIN QUERY PLAN to verify index usage for all hash key queries.

**Acceptance Scenarios**:

1. **Given** a hash key lookup query, **When** EXPLAIN QUERY PLAN is executed, **Then** output confirms SEARCH using index `idx_entities_dedupe_primary_key`.

2. **Given** 10,000 contacts in the database, **When** hash lookup performance is measured, **Then** lookup time remains O(1) - constant regardless of dataset size.

3. **Given** email_keys or phone_keys are queried, **When** performance is measured, **Then** `json_each` lookups complete in <100ms even without dedicated indexes.

---

### Edge Cases

- What happens if `hashUtils.ts` is not tested? Risk: Silent SHA-256 implementation bugs could corrupt all hash keys.
- How are false positives detected? Explicit SC-004 test with 1000+ contacts measures hash collision rate.
- What if searches bypass hash keys? Performance degrades to O(n) but functionality remains correct (graceful degradation).
- How is index usage verified programmatically? EXPLAIN QUERY PLAN integration tests provide runtime validation.
- What if SQLite version doesn't support json_set()? Minimum version requirement documented (SQLite 3.38+).

## Requirements _(mandatory)_

### Functional Requirements

**Test Coverage Gaps (High Priority)**

- **FR-001**: System MUST have unit tests for `hashUtils.generateDedupeKey()` validating SHA-256 generation and 16-char truncation.
- **FR-002**: System MUST have unit tests for `hashUtils.isValidDedupeKey()` validating key format (16-char lowercase hex).
- **FR-003**: System MUST have integration tests explicitly validating SC-004 (zero false positives with 1000+ contacts).
- **FR-004**: System MUST have integration tests explicitly validating SC-005 (100% exact match detection rate).
- **FR-005**: System MUST have integration tests verifying FR-009 (hash matching runs before fuzzy matching in pipeline).
- **FR-006**: System MUST have integration tests verifying FR-010 (fuzzy matching is preserved after hash matching).

**Code Quality & Safety (High Priority)**

- **FR-007**: `DedupeKeyService.queryByArrayKey()` MUST use TypeScript type narrowing to restrict `keyType` to literal types.
- **FR-008**: `DedupeKeyService.saveKeysToEntity()` MUST use SQLite `json_set()` for atomic property updates.
- **FR-009**: `DedupeKeyService.generateAndSaveKeys()` MUST use IMMEDIATE transactions for row-level locking.

**Search Integration (Medium Priority)**

- **FR-010**: `SearchService.findByEmail()` SHOULD leverage hash keys for O(1) lookups when available.
- **FR-011**: `SearchService.findByPhone()` SHOULD leverage hash keys for O(1) lookups when available.
- **FR-012**: System SHOULD add indexes for `email_keys` and `phone_keys` if search performance degrades.

**Database Validation (Medium Priority)**

- **FR-013**: System MUST provide integration tests using EXPLAIN QUERY PLAN to verify index usage for primary_key lookups.
- **FR-014**: System SHOULD provide integration tests measuring performance consistency (O(1)) with 10K+ contacts.

### Key Entities

**Extended Test Coverage:**

- `HashUtilsTestSuite`: Unit tests for hashUtils.ts (generateDedupeKey, generatePrimaryDedupeKey, isValidDedupeKey)
- `SC004ValidationTest`: Integration test explicitly measuring false positive rate
- `SC005ValidationTest`: Integration test explicitly measuring detection recall rate
- `IndexUsageTest`: Integration test using EXPLAIN QUERY PLAN for verification

**Code Quality Improvements:**

- `AtomicKeyUpdate`: Refactored saveKeysToEntity using json_set()
- `TypeSafeQueryByArrayKey`: Type-narrowed queryByArrayKey method
- `TransactionalKeyGeneration`: IMMEDIATE transaction wrapper for key updates

**Search Integration:**

- `HashKeySearchOptimization`: SearchService methods using hash keys
- `EmailKeyIndex`: Optional index on email_keys array (if needed)
- `PhoneKeyIndex`: Optional index on phone_keys array (if needed)

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: Test coverage for functional requirements increases from 75% to 100% (all FR-001 to FR-012 from 008 have tests).
- **SC-002**: Test coverage for success criteria increases from 60% to 100% (explicit tests for SC-004, SC-005 added).
- **SC-003**: Zero SQL injection vulnerabilities detected by static analysis tools (ESLint security rules, manual audit).
- **SC-004**: Hash key operations use atomic updates - verified by concurrency stress test (100 parallel updates, zero data corruption).
- **SC-005**: Search performance with hash key optimization shows ≥30% improvement over property-based search (measured with 10K contacts).
- **SC-006**: Database index usage verified programmatically via EXPLAIN QUERY PLAN in CI/CD pipeline.

## Clarifications

### Session 2026-01-21

- Q: Should this feature include vector similarity integration (Stage 3.5 from spec 009)? → A: No - defer vector similarity to separate feature. Focus on test coverage and code quality.
- Q: Are breaking changes to the hash key API acceptable? → A: No - this is a refinement feature, not a redesign. API compatibility must be preserved.
- Q: What's the priority order for improvements? → A: P1 (Test coverage + code safety), P2 (Search integration), P3 (Performance metrics).

## Assumptions

- Existing deduplication tests continue to pass (no regressions).
- SQLite version ≥3.38 supports `json_set()` function.
- Hash key structure (primary_key, email_keys, phone_keys) remains unchanged.
- Repository pattern exception for DedupeKeyService is accepted (documented in architecture).

## Out of Scope

- Vector similarity integration (Stage 3.5) - deferred to future feature.
- Migration of existing hash key format - not needed.
- Changes to SHA-256 algorithm or truncation length - validated as appropriate.
- Refactoring of DeduplicationOrchestrator (approaching 1000-line limit but acceptable).
- Gmail dot-stripping or provider-specific email normalization (intentionally conservative).

## Dependencies

- Existing 008-golden-record-hash feature (fully implemented).
- SQLite ≥3.38 for `json_set()` support.
- TypeScript strict mode for type narrowing.
- Vitest test framework for new tests.
- ESLint security plugin for SQL injection detection.

## References

### Code Review Reports

- Code Review (code-reviewer agent): 8.8/10 overall, 3 important issues, 6 minor improvements
- Test Coverage (test-engineer agent): 75% FR coverage, 60% SC coverage, gaps in hashUtils, SC-004, SC-005
- Architecture Review (architect-review agent): Strong alignment, repository pattern exception noted
- Industry Best Practices (general-purpose agent): Exceeds Salesforce/HubSpot, LLM verification is unique
- Search Integration (Explore agent): Hash keys not integrated into SearchService, vector similarity planned

### Parent Feature

- [008-golden-record-hash spec](../008-golden-record-hash/spec.md)
- [008-golden-record-hash plan](../008-golden-record-hash/plan.md)
- [008-golden-record-hash tasks](../008-golden-record-hash/tasks.md)
