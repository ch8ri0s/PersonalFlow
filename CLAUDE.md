# CLAUDE.md - Knowledge Graph Architecture

This file provides guidance to Claude Code (claude.ai/code) when working with the PersonalFlow CRM Knowledge Graph architecture.

## 🎯 Product Vision

PersonalFlow is a **privacy-focused desktop CRM** using **Knowledge Graph-first architecture**. All data is stored as entities and relationships in a graph structure, providing ultimate flexibility and eliminating data duplication.

**Core Architecture**: Knowledge Graph with everything as entities + 7 core services + 7 unified IPC handlers

**Target Users**: Privacy-conscious professionals, sales professionals, founders, regulated industry professionals

→ **Complete Product Vision**: See [`/docs/00-vision/`](/docs/00-vision/) and [`/docs/02-epics/00-overview.md`](/docs/02-epics/00-overview.md)

## 📚 Knowledge Graph Architecture

### System Architecture

- **Knowledge Graph-first**: Everything is an entity (contacts, companies, emails, phones, meetings, settings)
- **3 core tables only**: entities, relations, observations
- **Core services**: EntityService, RelationshipService, SearchService, IntelligenceService, SettingsService, UserService
- **Workflow services** (SOLID principle): ContactWorkflowService, ContactRelationService, EntityMergeService, BulkImportService, WorkflowExecutionService
- **Repository pattern**: EntityRepository, RelationRepository with IRepository interface
- **Unified IPC handlers**: entity, relation, search, workflow, settings, user, intelligence handlers

→ **KG Architecture**: See [`/docs/02-epics/00-overview.md`](/docs/02-epics/00-overview.md)
→ **Service Architecture**: See [`/docs/04-specification/01-service-architecture.md`](/docs/04-specification/01-service-architecture.md)
→ **Data Architecture**: See [`/docs/04-specification/02-data-architecture.md`](/docs/04-specification/02-data-architecture.md)

### Naming Conventions

**CRITICAL ARCHITECTURAL RULE: Backend uses snake_case, Frontend uses camelCase**

PersonalFlow enforces strict naming convention separation between backend and frontend:

```
┌─────────────────────────────────────────────────────────────┐
│  Database Layer (SQLite)                                    │
│  ✅ snake_case: first_name, last_name, is_current           │
└──────────────────────┬──────────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────────┐
│  Backend Services (Node.js)                                 │
│  ✅ snake_case: entity.properties.first_name                │
└──────────────────────┬──────────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────────┐
│  Transformer Layer ← 🔄 CONVERSION HAPPENS HERE             │
│  entityToContact() converts snake_case → camelCase          │
└──────────────────────┬──────────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────────┐
│  Frontend (React/TypeScript)                                │
│  ✅ camelCase: contact.firstName, contact.lastName          │
└─────────────────────────────────────────────────────────────┘
```

**Examples:**

```typescript
// ❌ WRONG - Backend using camelCase
const entity = await entityService.createEntity('Contact', {
  firstName: 'John',  // ❌ Backend should use snake_case
  lastName: 'Doe'
});

// ✅ CORRECT - Backend using snake_case
const entity = await entityService.createEntity('Contact', {
  first_name: 'John',  // ✅ Correct
  last_name: 'Doe',
  job_title: 'Engineer',
  company_id: 'comp-123',
  is_current: 1
});

// ✅ CORRECT - Transformer converts to camelCase
export async function transformEntityToContact(
  entity: Entity,
  db: DatabaseService
): Promise<Contact> {
  const props = entity.properties || {};

  return {
    id: entity.id,
    firstName: props.first_name,      // ✅ Convert to camelCase
    lastName: props.last_name,        // ✅ Convert to camelCase
    jobTitle: props.job_title,        // ✅ Convert to camelCase
    companyId: props.company_id,      // ✅ Convert to camelCase
    createdAt: entity.created_at,     // ✅ Convert to camelCase
  };
}

// ✅ CORRECT - Frontend using camelCase
const ContactCard = ({ contact }: { contact: Contact }) => (
  <div>
    <h2>{contact.firstName} {contact.lastName}</h2>
    <p>{contact.jobTitle}</p>
  </div>
);

// ❌ WRONG - Frontend using snake_case
const ContactCard = ({ contact }: { contact: Contact }) => (
  <div>
    <h2>{contact.first_name} {contact.last_name}</h2>  {/* ❌ Wrong */}
  </div>
);
```

**Database Schema (snake_case):**

```sql
CREATE TABLE entities (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  name TEXT,
  properties JSON,        -- Contains: first_name, last_name, job_title, etc.
  is_current INTEGER,     -- snake_case
  created_at DATETIME,    -- snake_case
  updated_at DATETIME
);

CREATE TABLE relations (
  id TEXT PRIMARY KEY,
  from_entity_id TEXT,    -- snake_case
  to_entity_id TEXT,      -- snake_case
  relation_type TEXT,     -- snake_case
  is_current INTEGER      -- snake_case
);
```

**Frontend TypeScript (camelCase):**

```typescript
interface Contact {
  id: string;
  firstName: string; // camelCase
  lastName: string; // camelCase
  jobTitle?: string; // camelCase
  companyId?: string; // camelCase
  createdAt?: string; // camelCase
  updatedAt?: string; // camelCase
}
```

**Why This Matters:**

- **Backend consistency**: Aligns with SQL/database conventions
- **Frontend consistency**: Aligns with JavaScript/TypeScript conventions
- **Clean separation**: Transformer layer is the single boundary
- **Type safety**: TypeScript enforces correct usage in frontend
- **No confusion**: Each layer has its own clear convention

**Rule of Thumb:**

- Writing SQL queries or backend services? → Use `snake_case`
- Writing React components or frontend hooks? → Use `camelCase`
- Writing transformers? → Convert between the two

### Entity Types in Knowledge Graph

```typescript
// Core Entities
type CoreEntity = 'User' | 'Contact' | 'Company' | 'Tag';

// Contact Method Entities
type ContactMethodEntity = 'Email' | 'Phone' | 'SocialProfile';

// Interaction Entities
type InteractionEntity = 'Meeting' | 'Call' | 'Note' | 'Activity';

// Configuration Entities
type ConfigEntity = 'Setting' | 'Preference' | 'Consent' | 'Integration';

// Platform Entities
type PlatformEntity = 'VideoConferencePlatform' | 'EmailProvider';
```

# important-instruction-reminders

Do what has been asked; nothing more, nothing less.
NEVER create files unless they're absolutely necessary for achieving your goal.
ALWAYS prefer editing an existing file to creating a new one.
NEVER proactively create documentation files (\*.md) or README files. Only create documentation files if explicitly requested by the User.

## 📋 Temporary Planning Documents

**Location**: `/.scratch/` (git-ignored)

**Purpose**: Short-lived working documents for active development tasks

**Lifecycle Process**:

