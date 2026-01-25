# Research: Service Layer Refactoring

**Feature**: 011-service-refactor
**Date**: 2026-01-23
**Status**: Complete

## Research Summary

This document consolidates findings from analyzing the codebase to resolve unknowns in the Technical Context and prepare for implementation.

---

## 1. Test Failure Root Causes

### Decision: Fix import/instantiation issues before refactoring

### Analysis

**Issue 1: RelationshipService.integration.test.ts - EntityService not a constructor**
- Location: `src/services/kg/__tests__/RelationshipService.integration.test.ts:33`
- Cause: Test imports `EntityService` from `EntityService.types.ts` which exports an **interface**, not a class
- Fix: Import `EntityServiceFacade as EntityService` from `EntityServiceFacade.ts`

**Issue 2: RelationshipServiceFacade.test.ts - Cannot find package**
- Location: `tests/integration/kg/RelationshipServiceFacade.test.ts:14`
- Cause: Uses `@services/kg/RelationshipServiceFacade` path alias but file exists at different location
- Fix: Verify tsconfig paths or use relative import

**Issue 3: IntelligenceServiceFacade.test.ts - Embedding storage failures**
- Location: `tests/integration/kg/IntelligenceServiceFacade.test.ts:108,145`
- Cause: `storeResult.success` is false - embedding storage operation failing
- Fix: Investigate EmbeddingService implementation or test setup

**Issue 4: IntelligenceService.integration.test.ts - LLM extraction issues**
- Location: `src/services/kg/__tests__/IntelligenceService.integration.test.ts:283,421,484`
- Cause: Entity extraction returning empty/unexpected results
- Fix: Review LLM mock setup or extraction logic

### Alternatives Considered
- Skip failing tests: Rejected - violates P0 requirement
- Mark tests as TODO: Rejected - hides technical debt

---

## 2. Existing Extraction Patterns

### Decision: Follow established facade + helper service pattern

### Analysis

The codebase already has extensive extraction in progress:

**Intelligence Services** (3,954 total helper lines):
| Service | Lines | Purpose |
|---------|-------|---------|
| EntityExtractionService.ts | 556 | LLM-based entity extraction |
| DuplicationIntelligenceService.ts | 582 | Duplicate detection logic |
| InsightsService.ts | 475 | Entity insights generation |
| RelationshipInferenceService.ts | 278 | Infer relationships from data |
| EmbeddingService.ts | 137 | Embedding generation |
| helpers/EntityExtractionHelpers.ts | ~100 | Extraction utilities |

