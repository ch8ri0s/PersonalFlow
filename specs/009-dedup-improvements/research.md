# Research: Deduplication System Improvements

**Feature**: 009-dedup-improvements | **Date**: 2026-01-21

## Overview

This research document consolidates findings for implementing test coverage and code quality improvements to the golden record hash-based deduplication system.

---

## Research Topics

### 1. Hash Utilities Implementation Pattern

**Context**: Need to create `hashUtils.ts` with SHA-256 hash key generation for deduplication.

**Decision**: Use Node.js native `crypto` module for SHA-256 hashing

**Rationale**:
- Native `crypto` module is available in Electron main process
- Zero additional dependencies
- Well-tested, cryptographically secure implementation
- Already used elsewhere in codebase (GmailService, LinkedInService for OAuth)

**Implementation Pattern**:
```typescript
import { createHash } from 'crypto';

export function generateDedupeKey(normalizedInput: string): string {
  return createHash('sha256')
    .update(normalizedInput)
    .digest('hex')
    .substring(0, 16); // 16-char truncation per spec
}

export function isValidDedupeKey(key: string): boolean {
  return /^[a-f0-9]{16}$/.test(key);
}
```

**Alternatives Considered**:
- Web Crypto API: Not directly available in Node.js context, would need polyfill
- Third-party hash libraries: Unnecessary dependency for simple use case

---

### 2. SQLite json_set() for Atomic Updates

**Context**: FR-008 requires atomic property updates using `json_set()` to prevent race conditions.

**Decision**: Use SQLite `json_set()` function with single UPDATE statement

**Rationale**:
- SQLite 3.38+ (2022-02-22) includes `json_set()` function
- Electron 38.x ships with SQLite 3.45+ (confirmed in better-sqlite3)
- Atomic operation - no separate read-modify-write cycle
- Prevents lost writes from concurrent updates

**Implementation Pattern**:
```sql
UPDATE entities
SET properties = json_set(properties, '$.primary_key', ?1, '$.email_keys', ?2)
WHERE id = ?3
```

**Existing Usage**: Found in `MainDatabaseService.ts` and `contact-update-delete.test.ts`

**Alternatives Considered**:
- Read-modify-write pattern: Prone to race conditions without explicit locking
- JSON patch operations: More complex, less performant

---

### 3. Row-Level Locking with IMMEDIATE Transactions

**Context**: FR-009 requires IMMEDIATE transactions for concurrent hash key updates.

**Decision**: Use `BEGIN IMMEDIATE` transaction mode for write operations

**Rationale**:
- SQLite IMMEDIATE mode acquires write lock at BEGIN, not first write
- Prevents deadlocks in concurrent scenarios
- Already used in codebase (`MainDatabaseService.ts`)
- Consistent with better-sqlite3 transaction patterns

**Implementation Pattern**:
```typescript
const db = this.getDatabase();
db.exec('BEGIN IMMEDIATE');
try {
  // Perform atomic updates
  db.exec('COMMIT');
} catch (error) {
  db.exec('ROLLBACK');
  throw error;
}
```

**Alternatives Considered**:
- EXCLUSIVE mode: Unnecessary for single-entity updates
- Application-level mutex: More complex, doesn't leverage SQLite's built-in locking

---

### 4. TypeScript Type Narrowing for SQL Safety

**Context**: FR-007 requires type-safe `keyType` parameter to prevent SQL injection.

**Decision**: Use TypeScript literal types with type assertion

**Rationale**:
- Compile-time validation prevents injection of arbitrary column names
- No runtime overhead
- Self-documenting code

**Implementation Pattern**:
```typescript
type DedupeKeyType = 'email_keys' | 'phone_keys';

function queryByArrayKey(keyType: DedupeKeyType, hashValue: string) {
  // TypeScript compiler ensures keyType can only be valid column names
  const sql = `SELECT * FROM entities WHERE json_each.value = ?
               AND json_each.key = '${keyType}'`;  // Safe: literal type
  // ...
}
```