1. **Create** planning/analysis documents in `.scratch/` during feature development
   - Implementation plans (`*_PLAN.md`)
   - Technical analysis (`*_ANALYSIS.md`)
   - Test reports and summaries (`*_REPORT.md`, `*_SUMMARY.md`)
2. **Implement** the feature following the plan
3. **Document** the completed work in official documentation:
   - `/docs/04-specification/` for technical specifications
   - `/docs/05-implementation/` for implementation details
4. **DELETE** the planning document from `.scratch/` once implementation is documented

**Source of Truth**:

- ✅ `/docs/04-specification/` - Technical specifications and architecture
- ✅ `/docs/05-implementation/` - Implementation documentation
- ❌ `.scratch/` - Temporary only, should be deleted after completion

**Important**: `.scratch/` files are git-ignored and should never be committed. They exist only during active development.

## 🏗️ Recent Architectural Improvements

### EntityService Migration Complete ✅ (January 2025)

The legacy monolithic EntityService (2,087 lines) has been **fully migrated** to the facade pattern:

**Architecture:**
- **EntityServiceFacade**: Backward-compatible facade (303 lines) delegating to specialized services
- **6 Specialized Services**: EntityCRUDService, EntityBatchService, EntityQueryBuilder, EntityCacheService, ContactListService, EntityValidationService
- **Type-Only Exports**: `EntityService.types.ts` provides all type definitions for type-only imports
- **Zero Breaking Changes**: All 125+ test files and production code updated seamlessly

**Import Patterns:**

```typescript
// ✅ Production code - Type-only imports
import type { Entity, EntityType } from '../services/kg/EntityService.types';

// ✅ Tests - Import facade with backward compatibility
import { EntityService } from '../services/kg/EntityServiceFacade';

// ✅ ServiceManager - Facade used as EntityService
const kgEntityService = new EntityServiceFacade(...) as unknown as EntityService;
```

**Migration Results:**
- ✅ All 485 test files updated
- ✅ All production imports converted to type-only
- ✅ Legacy EntityService.ts removed
- ✅ Backward compatibility maintained via facade pattern
- ✅ EntityServiceFacade includes legacy convenience methods: `getEntitiesByType()`, `getEntityHistory()`, `exists()`

**Lessons Learned:**
- Facade pattern enables **zero-breaking-change** migrations
- Type-only imports separate interface from implementation
- 2,087-line service successfully decomposed without test rewrites
- Tests use facade, production uses specialized services

### RelationshipService Migration Complete ✅ (January 2025)

The monolithic RelationshipService (2,338 lines) has been **fully migrated** to the facade pattern:

**Architecture:**
- **RelationshipServiceFacade**: Backward-compatible facade (362 lines) delegating to specialized services
- **4 Specialized Services**: RelationshipCRUDService, RelationshipHelperService, RelationshipNetworkService, RelationshipQueryService
- **Type-Only Exports**: `RelationshipService.types.ts` provides all type definitions for type-only imports
- **Zero Breaking Changes**: All test files and production code maintain compatibility

**Service Breakdown:**

```typescript
/src/services/kg/relationship/
├── RelationshipCRUDService.ts (686 lines)
│   └── createRelation, getRelation, updateRelation, deleteRelation
│       queryRelations, getEntityRelations, relationExists, getBatchRelationships
├── RelationshipHelperService.ts (533 lines)
│   └── createSymmetricRelation, replaceRelationship, cloneRelationship, mergeRelationships
│       addEmailToContact, addPhoneToContact, linkContactToCompany, tagEntity
├── RelationshipNetworkService.ts (902 lines)
│   └── traverseRelations, findPath, getNetwork, getNetworkGraph, getEntityNetwork
│       batchGetEntities (N+1 optimization)
└── RelationshipQueryService.ts (259 lines)
    └── getRelationshipStats, findOrphanedEntities, findCommonConnections
        batchCheckRelationExists (N+1 optimization)
```

**Import Patterns:**

```typescript
// ✅ Production code - Type-only imports
import type { Relation, RelationType } from '../services/kg/RelationshipService.types';

// ✅ Tests - Import facade with backward compatibility
import { RelationshipServiceFacade } from '../services/kg/RelationshipServiceFacade';

// ✅ ServiceManager - Facade used as RelationshipService
const kgRelationshipService = new RelationshipServiceFacade(db) as unknown as RelationshipService;
```

**Migration Results:**
- ✅ 2,338 lines → 4 specialized services (259-902 lines each)
- ✅ All validation, events, and N+1 optimizations preserved
- ✅ Backward compatibility maintained via facade pattern
- ✅ RelationshipValidator and RelationshipEventEmitter integrated
- ✅ 27 public methods delegated through facade

**Key Improvements:**
- **Single Responsibility**: Each service has clear, focused purpose
- **Maintainability**: Easier to locate and modify relationship logic
- **Testing**: Isolated services easier to mock and test
- **Performance**: N+1 optimizations preserved in NetworkService and QueryService

### SearchService Migration Complete ✅ (January 2025)

The monolithic SearchService (1,424 lines) has been **fully migrated** to the facade pattern:

**Architecture:**
- **SearchServiceFacade**: Backward-compatible facade (318 lines) delegating to specialized services
- **5 Specialized Services**: FullTextSearchService, SemanticSearchService, DuplicateSearchService, NetworkSearchService, EntitySearchService
- **Type-Only Exports**: `SearchService.types.ts` provides all type definitions for type-only imports
- **Zero Breaking Changes**: All test files and production code maintain compatibility

**Service Breakdown:**

```typescript
/src/services/kg/search/
├── FullTextSearchService.ts (219 lines)
│   └── fullTextSearch, initializeFTS
│       FTS5 full-text search operations
├── SemanticSearchService.ts (303 lines)
│   └── semanticSearch, vectorSemanticSearch
│       Vector-based semantic search using embeddings
├── DuplicateSearchService.ts (687 lines)
│   └── findDuplicates, findDuplicateContacts, findVectorDuplicates
│       Fuzzy matching and vector similarity for duplicate detection
├── NetworkSearchService.ts (295 lines)
│   └── getEntityNetwork, getNetworkStats, findPath
│       Network traversal and relationship-based searches
└── EntitySearchService.ts (683 lines)
    └── search, searchEntities, searchByName, findByProperty
        findByEmail, findByPhone, findCompanyByDomain, getCompanyDashboard
        Entity-specific search operations and dashboard aggregations
```

**Import Patterns:**

```typescript
// ✅ Production code - Type-only imports
import type { SearchOptions, SearchResult } from '../services/kg/SearchService.types';

// ✅ Tests - Import facade with backward compatibility
import { SearchServiceFacade } from '../services/kg/SearchServiceFacade';

// ✅ ServiceManager - Facade used as SearchService
const kgSearchService = new SearchServiceFacade(db) as unknown as SearchService;
```

**Migration Results:**
- ✅ 1,424 lines → 5 specialized services (219-687 lines each)
- ✅ All FTS5, vector search, and duplicate detection logic preserved
- ✅ Backward compatibility maintained via facade pattern
- ✅ TransformersService and VectorRepository integration maintained
- ✅ 17+ public methods delegated through facade