**Relationship Services** (1,902 total helper lines):
| Service | Lines | Purpose |
|---------|-------|---------|
| RelationshipCRUDService.ts | 443 | Basic CRUD operations |
| RelationshipHelperService.ts | 613 | Domain-specific helpers |
| RelationshipNetworkService.ts | 569 | Graph traversal, pathfinding |
| RelationshipQueryService.ts | 277 | Statistics, queries |
| helpers/* | ~400 | Various helper utilities |

**Repository Helpers** (existing):
| Helper | Purpose |
|--------|---------|
| EntityEmbeddingHelper.ts | Embedding operations |
| EntityMapperHelper.ts | Object mapping |
| EntityValidationHelper.ts | Validation logic |
| RelationEntityHelper.ts | Relation entities |
| RelationMapperHelper.ts | Relation mapping |
| RelationQueryHelper.ts | Relation queries |
| RelationSearchHelper.ts | Relation search |
| RelationValidationHelper.ts | Relation validation |

### Pattern Observed

1. **Facade Pattern**: Main service (e.g., `RelationshipServiceFacade`) coordinates specialized services
2. **Service Separation**: Operations split by concern (CRUD, Query, Network, Helper)
3. **Helper Classes**: Pure functions extracted to `helpers/` subdirectory
4. **Index Exports**: Central `index.ts` for clean imports

### Alternatives Considered
- Create new pattern: Rejected - existing pattern is well-established
- Merge all helpers back: Rejected - would increase file sizes

---

## 3. API Contracts to Preserve

### Decision: Document all public methods as immutable contracts

### Analysis

**IntelligenceService Public API** (must remain unchanged):
```typescript
// Core methods
initialize(): Promise<void>
extractEntities(input: string | ParsedHTML, options?): Promise<ServiceResult<ExtractedEntity[]>>
generateEmbedding(text: string, options?): Promise<ServiceResult<number[]>>
findDuplicates(entityId: string, options?): Promise<ServiceResult<DuplicateMatch[]>>
enrichEntity(entityId: string): Promise<ServiceResult<Entity>>

// Health and status
getStatus(): ServiceStatus
isInitialized(): boolean
```

**RelationshipService Public API** (must remain unchanged):
```typescript
// CRUD operations
createRelationship(from: string, to: string, type: string, data?): Promise<ServiceResult<Relation>>
getRelationship(id: string): Promise<ServiceResult<Relation | null>>
updateRelationship(id: string, updates: object): Promise<ServiceResult<Relation>>
deleteRelationship(id: string): Promise<ServiceResult<boolean>>

// Query operations
findRelationships(entityId: string, options?): Promise<ServiceResult<Relation[]>>
traverseGraph(startId: string, depth: number): Promise<ServiceResult<GraphNode[]>>
getNetworkGraph(entityId: string, options?): Promise<ServiceResult<NetworkGraph>>

// Batch operations
createBatch(relations: CreateRelationInput[]): Promise<ServiceResult<BatchResult>>
```

**EntityRepository Public API** (must remain unchanged):
```typescript
// IRepository interface compliance
create(entity: EntityCreateInput): Promise<Entity>
get(id: string): Promise<Entity | null>
update(id: string, data: Partial<Entity>): Promise<Entity>
delete(id: string): Promise<boolean>
find(filter: EntityFilter, options?): Promise<Entity[]>
count(filter?: EntityFilter): Promise<number>

// Extended operations
findByType(type: EntityType): Promise<Entity[]>
findByEmail(email: string): Promise<Entity | null>
findSimilar(embedding: number[], threshold: number): Promise<Entity[]>
```

### Alternatives Considered
- Extend APIs during refactoring: Rejected - out of scope per spec
- Deprecate old methods: Rejected - breaks backward compatibility

---

## 4. Refactoring Strategy

### Decision: Delegation pattern - main service becomes thin facade

### Analysis

**IntelligenceService Refactoring**:
Current state: 1,250 lines with logic embedded
Target state: <500 lines delegating to:
- EntityExtractionService (already exists, 556 lines)
- EmbeddingService (already exists, 137 lines)
- DuplicationIntelligenceService (already exists, 582 lines)

Strategy:
1. IntelligenceService becomes pure facade (initialization, coordination, public API)
2. All logic moved to existing specialized services
3. No new services needed - only delegation wiring

**RelationshipService Refactoring**:
Current state: 2,386 lines with embedded traversal/query logic
Target state: <500 lines delegating to:
- RelationshipCRUDService (already exists, 443 lines)
- RelationshipNetworkService (already exists, 569 lines)
- RelationshipQueryService (already exists, 277 lines)
- RelationshipHelperService (already exists, 613 lines)

Strategy:
1. RelationshipService delegates all operations to specialized services
2. Move remaining embedded logic to appropriate helper
3. Main service handles only coordination

**EntityRepository Refactoring**:
Current state: 762 lines
Target state: <500 lines delegating to:
- EntityEmbeddingHelper (exists)
- EntityMapperHelper (exists)
- EntityValidationHelper (exists)

Strategy:
1. Extract remaining query building logic to helpers
2. Extract type-specific operations to helpers
3. Repository keeps only core IRepository implementation

### Alternatives Considered
- Create new facade layer: Rejected - facades already exist
- Micro-service extraction: Rejected - over-engineering for desktop app

---

## 5. Testing Strategy

### Decision: Fix P0 tests first, then validate after each extraction

### Analysis

**P0 Phase** (before any code changes):
1. Fix import issues in integration tests
2. Verify all 115 unit tests continue passing
3. Fix remaining 24 integration test failures
4. Establish green baseline

**Refactoring Phase** (after P0):
1. Refactor one file at a time
2. Run full test suite after each change
3. No new tests needed - existing coverage validates compatibility

**Test File Organization**:
```
tests/unit/
├── repositories/EntityRepository.test.ts          # 53 tests ✅
├── services/kg/IntelligenceService.test.ts        # 24 tests ✅
├── services/kg/RelationshipService.test.ts        # 38 tests ✅
└── services/kg/facades/*.test.ts                  # Facade tests

tests/integration/kg/
├── IntelligenceServiceFacade.test.ts              # Needs fixes
└── RelationshipServiceFacade.test.ts              # Needs fixes

src/services/kg/__tests__/
├── IntelligenceService.integration.test.ts        # Needs fixes
└── RelationshipService.integration.test.ts        # Needs fixes
```

### Alternatives Considered
- Write new tests first: Rejected - existing tests are the compatibility contract
- Parallel test development: Rejected - would slow down refactoring
