# Quickstart: Service Layer Refactoring

**Feature**: 011-service-refactor
**Date**: 2026-01-23

## Overview

This guide provides a quick reference for implementing the service layer refactoring. The goal is to reduce three oversized files to under 500 lines each while maintaining 100% backward compatibility.

## P0 Gate: Fix Tests First

**CRITICAL**: Before any code changes to service files, all tests must be passing.

### Current Test Status

```bash
# Run tests for target services
npx vitest run tests/unit/repositories/EntityRepository.test.ts \
  tests/unit/services/kg/IntelligenceService.test.ts \
  tests/unit/services/kg/RelationshipService.test.ts

# Expected: All 115 unit tests pass ✅
```

### Integration Tests to Fix

| Test File | Issue | Fix |
|-----------|-------|-----|
| `src/services/kg/__tests__/RelationshipService.integration.test.ts` | `EntityService is not a constructor` | Change import to `EntityServiceFacade` |
| `tests/integration/kg/RelationshipServiceFacade.test.ts` | Cannot find package | Fix path alias or use relative import |
| `tests/integration/kg/IntelligenceServiceFacade.test.ts` | Embedding storage fails | Debug EmbeddingService |
| `src/services/kg/__tests__/IntelligenceService.integration.test.ts` | Extraction failures | Review LLM mock setup |

## Refactoring Strategy

### Pattern: Thin Facade + Specialized Services

```typescript
// BEFORE: Monolithic service with embedded logic
class MyService {
  doSomething() {
    // 200 lines of logic here
  }
  doSomethingElse() {
    // 300 lines of logic here
  }
}

// AFTER: Facade delegating to specialized services
class MyService {
  private somethingService: SomethingService;
  private somethingElseService: SomethingElseService;

  doSomething() {
    return this.somethingService.execute();
  }
  doSomethingElse() {
    return this.somethingElseService.execute();
  }
}
```

## File-by-File Approach

### 1. IntelligenceService (1,250 → <500 lines)

**Existing helpers to delegate to:**
- `src/services/kg/intelligence/EntityExtractionService.ts` (556 lines)
- `src/services/kg/intelligence/EmbeddingService.ts` (137 lines)
- `src/services/kg/intelligence/DuplicationIntelligenceService.ts` (582 lines)

**Steps:**
1. Identify methods that can delegate to existing services
2. Replace inline logic with delegation calls
3. Keep only initialization, coordination, and public API in main file
4. Run tests after each change

### 2. RelationshipService (2,386 → <500 lines)

**Existing helpers to delegate to:**
- `src/services/kg/relationship/RelationshipCRUDService.ts` (443 lines)
- `src/services/kg/relationship/RelationshipNetworkService.ts` (569 lines)
- `src/services/kg/relationship/RelationshipQueryService.ts` (277 lines)
- `src/services/kg/relationship/RelationshipHelperService.ts` (613 lines)

**Steps:**
1. Map public methods to appropriate helper service
2. Replace inline implementations with delegation
3. Move remaining logic to helpers if needed
4. Verify graph traversal tests pass

### 3. EntityRepository (762 → <500 lines)

**Existing helpers to delegate to:**
- `src/repositories/helpers/EntityEmbeddingHelper.ts`
- `src/repositories/helpers/EntityMapperHelper.ts`
- `src/repositories/helpers/EntityValidationHelper.ts`

**Steps:**
1. Extract remaining type-specific operations to helpers
2. Extract complex query building to QueryHelper
3. Keep only core IRepository implementation
4. Verify CRUD tests pass

## Validation Checklist

After each file is refactored:

```bash
# 1. Check line count
wc -l <refactored-file>  # Must be < 500

# 2. Run ESLint
npm run lint -- --no-error-on-unmatched-pattern <refactored-file>
# No complexity violations allowed

# 3. Run TypeScript check
npm run typecheck

# 4. Run all tests
npm test

# 5. Run affected integration tests
npx vitest run tests/integration/kg/
```

## Common Patterns

### Delegation Pattern

```typescript
// In main service
async extractEntities(input: string): Promise<ServiceResult<Entity[]>> {
  return this.entityExtractionService.extract(input, this.options);
}
```

### Initialization Pattern

```typescript
async initialize(): Promise<void> {
  // Initialize helpers first
  await this.extractionService.initialize();
  await this.embeddingService.initialize();

  // Then mark self as initialized
  this._initialized = true;
}
```

### Error Handling Preservation

```typescript
// Preserve existing error handling behavior
try {
  return await this.helper.doWork();
} catch (error) {
  // Same error handling as before
  return ServiceResult.error(ERROR_CODES.OPERATION_FAILED, error.message);
}
```

## Success Criteria

- [ ] SC-000: All tests pass before refactoring begins
- [ ] SC-001: All three files under 500 lines
- [ ] SC-002: No eslint-disable for complexity rules
- [ ] SC-003: All existing tests pass without modification
- [ ] SC-004: Build completes successfully
- [ ] SC-005: Code quality check passes
- [ ] SC-006: Each extracted service has <5 dependencies
- [ ] SC-007: All functions have complexity <15

## Quick Commands

```bash
# Check current line counts
wc -l src/services/kg/IntelligenceService.ts \
      src/services/kg/RelationshipService.ts \
      src/repositories/EntityRepository.ts

# Run full test suite
npm test

# Check for ESLint violations
npm run lint

# TypeScript check
npm run typecheck

# Build
npm run build
```