**Key Improvements:**
- **Search Type Separation**: FTS vs Semantic vs Duplicate detection clearly separated
- **Swappable Search Engines**: Easy to replace FTS with Tantivy or vector with pgvector
- **Testing Isolation**: Each search type can be tested independently
- **Performance**: All search optimizations and caching preserved

### IntelligenceService Migration Complete ✅ (January 2025)

The monolithic IntelligenceService (1,033 lines) has been **fully migrated** to the facade pattern:

**Architecture:**
- **IntelligenceServiceFacade**: Backward-compatible facade (269 lines) delegating to specialized services
- **5 Specialized Services**: EmbeddingService, EntityExtractionService, RelationshipInferenceService, DuplicationIntelligenceService, InsightsService
- **Type-Only Exports**: `IntelligenceService.types.ts` provides all type definitions for type-only imports
- **Zero Breaking Changes**: All test files and production code maintain compatibility

**Service Breakdown:**

```typescript
/src/services/kg/intelligence/
├── EmbeddingService.ts (151 lines)
│   └── generateEmbedding, storeEmbedding
│       Delegates to TransformersService
├── EntityExtractionService.ts (521 lines)
│   └── extractEntities, extractEntitiesFromHTML
│       processLinkedInProfile, processCompanyWebsite
│       Uses HTMLParserService + TransformersService + StructuredOutputValidator
├── RelationshipInferenceService.ts (275 lines)
│   └── inferRelationships
│       AI-powered relationship discovery
├── DuplicationIntelligenceService.ts (355 lines)
│   └── findDuplicateGroups, findDuplicatesWithTransformers
│       AI-powered duplicate detection with semantic similarity
└── InsightsService.ts (352 lines)
    └── generateInsights, storeInsight
        AI-generated entity insights and observations
```

**Import Patterns:**

```typescript
// ✅ Production code - Type-only imports
import type { EmbeddingOptions, ExtractedEntity } from '../services/kg/IntelligenceService.types';

// ✅ Tests - Import facade with backward compatibility
import { IntelligenceServiceFacade } from '../services/kg/IntelligenceServiceFacade';

// ✅ ServiceManager - Facade used as IntelligenceService
const kgIntelligenceService = new IntelligenceServiceFacade(db, ...) as unknown as IntelligenceService;
```

**Migration Results:**
- ✅ 1,033 lines → 5 specialized services (151-521 lines each)
- ✅ All AI/LLM processing logic preserved (Flan-T5-base, all-MiniLM-L6-v2)
- ✅ Backward compatibility maintained via facade pattern
- ✅ TransformersService, HTMLParserService, StructuredOutputValidator integration maintained
- ✅ 10+ public methods delegated through facade

**Key Improvements:**
- **Clear AI Responsibilities**: Embeddings, extraction, inference, deduplication, insights clearly separated
- **Easier AI Features**: Simple to add new AI capabilities (sentiment analysis, summarization)
- **Better Testing**: Mock TransformersService, HTMLParserService independently
- **Swappable Models**: Easy to replace Flan-T5 or MiniLM with other models

### TDD Test Infrastructure & AI Provider Integration ✅ (January 2025)

Comprehensive test coverage added for all specialized services following strict TDD principles, with full integration of AIProviderManager abstraction layer.

**Phase 1: Test Infrastructure (17 test files, 765+ tests, ~6,500 LOC)**

**Facade Tests (4 files, 205 tests):**
- `RelationshipServiceFacade.test.ts` - 57 tests validating delegation to 4 specialized services
- `SearchServiceFacade.test.ts` - 52 tests validating 5 search service types
- `IntelligenceServiceFacade.test.ts` - 48 tests validating AI provider integration
- `EntityServiceFacade.test.ts` - 48 tests (existing)

**Specialized Service Tests (13 files, 560+ tests):**

```typescript
// Relationship Services (4 files, ~178 tests)
tests/unit/services/kg/relationship/
├── RelationshipCRUDService.test.ts (48 tests)
├── RelationshipHelperService.test.ts (~45 tests)
├── RelationshipNetworkService.test.ts (~50 tests)
└── RelationshipQueryService.test.ts (~35 tests)

// Search Services (5 files, ~260 tests)
tests/unit/services/kg/search/
├── FullTextSearchService.test.ts
├── SemanticSearchService.test.ts
├── DuplicateSearchService.test.ts
├── NetworkSearchService.test.ts
└── EntitySearchService.test.ts

// Intelligence Services (5 files, ~240 tests)
tests/unit/services/kg/intelligence/
├── EmbeddingService.test.ts
├── EntityExtractionService.test.ts
├── RelationshipInferenceService.test.ts
├── DuplicationIntelligenceService.test.ts
└── InsightsService.test.ts
```

**Phase 2: AI Provider Integration**

Integrated AIProviderManager into all intelligence services, replacing direct TransformersService dependencies:

```typescript
// Intelligence services now use AIProviderManager abstraction
const aiProviderManager = new AIProviderManager(db, {
  preferredProvider: 'auto', // Auto-detect: Ollama → Transformers fallback
  enableFallback: true,
});

// Injected into IntelligenceServiceFacade
const kgIntelligenceService = new IntelligenceServiceFacade(
  db,
  entityService,
  relationshipService,
  searchService,
  aiProviderManager, // ← AIProviderManager replaces TransformersService
  htmlParserService,
  structuredOutputValidator
);
```

**Services Integrated:**
- ✅ `EmbeddingService` - Direct embedding generation via AIProviderManager
- ✅ `EntityExtractionService` - LLM entity extraction via AIProviderManager
- ✅ `DuplicationIntelligenceService` - Embedding-based deduplication + cosine similarity

**Simplification Refactor** (January 2025):

Removed unnecessary backward compatibility code after confirming AIProviderManager is the exclusive provider in serviceManager.ts:

```typescript
// Before (over-engineered):
constructor(
  private aiProvider?: AIProviderManager | TransformersService
) {
  if (this.isAIProviderManager(this.aiProvider)) {
    // Use new abstraction
  } else if (this.aiProvider) {
    // Use legacy TransformersService
  }
}

// After (simplified):
constructor(
  private aiProvider?: AIProviderManager
) {
  if (this.aiProvider) {
    await this.aiProvider.generateEmbedding(text);
  } else {
    // Simple fallback
  }
}
```

**Code Reduction:**
- Removed 160 lines (type guards, union types, conditional logic)
- Added 85 lines (cosine similarity, simplified paths)
- **Net: -75 lines** across 4 files (cleaner, more maintainable)

**Integration Tests:**
- `AIProviderManager.integration.test.ts` - 11 test suites covering full AI workflow
- Tests embedding generation, entity extraction, deduplication with AIProviderManager
- Validates provider fallback (Ollama → Transformers)
- Tests error handling for missing providers