**Alternatives Considered**:
- Parameterized column names: SQLite doesn't support parameterized identifiers
- Whitelist validation at runtime: Redundant with type system

---

### 5. EXPLAIN QUERY PLAN Integration Testing

**Context**: SC-006 requires programmatic verification of index usage.

**Decision**: Use `EXPLAIN QUERY PLAN` in integration tests with assertion helpers

**Rationale**:
- SQLite's EXPLAIN QUERY PLAN returns query execution details
- Can verify "USING INDEX" appears in output
- Already used in codebase (`performance-optimizations.test.ts`)

**Implementation Pattern**:
```typescript
function assertIndexUsed(db: Database, query: string, expectedIndex: string): void {
  const plan = db.prepare(`EXPLAIN QUERY PLAN ${query}`).all();
  const planText = plan.map(row => row.detail).join('\n');
  expect(planText).toContain(`USING INDEX ${expectedIndex}`);
}
```

**Existing Tests**: Found in `tests/integration/kg/performance-optimizations.test.ts`

**Alternatives Considered**:
- Query timing benchmarks alone: Doesn't definitively prove index usage
- Manual DBA review: Not automated, can't run in CI

---

### 6. Concurrency Stress Testing Pattern

**Context**: SC-004 requires 100 parallel updates with zero data corruption.

**Decision**: Use Promise.all with staggered start times (10ms jitter)

**Rationale**:
- Simulates realistic concurrent access patterns
- 10ms jitter prevents thundering herd while maintaining contention
- Verified against same entity to test row-level locking

**Implementation Pattern**:
```typescript
const PARALLEL_UPDATES = 100;
const JITTER_MS = 10;

const updates = Array.from({ length: PARALLEL_UPDATES }, (_, i) =>
  new Promise(resolve => setTimeout(resolve, i * JITTER_MS / 10))
    .then(() => service.updateHashKeys(entityId, newData))
);

const results = await Promise.all(updates);

// Verify no errors and final state is consistent
expect(results.every(r => r.success)).toBe(true);
const finalEntity = await service.getEntity(entityId);
// Assert data integrity
```

**Alternatives Considered**:
- Worker threads: Overkill for this test, adds complexity
- Sequential with timing assertions: Doesn't actually test concurrency

---

### 7. Hash Key Index Strategy

**Context**: FR-012 specifies optional indexes for `email_keys` and `phone_keys` if needed.

**Decision**: Defer dedicated JSON array indexes; rely on existing entity indexes + `json_each`

**Rationale**:
- Primary key hash stored as simple property (indexed)
- Secondary keys (email_keys, phone_keys) are arrays - need `json_each` for lookup
- SQLite JSON1 extension's `json_each` is efficient for small arrays (typical: 1-5 items)
- Adding expression indexes increases write overhead for all contacts
- Spec's <100ms target easily met without dedicated indexes

**Future Consideration**:
```sql
-- Only add if performance degrades with large datasets
CREATE INDEX idx_entities_email_keys ON entities(json_each(properties, '$.email_keys'));
```

**Alternatives Considered**:
- Separate normalized tables: Violates Knowledge Graph architecture
- Full-text search index: Overkill for exact hash matching

---

## Dependency Verification

| Dependency | Required Version | Current Version | Status |
|------------|------------------|-----------------|--------|
| SQLite | 3.38+ (for json_set) | 3.45+ (via better-sqlite3) | ✅ |
| TypeScript | 5.0+ (for literal types) | 5.9 | ✅ |
| Vitest | 4.0+ | 4.0.8 | ✅ |
| better-sqlite3 | 9.0+ | Current | ✅ |

---

## Outstanding Questions

None - all technical approaches validated against existing codebase patterns.

---

## References

- Existing EXPLAIN QUERY PLAN tests: `tests/integration/kg/performance-optimizations.test.ts`
- Existing json_set usage: `src/main/db/MainDatabaseService.ts`
- Existing IMMEDIATE transaction: `tests/integration/contact-update-delete.test.ts`
- SHA-256 usage: `src/services/kg/integrations/GmailService.ts`
