# Quickstart: Deduplication System Improvements

**Feature**: 009-dedup-improvements | **Date**: 2026-01-21

## Prerequisites

- Node.js 22+
- npm 10+
- SQLite 3.38+ (bundled with Electron)

## Setup

```bash
# Clone and install (if not already done)
git clone <repo-url>
cd PersonalFlow
npm install

# Verify branch
git checkout feature/dedup-improvements
```

## Running Tests

### All Tests

```bash
npm test
```

### Specific Test Suites

```bash
# Hash utilities unit tests (FR-001, FR-002)
npm test -- tests/unit/utils/hashUtils.test.ts

# False positive validation (SC-004)
npm test -- tests/integration/deduplication/SC004-false-positives.test.ts

# Detection rate validation (SC-005)
npm test -- tests/integration/deduplication/SC005-detection-rate.test.ts

# Concurrency stress test (SC-004 atomic updates)
npm test -- tests/integration/deduplication/concurrency-stress.test.ts

# Index usage verification (SC-006)
npm test -- tests/integration/deduplication/index-usage.test.ts

# Hash key search optimization (FR-010, FR-011)
npm test -- tests/integration/search/hash-key-search.test.ts
```

### Coverage Report

```bash
npm run test:coverage
```

## Development

### Type Checking

```bash
npm run typecheck
```

### Linting

```bash
npm run lint
```

### Development Server

```bash
npm run dev
```

## Key Files

### Source Code

| File | Purpose |
|------|---------|
| `src/utils/hashUtils.ts` | SHA-256 hash utilities (NEW) |
| `src/services/kg/workflows/deduplication/DedupeKeyService.ts` | Key management service (NEW) |
| `src/services/kg/SearchService.ts` | Extended with hash key methods |
| `src/repositories/EntityRepository.ts` | Atomic update methods |

### Tests

| File | Coverage |
|------|----------|
| `tests/unit/utils/hashUtils.test.ts` | FR-001, FR-002 |
| `tests/integration/deduplication/SC004-false-positives.test.ts` | SC-004 |
| `tests/integration/deduplication/SC005-detection-rate.test.ts` | SC-005 |
| `tests/integration/deduplication/concurrency-stress.test.ts` | SC-004 |
| `tests/integration/deduplication/index-usage.test.ts` | SC-006 |

### Contracts

| File | Purpose |
|------|---------|
| `specs/009-dedup-improvements/contracts/hash-utils.ts` | Hash utility types |
| `specs/009-dedup-improvements/contracts/dedupe-key-service.ts` | Service interface |
| `specs/009-dedup-improvements/contracts/search-service-extensions.ts` | Search extensions |
| `specs/009-dedup-improvements/contracts/test-contracts.ts` | Test fixtures |

## Usage Examples

### Generate Dedupe Key

```typescript
import { generateDedupeKey, isValidDedupeKey } from '@/utils/hashUtils';

// Generate key from contact data
const key = generateDedupeKey('john.doe@example.com');
console.log(key); // 'a1b2c3d4e5f6a7b8' (16 chars)

// Validate key format
console.log(isValidDedupeKey(key)); // true
console.log(isValidDedupeKey('invalid')); // false
```

### Query by Hash Key

```typescript
import { DedupeKeyService } from '@/services/kg/workflows/deduplication/DedupeKeyService';

const service = new DedupeKeyService(dbService, entityRepository);

// Find contacts by email hash
const result = await service.queryByArrayKey('email_keys', emailHash);
if (result.success) {
  console.log(`Found ${result.data.length} matches`);
}
```

### Hash Key Search

```typescript
import { SearchService } from '@/services/kg/SearchServiceFacade';

const searchService = new SearchService(/* deps */);

// Optimized email search using hash keys
const result = await searchService.findByEmailOptimized('john@example.com', {
  preferHashLookup: true,
  includeMetrics: true,
});

if (result.success) {
  console.log(`Found: ${result.data.entities.length}`);
  console.log(`Used hash index: ${result.data.usedHashIndex}`);
  console.log(`Time: ${result.data.executionTimeMs}ms`);
}
```

## Verification Checklist

Before submitting PR:

- [ ] `npm run typecheck` passes
- [ ] `npm run lint` passes with 0 warnings
- [ ] `npm test` passes
- [ ] Coverage report shows 100% FR coverage
- [ ] Coverage report shows 100% SC coverage
- [ ] No TypeScript errors in new files
- [ ] EXPLAIN QUERY PLAN tests pass (SC-006)

## Troubleshooting

### SQLite json_set() not available

**Symptom**: `no such function: json_set`

**Solution**: Ensure SQLite version is 3.38+. This is bundled with Electron 38.x, so upgrading Electron should resolve.

### Concurrency test flaky

**Symptom**: Intermittent failures in stress test

**Solution**: Increase jitter interval or reduce parallel count. The 10ms jitter with 100 parallel updates should be stable on most systems.

### Index not being used

**Symptom**: EXPLAIN QUERY PLAN shows SCAN TABLE

**Solution**: Ensure index exists and query matches index conditions:
- WHERE clause must include `is_current = 1` and `type = 'Contact'`
- Use exact property path: `json_extract(properties, '$.primary_key')`