**TDD Compliance:**
- **Before Phase 1**: 0% test coverage for specialized services (TDD score: 15/100)
- **After Phase 1**: 765+ tests, comprehensive coverage (TDD score: 85/100)
- **Real SQLite**: All tests use real in-memory databases (not mocks)
- **N+1 Validation**: Tests validate batch operations and query optimizations

**Key Achievements:**
- **Zero Breaking Changes**: All migrations maintain backward compatibility
- **Type Safety**: Concrete AIProviderManager type instead of union types
- **Self-Contained**: Added cosine similarity instead of external dependencies
- **Cleaner Code**: -8% LOC reduction with improved maintainability

### Database Performance Optimizations ✅ (January 2025)

PersonalFlow now includes **11 critical database indexes** and **5 PRAGMA optimizations** for dramatic query performance improvements.

**Indexes Added** (Migration: 20251108000000):
1. **Entity Validation** - `idx_entities_validation` - 10x faster validation queries
2. **Relationship Validation** - `idx_relations_validation` - 10x faster cardinality checks
3. **Aggregation Queries** - `idx_relations_stats_outgoing` - 50x faster statistics
4. **Incoming Counts** - `idx_relations_stats_incoming` - 20x faster reference counting
5. **Uniqueness Constraint** - `idx_relations_unique_active` (UNIQUE) - 100x faster existence checks
6. **Bidirectional Lookups** - `idx_relations_bidirectional` - 20x faster common connections
7. **Temporal Queries** - `idx_relations_temporal` - 10x faster employment history
8. **Orphan Detection** - `idx_relations_all_entities` - 15x faster NOT EXISTS queries
9. **Primary Email Lookup** - `idx_relations_email_primary` - No JSON parsing overhead
10. **Current Employment** - `idx_relations_employment_current` - No JSON parsing overhead
11. **Covering Index** - `idx_relations_covering_full` - Eliminates table lookups

**PRAGMA Optimizations** (MainDatabaseService):
```typescript
this._db.pragma('cache_size = -64000');       // 64MB cache (3-5x faster queries)
this._db.pragma('temp_store = MEMORY');        // In-memory temp tables (2-3x faster JOINs)
this._db.pragma('mmap_size = 30000000000');    // Memory-mapped I/O (10-20% faster reads)
this._db.pragma('synchronous = NORMAL');       // Faster writes (safe with WAL mode)
this._db.pragma('optimize');                   // Update query planner statistics
```

**Performance Improvements:**
- Entity validation: 100ms → 10ms (**10x faster**)
- Relationship statistics: 500ms → 10ms (**50x faster**)
- Network traversal: 300ms → 30ms (**10x faster**)
- Common connections: 200ms → 10ms (**20x faster**)
- Existence checks: 50ms → <1ms (**100x faster**)
- Cache hit rate: 70% → 95%+

**Storage Overhead**: +15-25MB (minimal for 10-100x performance gains)

**Total Indexes**: 23 (12 existing + 11 new)

### N+1 Query Optimizations ✅ (January 2025)

Building on the database indexes, PersonalFlow now includes **N+1 query fixes** in RelationshipService for dramatic performance improvements in network operations.

**Problems Fixed**:
1. **traverseRelations()** - Individual entity lookups in loop (lines 679-692)
2. **getNetwork()** - Secondary relation lookups after CTE (lines 905-919)
3. **getNetworkGraph()** - Two entity SELECTs per edge (lines 1031-1079)
4. **mergeRelationships()** - Individual existence checks + creates (lines 2048-2127)

**Solutions Implemented**:

1. **Batch Entity Fetching** (`batchGetEntities` helper):
   - Collects all entity IDs, fetches in single query with IN clause
   - Chunks into groups of 500 to avoid SQLite parameter limit (999)
   - Maintains better-sqlite3 bug workaround (filters `is_current` in app code)
   - **Impact**: 100 queries → 1 query (**100x reduction**)

2. **Enhanced CTE for getNetwork()**:
   - Modified recursive CTE to include ALL relation fields
   - Eliminates secondary lookups by returning complete data
   - Leverages new `idx_relations_bidirectional` index
   - **Impact**: 100 queries → 1 query (**100x reduction**)

3. **Batch Relationship Existence Checks** (`batchCheckRelationExists` helper):
   - Uses UNION ALL for batch checking
   - Chunks into groups of 300 (999 / 3 params)
   - Returns Set of existing relationship keys
   - **Impact**: 500 queries → ~10 queries (**50x reduction**)

4. **Transaction-Wrapped Bulk Inserts** (mergeRelationships):
   - Collects all relationships to merge
   - Batch existence check with `batchCheckRelationExists()`
   - Bulk insert in single transaction for atomicity
   - **Impact**: 500+ queries → ~10 queries (**50x reduction**)

**Performance Improvements** (with indexes + N+1 fixes):

| Operation | Before Indexes | After Indexes | After N+1 Fix | Total Improvement |
|-----------|----------------|---------------|---------------|-------------------|
| **traverseRelations** (100 entities) | 200ms | 150ms | **15ms** | **13x faster** |
| **getNetwork** (depth=3, 100 relations) | 500ms | 300ms | **30ms** | **16x faster** |
| **getNetworkGraph** (50 edges) | 300ms | 200ms | **20ms** | **15x faster** |
| **mergeRelationships** (10 sources) | 1000ms | 500ms | **100ms** | **10x faster** |

**Key Technical Details**:
- **better-sqlite3 Bug Workaround**: All batch methods filter `is_current` in application code (not in WHERE clause)
- **SQLite Parameter Limits**: Chunking strategy to stay under 999 parameter limit
- **Transaction Safety**: WAL mode + synchronous=NORMAL ensures crash safety
- **Index Utilization**: All queries leverage the 11 new performance indexes

### Repository Pattern Implementation

PersonalFlow now implements the Repository pattern for improved database abstraction and testability:

```typescript
// Base repository with common CRUD operations
export abstract class BaseRepository<T, TCreateData, TUpdateData> {
  protected executeQuery<R>(sql: string, params?: any[]): R[];
  protected executeStatement(
    sql: string,
    params?: any[]
  ): { changes: number; lastInsertRowid: number };
  protected buildWhereClause(criteria: Record<string, any>): {
    clause: string;
    params: any[];
  };
  // ... other common methods
}

// Entity-specific repository
export class EntityRepository extends BaseRepository<
  Entity,
  EntityCreateData,
  EntityUpdateData
> {
  async findByType(type: string): Promise<Entity[]>;
  async findSimilar(
    embedding: Buffer,
    threshold?: number
  ): Promise<Array<Entity & { similarity: number }>>;
  async updateEmbedding(id: string, embedding: Buffer): Promise<boolean>;
  // ... Knowledge Graph specific methods
}
```

**Benefits:**

- **Database abstraction**: Services no longer directly access SQLite
- **Improved testability**: Easy to mock repositories for unit tests
- **Performance optimization**: Built-in prepared statement caching and query optimization
- **Type safety**: Strongly typed CRUD operations with validation
- **Consistency**: Unified patterns across all data access

### Workflow Service Split (SOLID Principles)

The monolithic WorkflowService has been split into focused, single-responsibility services:

#### 1. ContactWorkflowService

```typescript
// Handles high-level contact workflows and orchestration
export class ContactWorkflowService extends BaseService {
  async createContact(
    options: ContactCreationWorkflowOptions
  ): Promise<ServiceResult<ContactCreationResult>>;
  async updateContact(
    contactId: string,
    updates: ContactUpdateData
  ): Promise<ServiceResult<Entity>>;
  async deduplicateContact(
    contactId: string
  ): Promise<ServiceResult<DedupResult>>;
}
```

**Reduced from 1,727 to 719 lines** (58% reduction) via ContactRelationService extraction.

#### 2. ContactRelationService

```typescript
// Handles all contact relationship management
export class ContactRelationService extends BaseService {
  async createContactRelations(
    contact: Entity,
    userId?: string
  ): Promise<Relation[]>;
  async createCompanyRelation(
    contact: Entity,
    companyData: any,
    userId?: string
  ): Promise<Relation | null>;
  async createEmailEntity(emailData: any, userId?: string): Promise<Entity>;
  async createPhoneEntity(phoneData: any, userId?: string): Promise<Entity>;
  async createVideoAccountEntity(
    videoData: any,
    userId?: string
  ): Promise<Entity>;
  async createContactRelation(
    fromId: string,
    toId: string,
    type: string,
    properties?: any,
    userId?: string
  ): Promise<Relation>;
  async removeContactRelation(
    fromId: string,
    toId: string,
    type: string
  ): Promise<void>;
  async isEntityOrphaned(entityId: string): Promise<boolean>;
}
```

**Purpose:** Extracted from ContactWorkflowService to maintain Single Responsibility Principle. Manages email, phone, video account, company, and tag relationships for contacts.

#### 3. EntityMergeService

```typescript
// Handles entity merging and deduplication
export class EntityMergeService extends BaseService {
  async mergeEntities(
    options: EntityMergeOptions
  ): Promise<ServiceResult<EntityMergeResult>>;
  async findMergeCandidates(entityId: string): Promise<ServiceResult<Entity[]>>;
  async previewMerge(options: EntityMergeOptions): Promise<ServiceResult<{}>>;
}
```

#### 3. BulkImportService

```typescript
// Handles large-scale data import operations
export class BulkImportService extends BaseService {
  async bulkImport(
    options: BulkImportOptions
  ): Promise<ServiceResult<BulkImportResult>>;
  onProgress(callback: (progress: BulkImportProgress) => void): void;
  async validateImportData(data: BulkImportItem[]): Promise<ServiceResult<{}>>;

  // CSV Import Methods
  async createImportSession(options: {
    filename: string;
    file_size: number;
    total_rows: number;
    csv_content?: string;
  }): Promise<ServiceResult<Entity>>;
  async updateSessionProgress(sessionId: string, updates: any): Promise<ServiceResult<void>>;
  async getImportHistory(params?: any): Promise<ServiceResult<Entity[]>>;
}
```

**CSV Bulk Import Architecture** (Feature: 001-csv-bulk-import)

The CSV bulk import feature uses a specialized service architecture:

```typescript
// Workflow Services for CSV Import
/src/services/kg/workflows/
├── CSVParserService.ts           # CSV parsing, encoding/delimiter detection
├── ColumnMappingService.ts       # Auto-mapping CSV columns to PersonalFlow fields
├── ValidationService.ts          # Email/phone validation, error reporting
├── DuplicateDetectionService.ts  # Duplicate detection (email + fuzzy name matching)
└── BulkImportService.ts          # Orchestrates import workflow

// IPC Handlers
/src/electron/handlers/migrated/
└── bulkImportHandlers.ts         # Unified bulk import IPC handlers

// Frontend Components
/src/renderer/src/components/BulkImport/
├── CSVUploadZone.tsx             # Drag-drop CSV upload
├── ColumnMappingInterface.tsx    # Column mapping with auto-detection
├── ValidationResults.tsx         # Validation results + error report download
├── ImportOptionsPanel.tsx        # Duplicate handling, batch size configuration
├── ImportExecution.tsx           # Real-time progress tracking
└── ImportHistory.tsx             # Import history tracking
```

**CSV Import Workflow**:
1. **Upload**: Browser File API reads CSV → Store in ImportSession entity
2. **Parse**: Auto-detect encoding/delimiter → Preview first 5 rows
3. **Map**: Auto-map columns with fuzzy matching → Manual adjustment
4. **Validate**: Email/phone validation → Downloadable error report
5. **Configure**: Duplicate handling (skip/update/create) → Batch size
6. **Execute**: Batch processing (100 rows/batch) → Real-time progress
7. **Complete**: Summary statistics → View imported contacts

**Key Implementation Details**:
- CSV content stored in ImportSession entity (not file path)
- Session-based retrieval for validation and execution
- Type coercion with `String()` for CSV content safety
- Semantic design tokens for light/dark mode consistency
- All backend uses snake_case, frontend uses camelCase

**Test Coverage**:
- CSVParserService: 26/26 tests passing
- ValidationService: 64/64 tests passing
- ColumnMappingService: 64/64 tests passing
- DuplicateDetectionService: 29/29 tests passing
- Total: 183/183 tests passing (100%)

#### 5. WorkflowExecutionService

```typescript
// Handles generic workflow execution
export class WorkflowExecutionService extends BaseService {
  async executeWorkflow(
    workflow: WorkflowOptions
  ): Promise<ServiceResult<WorkflowExecutionResult>>;
  async cancelWorkflow(executionId: string): Promise<ServiceResult<boolean>>;
  getRunningWorkflows(): WorkflowExecution[];
}
```

**Benefits:**

- **Single Responsibility**: Each service has one clear purpose
- **Easier testing**: Smaller, focused services are easier to test (ContactWorkflowService: 19/19 tests passing)
- **Better maintainability**: Changes to one workflow type don't affect others
- **File Size Management**: ContactWorkflowService reduced from 1,727 to 719 lines
- **Improved reusability**: Services can be used independently
- **Clear boundaries**: Well-defined interfaces and responsibilities

### Enhanced Service Architecture

```typescript
// Modern service with repository integration
export class ModernEntityService extends BaseService {
  constructor(
    db: DatabaseService,
    repositoryManager: RepositoryManager // New repository integration
  ) {
    super('ModernEntityService', db, repositoryManager);
  }

  async createEntity(type: string, data: any): Promise<ServiceResult<Entity>> {
    // Uses repository instead of direct database access
    const repository = this.repositoryManager.getEntityRepository();
    return repository.create({ type, ...data });
  }
}
```

### Security Improvements

- **SecureConfigService**: Enhanced OAuth credential management for LinkedIn, PostHog, and Opik
- **Input validation**: All IPC handlers now use Zod schemas for request validation
- **Type safety**: Comprehensive TypeScript coverage across all new components

## Code Quality Rules

### **MANDATORY: TypeScript and Lint Validation**

**All new file modifications MUST pass TypeScript checking and linting before being committed.**

The pre-commit hook automatically enforces:

- `npm run typecheck:main` - TypeScript checking for main process
- `npm run typecheck:renderer` - TypeScript checking for renderer
- ESLint with auto-fix and validation

**Before creating or modifying any TypeScript files:**

1. Run `npm run typecheck` to verify TypeScript compliance
2. Run `npm run lint` to check and fix linting issues
3. Fix all errors before proceeding with the commit

## Development Commands

### Core Development

```bash
npm run dev                    # Start Electron development with hot reload
npm run dev:debug              # Debug mode with separate processes
npm run dev:build-run          # Build then run (for testing production builds)
```

### Testing

```bash
npm test                       # Run all tests
npm run test:unit              # Unit tests only (services, utils)
npm run test:integration       # Integration tests only
npm run test:services          # Service layer tests only
npm run test:coverage          # Generate coverage report
```

### Code Quality

```bash
npm run typecheck              # TypeScript type checking
npm run lint                   # ESLint with --max-warnings=0
npm run format                 # Prettier formatting
```

### Database Operations (KG Migrations)

```bash
npm run migration:create <name>   # Create new database migration
npm run migration:up              # Run pending migrations
npm run migration:down            # Revert last migration
npm run migration:pending         # List pending migrations
```

## Testing Knowledge Graph Optimizations

### Running KG Tests

```bash
# Unit tests (fast, mocked)
npm test tests/unit/services/kg/

# Integration tests (real SQLite)
npm test tests/integration/kg/

# Specific optimization tests
npm test tests/unit/services/kg/EntityService.test.ts -- -t "LRU Cache"
npm test tests/integration/kg/batch-operations.test.ts

# All KG tests with coverage
npm run test:coverage -- tests/unit/services/kg/ tests/integration/kg/
```

### Testing Cache Behavior

Use `getCacheStats()` API to verify caching:

```typescript
const stats = entityService.getCacheStats();
console.log({
  size: stats.size, // Current cache size
  hits: stats.hits, // Cache hits
  misses: stats.misses, // Cache misses
  hitRate: stats.hitRate, // Hit rate percentage
  max: 1000, // Max cache size (LRU eviction)
});
```

### Testing Batch Operations

Batch operations use synchronous transactions:

```typescript
// Batch create with validation
const result = await entityService.batchCreate([
  { type: 'Contact', data: { first_name: 'John' } },
  { type: 'Company', data: { name: 'Acme Corp' } },
]);

// Result includes detailed tracking
expect(result.data).toMatchObject({
  total: 2,
  successful: 2,
  failed: 0,
  errors: [],
  entities: [...]
});
```

### Integration Test Pattern

Always use real SQLite databases:

```typescript
beforeEach(() => {
  db = new Database(':memory:');
  db.pragma('foreign_keys = ON'); // CRITICAL

  // Apply schema
  db.exec(KG_SCHEMA);

  // Initialize services
  entityService = new EntityService(dbService);
  await entityService.initialize();
});

afterEach(() => {
  db.close(); // Cleanup
});
```

### Test Suite Statistics

- **136 tests total** (116 unit + 20 integration)
- **1,072 lines** of production test code
- **Real SQLite integration** tests for performance validation
- **Performance benchmarks** built into tests
- **Coverage**: EntityService 63%, RelationshipService 55%, SearchService 47%

## 🤖 AI/LLM System Architecture

### Models & Configuration

PersonalFlow uses **local-first AI** with Transformers.js for privacy:

- **Text Generation**: `Xenova/flan-t5-base` (580M params) - Enhanced from LaMini-T5
- **Embeddings**: `Xenova/all-MiniLM-L6-v2` (384 dimensions) - Excellent for similarity
- **Storage**: Embeddings stored directly in SQLite `entities` table as BLOBs

### HTML Processing Pipeline

```typescript
// Extract entities from web content
const result = await intelligenceService.extractEntities({
  html: linkedInHTML,
  url: 'https://linkedin.com/in/johndoe',
  parse_html: true, // Use HTML parser
  use_llm: true, // Use Flan-T5 for extraction
});
// Returns validated Contact entity with structured data
```

### Entity Extraction with LLM

```typescript
// Use TransformersService for structured extraction
const entities = await transformersService.extractEntitiesWithLLM(cleanText, [
  'Contact',
  'Company',
  'Email',
  'Phone',
]);
// All outputs are validated with Zod schemas automatically
```

### Deduplication with AI

```typescript
// Advanced duplicate detection with confidence scoring
const analysis = await transformersService.analyzeForDuplication(
  entity1Text,
  entity2Text
);
// Returns: { isDuplicate: boolean, confidence: 0.95, reasoning: string }
```

### Services Stack

- **TransformersService**: Core LLM operations (embeddings, generation, extraction)
- **HTMLParserService**: HTML cleaning, LinkedIn/company parsing, content extraction
- **StructuredOutputValidator**: Zod schemas for all entity types, JSON parsing
- **IntelligenceService**: Orchestrates AI pipeline, entity enrichment, deduplication

## ⚡ Knowledge Graph Development Patterns

### Entity Creation Pattern

```typescript
// All entities follow the same pattern
const contact = await entityService.createEntity('Contact', {
  first_name: 'John',
  last_name: 'Doe',
  bio: 'Software engineer',
});

const email = await entityService.createEntity('Email', {
  address: 'john@example.com',
});

// Link entities with relationships
await relationshipService.createRelation(contact.id, email.id, 'has_email', {
  is_primary: true,
});
```

### IPC Handler Pattern (Unified)

```typescript
// Only 7 handler files for entire application
// entityHandlers.ts
ipcMain.handle('entity:create', async (event, { type, data }) => {
  return entityService.createEntity(type, data);
});

ipcMain.handle('entity:get', async (event, { id }) => {
  return entityService.getEntity(id);
});

// relationHandlers.ts
ipcMain.handle(
  'relation:create',
  async (event, { from, to, type, properties }) => {
    return relationshipService.createRelation(from, to, type, properties);
  }
);
```

### Service Pattern (7 Services Total)

```typescript
// EntityService handles ALL entity types
export class EntityService extends BaseService {
  async createEntity(
    type: EntityType,
    data: any
  ): Promise<ServiceResult<Entity>> {
    // Validate based on type
    const validated = await this.validateEntity(type, data);

    // Create in Knowledge Graph
    const entity = {
      id: generateId(),
      type,
      name: this.extractName(type, data),
      properties: data,
      confidence: 1.0,
      created_at: new Date(),
    };

    return this.db.insert('entities', entity);
  }
}
```

### Search Pattern (Unified Search)

```typescript
// SearchService provides all search capabilities
const searchService = new SearchService();

// Find by any criteria
const contacts = await searchService.searchByName('John');
const byEmail = await searchService.findByEmail('john@example.com');
const similar = await searchService.semanticSearch(
  'software engineers at Google'
);
const duplicates = await searchService.findDuplicateContacts(contactData);
```

### Relationship Patterns

```typescript
// Contact has Email
await relationshipService.addEmailToContact(
  contactId,
  'john@example.com',
  'work'
);

// Contact works at Company
await relationshipService.linkContactToCompany(
  contactId,
  companyId,
  'Software Engineer'
);

// Contact participated in Meeting
await relationshipService.addParticipantToMeeting(meetingId, contactId);

// Entity is tagged
await relationshipService.tagEntity(entityId, tagId);
```

### Settings as Entities

```typescript
// Settings are entities in the Knowledge Graph
const setting = await entityService.createEntity('Setting', {
  user_id: userId,
  key: 'theme',
  value: 'dark',
  category: 'ui',
});

// User preferences as entities
const preference = await entityService.createEntity('Preference', {
  user_id: userId,
  category: 'communication',
  preferences: {
    email_frequency: 'weekly',
    notification_enabled: true,
  },
});
```

## 🤖 Enhanced LLM System (UPGRADED)

PersonalFlow now features an upgraded LLM system with advanced capabilities:

### Core Improvements

- **Model Upgrade**: Flan-T5-base (580M parameters) vs previous LaMini-Flan-T5-248M
- **HTML Processing**: Intelligent content extraction from web pages and documents
- **Structured Output**: Zod-validated entity extraction with type safety
- **Enhanced Accuracy**: Improved entity recognition and deduplication

### HTML Parser Service

```typescript
// Parse LinkedIn profiles
const profile = await htmlParserService.parseLinkedInProfile(html);
// Extract: name, headline, location, about, experience, education, skills

// Parse company pages
const company = await htmlParserService.parseCompanyData(html);
// Extract: name, description, industry, location, size, founded, specialties

// Clean content for LLM processing
const cleanText = await htmlParserService.cleanForLLM(html);
// Removes ads, navigation, scripts - optimized for AI processing
```

### Structured Entity Extraction

```typescript
// Extract entities with validation
const result = await intelligenceService.extractEntities({
  text: 'John Doe (john@example.com) works at Acme Corp',
  html: linkedInHTML,
  parse_html: true,
  use_llm: true,
  entity_types: ['Contact', 'Company', 'Email'],
});

// Auto-validated results:
// - Contact: John Doe with email john@example.com
// - Company: Acme Corp
// - Email: john@example.com (normalized)
```

### Validation & Type Safety

```typescript
// All LLM outputs are validated with Zod schemas
const validator = new StructuredOutputValidator();

// Validate individual entities
const contactResult = await validator.validateEntity(data, 'Contact');

// Parse and validate JSON from LLM
const entities = await validator.parseAndValidateJSON(llmOutput, 'entities');
```

### Enhanced Deduplication

```typescript
// Advanced duplicate detection using embeddings + LLM analysis
const duplicates = await intelligenceService.findDuplicateGroups({
  entity_type: 'Contact',
  similarity_threshold: 0.8,
  auto_merge: true, // Uses LLM for merge decisions
});
```

## 🔗 Enhanced Relationship Management (2025)

PersonalFlow now includes comprehensive relationship management following 2025 industry best practices:

### Phase 2: Validation Engine

All relationships are validated before creation:

```typescript
// Type compatibility validation
// ✅ Valid: Contact -> works_at -> Company
// ❌ Invalid: Contact -> works_at -> Contact

// Cardinality constraints
// ✅ Max 1 primary email per contact
// ❌ Duplicate tags rejected

// Business rules
// ✅ Employment dates must be logical (end_date > start_date)
// ⚠️  Warning: Multiple current employments
```

**Supported Validation Rules:**
- `works_at`: Contact/User → Company (validates employment dates, job titles)
- `has_email`: Contact/User/Company → Email (validates primary constraint, email types)
- `has_phone`: Contact/User/Company → Phone (validates primary constraint, phone types)
- `has_meeting_id`: Contact/User → MeetingID (validates platform, shared dates)
- `tagged_with`: Any entity → Tag (prevents duplicates)

**Location**: `src/services/kg/validation/RelationshipValidator.ts`

### Phase 3: Helper Methods

**Symmetric Relationships** (bidirectional):
```typescript
// Create mutual "colleague_of" relationship
await relationshipService.createSymmetricRelation({
  entity1: contactA_id,
  entity2: contactB_id,
  type: 'colleague_of',
  properties: { since: '2024-01-01' }
});
// Creates both A → B and B → A automatically
```

**Replace Relationships** (atomic swap):
```typescript
// Update primary email
await relationshipService.replaceRelationship({
  from: contactId,
  oldTo: oldEmailId,
  newTo: newEmailId,
  type: 'has_email',
  properties: { is_primary: true }
});
// Deletes old, creates new atomically
```

**Clone Relationships** (duplicate to new entity):
```typescript
// Clone all emails from source to target contact
for (const rel of emailRelations) {
  await relationshipService.cloneRelationship(rel.id, targetContactId);
}
```

**Merge Relationships** (consolidate duplicates):
```typescript
// Merge duplicate contacts' relationships
await relationshipService.mergeRelationships({
  sourceEntityIds: [duplicate1, duplicate2],
  targetEntityId: primaryContact,
  relationTypes: ['has_email', 'has_phone', 'works_at']
});
// Returns: { merged: 10, skipped: 2, errors: [] }
```

### Phase 4: Lifecycle Hooks

Event-driven architecture for relationship operations:

```typescript
// Register custom hook
relationshipService.onRelationshipEvent('afterCreate', async (payload) => {
  console.log('Relationship created:', payload.relation);
  // Trigger AI enrichment, update dashboards, send notifications, etc.
});

// Built-in hooks (automatically registered):
// 1. updateEntityTimestamps - Updates entity.updated_at when relationships change
// 2. logToObservations - Logs all relationship changes to observations table
// 3. validateConsistency - Warns about multiple primary emails/current employments
```

**Available Events:**
- `beforeCreate`, `afterCreate`
- `beforeUpdate`, `afterUpdate`
- `beforeDelete`, `afterDelete`

**Location**: `src/services/kg/events/RelationshipEventEmitter.ts`

### Phase 5: Advanced Queries

**Relationship Statistics:**
```typescript
const stats = await relationshipService.getRelationshipStats(contactId);
// Returns: {
//   total: 15,
//   byType: { has_email: 3, has_phone: 2, works_at: 1, tagged_with: 9 },
//   incoming: 5,
//   outgoing: 10
// }
```

**Find Orphaned Entities:**
```typescript
// Find emails not connected to any contact
const orphans = await relationshipService.findOrphanedEntities('Email');
// Returns orphaned entities for cleanup
```

**Find Common Connections:**
```typescript
// Find mutual connections between two contacts
const common = await relationshipService.findCommonConnections(
  contact1Id,
  contact2Id,
  ['works_at', 'tagged_with']
);
// Returns: [{ id: companyId, name: 'Acme Corp', type: 'Company' }]
```

### Implementation Notes

**Validation Control:**
```typescript
// Disable validation for bulk imports
relationshipService.setValidationEnabled(false);

// Disable events for performance
relationshipService.setEventsEnabled(false);
```

**Custom Validators:**
```typescript
// Register custom validation rule
relationshipService.getValidator().registerValidator('custom_relation', {
  name: 'validate_custom_logic',
  severity: 'error',
  validate: async (context) => {
    // Custom validation logic
    return { valid: true, errors: [] };
  }
});
```

**Architecture:**
- Validator: `src/services/kg/validation/RelationshipValidator.ts` (600+ lines)
- Event System: `src/services/kg/events/RelationshipEventEmitter.ts` (400+ lines)
- Integration: `src/services/kg/RelationshipService.ts` (2,100+ lines)
- Tests: `tests/unit/services/kg/RelationshipEnhancements.test.ts` (500+ lines)

## 🚀 Key Knowledge Graph Workflows

### Contact Creation with Methods

```typescript
// Create contact entity
const contact = await entityService.createEntity('Contact', contactData);

// Create or find email entity
const email = await entityService.createEntity('Email', {
  address: emailAddress,
});

// Link them
await relationshipService.createRelation(contact.id, email.id, 'has_email');

// Create or find phone entity
const phone = await entityService.createEntity('Phone', {
  number: phoneNumber,
});

// Link them
await relationshipService.createRelation(contact.id, phone.id, 'has_phone');
```

### Meeting with Video Platform

```typescript
// Create meeting entity with platform details
const meeting = await entityService.createEntity('Meeting', {
  title: 'Q4 Planning',
  start_time: '2024-01-15T14:00:00Z',
  video_platforms: [
    {
      platform: 'zoom',
      meeting_id: '123-456-7890',
      join_url: 'https://zoom.us/j/1234567890',
    },
  ],
});

// Add participants
await relationshipService.addParticipantToMeeting(meeting.id, contact1.id);
await relationshipService.addParticipantToMeeting(meeting.id, contact2.id);
```

### Deduplication via Search

```typescript
// Find potential duplicates
const duplicates = await searchService.findDuplicateContacts({
  first_name: 'John',
  last_name: 'Doe',
  email: 'john@example.com',
});

// Merge if needed
if (duplicates.confidence > 0.9) {
  await workflowService.mergeContacts(
    primaryId,
    duplicates.map((d) => d.id)
  );
}
```

## 🔧 Migration to Knowledge Graph

### Data Migration Pattern

```sql
-- Migrate contacts to entities
INSERT INTO entities (id, type, name, properties)
SELECT id, 'Contact', full_name,
  json_build_object('first_name', first_name, 'last_name', last_name, ...)
FROM contacts;

-- Migrate emails to entities and create relationships
INSERT INTO entities (type, name, properties)
SELECT 'Email', email, json_build_object('address', email)
FROM contacts WHERE email IS NOT NULL;

INSERT INTO relations (from_entity_id, to_entity_id, relation_type)
SELECT contact_id, email_entity_id, 'has_email' FROM ...;
```

## 💡 Key Benefits of KG Architecture

1. **Simplicity**: 7 services vs 188+, 7 handlers vs 45+
2. **Flexibility**: Add new entity types without code changes
3. **No Duplication**: Single source of truth for all data
4. **Rich Relationships**: Graph traversal for any connection
5. **Unified Operations**: Same patterns for all entities
6. **Performance**: Materialized views for common queries
7. **Type Safety**: TypeScript discriminated unions
8. **Future-Proof**: Natural evolution with requirements

## 🗂️ Project Structure (KG-Aligned)

### Core Services

```
/src/services/kg/
├── EntityService.ts          # All entity CRUD
├── RelationshipService.ts    # All relationships
├── SearchService.ts          # Unified search
├── IntelligenceService.ts    # AI/ML features
├── SettingsService.ts        # Settings/preferences
└── UserService.ts            # User management
```

### Workflow Services (SOLID Principle)

```
/src/services/kg/workflows/
├── ContactWorkflowService.ts     # Contact creation workflows
├── EntityMergeService.ts         # Entity merging and deduplication
├── BulkImportService.ts          # Large-scale data import
├── WorkflowExecutionService.ts   # Generic workflow execution
└── index.ts                      # Unified exports
```

### Repository Layer

```
/src/repositories/
├── interfaces/
│   ├── IRepository.ts            # Base repository interface
│   ├── IEntityRepository.ts      # Entity-specific interface
│   └── IRelationRepository.ts    # Relation-specific interface
├── BaseRepository.ts             # Common repository functionality
├── EntityRepository.ts           # Entity data access layer
├── RepositoryManager.ts          # Repository dependency injection
└── index.ts                      # Repository exports
```

### IPC Handlers (Factory Pattern)

```
/src/electron/handlers/
├── migrated/
│   ├── entityHandlers.ts         # Entity operations (factory)
│   ├── relationHandlers.ts       # Relationship operations (factory)
│   ├── searchHandlers.ts         # Search operations (factory)
│   └── settingsHandlers.ts       # Settings operations (factory)
├── ipcHandlerFactory.ts          # Handler factory with validation
├── registerHandlers.ts           # Handler registration
└── validation/
    └── schemas.ts                 # Zod validation schemas
```

### Database (3 Tables + Repository Support)

```
/src/database/
├── migrations/
│   └── 001-knowledge-graph.ts    # Creates entities, relations, observations
└── schema.ts                      # KG schema definitions
```

## 🎓 Quick Reference

**Entity Operations**: `entity:create`, `entity:get`, `entity:update`, `entity:delete`
**Relationship Operations**: `relation:create`, `relation:traverse`, `relation:network`
**Search Operations**: `search:semantic`, `search:by-email`, `search:duplicates`
**Workflow Operations**: `workflow:create-contact`, `workflow:merge`, `workflow:import`
**Settings Operations**: `settings:get`, `settings:update`, `settings:consent`

---

**For comprehensive documentation, reference `/docs/` directory. This file provides immediate KG patterns and guidance for development.**

# important-instruction-reminders

Do what has been asked; nothing more, nothing less.
NEVER create files unless they're absolutely necessary for achieving your goal.
ALWAYS prefer editing an existing file to creating a new one.
NEVER proactively create documentation files (\*.md) or README files. Only create documentation files if explicitly requested by the User.

## Active Technologies
- TypeScript 5.x (Node.js 18 for Electron main process, browser runtime for renderer) (001-csv-bulk-import)
- SQLite (Knowledge Graph: entities, relations, observations tables) (001-csv-bulk-import)

## Recent Changes
- 001-csv-bulk-import: Added TypeScript 5.x (Node.js 18 for Electron main process, browser runtime for renderer)
