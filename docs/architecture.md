# PersonalFLOW -- Architecture Documentation

**Version**: 1.0
**Last Updated**: January 2025
**Status**: Active

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [System Layers](#2-system-layers)
3. [Knowledge Graph Schema](#3-knowledge-graph-schema)
4. [Service Architecture](#4-service-architecture)
5. [IPC Communication](#5-ipc-communication)
6. [AI/ML System](#6-aiml-system)
7. [Security Architecture](#7-security-architecture)
8. [Performance Optimizations](#8-performance-optimizations)
9. [Data Flow Diagrams](#9-data-flow-diagrams)
10. [Initialization System](#10-initialization-system)
11. [Cross-Cutting Concerns](#11-cross-cutting-concerns)

---

## 1. Architecture Overview

PersonalFLOW is a **privacy-focused desktop application** built on a **Knowledge Graph-first architecture**. All data -- contacts, companies, emails, phone numbers, meeting IDs, notes, tags, and settings -- is stored as entities and relationships in a graph structure backed by SQLite.

### Architectural Pattern

PersonalFLOW follows a **Knowledge Graph-first monolith desktop application** pattern. The application is a single Electron process pair (main + renderer) with a strict layered architecture. There is no remote server; all computation and storage happen locally on the user's machine.

```
+---------------------------------------------------------------------+
|  Renderer Process (React)                                           |
|  361 TSX components | 80+ hooks | Zustand stores | Tailwind + Radix |
+-------------------------------+-------------------------------------+
                                |
                    window.kg.invoke(channel, args)
                                |
+-------------------------------v-------------------------------------+
|  Preload (contextBridge)                                            |
|  Channel whitelist | Type-safe API wrappers | Event listeners       |
+-------------------------------+-------------------------------------+
                                |
                          ipcMain.handle
                                |
+-------------------------------v-------------------------------------+
|  IPC Handler Layer                                                  |
|  IPCHandlerFactory | 150+ channels | Zod validation | Rate limiting |
+-------------------------------+-------------------------------------+
                                |
+-------------------------------v-------------------------------------+
|  Service Layer                                                      |
|  7 facade services --> 20+ specialized services                     |
+-------------------------------+-------------------------------------+
                                |
+-------------------------------v-------------------------------------+
|  Repository Layer                                                   |
|  BaseRepository | EntityRepository | RelationRepository             |
+-------------------------------+-------------------------------------+
                                |
+-------------------------------v-------------------------------------+
|  Database Layer (SQLite)                                            |
|  3 core tables | 17 migrations | 20+ indexes | WAL mode            |
+---------------------------------------------------------------------+
```

### Design Principles

1. **Everything is an Entity** -- All data types (Contact, Company, Email, Phone, Note, Tag, MeetingID, Setting, User) are rows in a single `entities` table with type-specific JSON properties.
2. **Graph-Native Relationships** -- All connections between entities are first-class records in the `relations` table, enabling graph traversal, path finding, and network analysis.
3. **Privacy-First** -- All data is stored locally in an encrypted SQLite database. No data leaves the device without explicit user consent.
4. **Facade Pattern for Services** -- Monolithic services were decomposed into 20+ specialized services behind backward-compatible facades.
5. **Repository Pattern for Data Access** -- All database access goes through repositories with prepared statement caching, performance monitoring, and SQL injection prevention.
6. **Strict Naming Convention Separation** -- Backend/database uses `snake_case`; frontend uses `camelCase`; a transformer layer converts between the two.

---

## 2. System Layers

### 2.1 React Frontend (Renderer Process)

The renderer process is a React single-page application running inside Electron's Chromium-based BrowserWindow.

**Technology Stack**:
- React with TypeScript
- React Router v7 (hash-based routing for Electron compatibility)
- Tailwind CSS v4 for utility-first styling
- Radix UI primitives with shadcn/ui component library
- Zustand for state management (UIStore, ContactFormStore)
- 361 TSX components organized across 40+ directories
- 80+ custom hooks for data fetching, form management, and UI behavior

**Communication with Main Process**:
All IPC calls go through `window.kg.invoke(channel, args)`, which is exposed by the preload script. The renderer process has no direct access to Node.js APIs, the filesystem, or the database.

```typescript
// Renderer-side IPC call (example)
const result = await window.kg.invoke('contact:create', {
  firstName: 'John',
  lastName: 'Doe',
  email: 'john@example.com',
});
```

### 2.2 Electron Preload (Bridge Layer)

The preload script (`preload.ts`) runs in a privileged context and uses Electron's `contextBridge` to expose a safe, limited API to the renderer process.

**Responsibilities**:
- Exposes `window.kg` namespace via `contextBridge.exposeInMainWorld`
- Maintains a channel whitelist -- only approved channels can be invoked
- Provides type-safe API wrappers for all Knowledge Graph operations
- Manages event listener registration with proper cleanup to prevent memory leaks

**Security Boundaries**:
- `contextIsolation: true` -- preload runs in its own JavaScript context
- `sandbox: true` -- renderer process is sandboxed
- `nodeIntegration: false` -- renderer cannot access Node.js APIs
- Only whitelisted IPC channels are available to the renderer

### 2.3 IPC Handler Layer (Main Process)

The IPC handler layer receives validated messages from the preload bridge and dispatches them to the appropriate service methods.

**IPCHandlerFactory** is the central registration point for all IPC handlers. It provides:

- **Factory pattern** for consistent handler registration
- **Zod schema validation** on every incoming request
- **Rate limiting** per channel and per client (configurable per handler)
- **Request context tracking** with `requestId` and `correlationId` for distributed tracing
- **Audit logging** for sensitive operations
- **Error handling** with sanitized error messages in production
- **Metrics tracking** for monitoring IPC performance

There are **150+ IPC channels** registered across 28 handler modules, organized into groups:

| Handler Group | Module Count | Description |
|---|---|---|
| Core KG | 7 | Entity, Relation, Search, Settings, Contact Workflow, Merge Workflow, Import Workflow |
| Intelligence | 2 | Intelligence, Contact Intelligence |
| User | 1 | User management and sessions |
| Integrations | 5 | Gmail, LinkedIn, Mac Contacts, Analytics, Connectors |
| Feature-Specific | 7 | Company, Duplicate, Merge, Bulk Import, Contact Detail, Contact Tags, Contact Notes |
| System | 4 | System, Update, AI, Metrics |
| Specialized | 2 | Merge Field Selection, Bulk Import (direct registration) |

### 2.4 Service Layer

The service layer contains all business logic, organized as **7 facade services** that delegate to **20+ specialized services**:

| Facade Service | Lines | Specialized Services | Purpose |
|---|---|---|---|
| EntityServiceFacade | 303 | 6 | Entity CRUD, batch, query, cache, contact list, validation |
| RelationshipServiceFacade | 362 | 4 | Relation CRUD, helpers, network traversal, queries |
| SearchServiceFacade | 318 | 5 | Full-text, semantic, duplicate, network, entity search |
| IntelligenceServiceFacade | 269 | 5 | Embeddings, extraction, inference, dedup, insights |
| SettingsService | -- | -- | User/global settings, preferences, consent, feature flags |
| UserService | -- | -- | User management, authentication, sessions |
| WorkflowService | -- | -- | Contact creation, merge, import/export orchestration |

Each facade maintains the original service API while delegating internally:

```typescript
// EntityServiceFacade delegates to specialized services
export class EntityServiceFacade extends BaseService {
  constructor(
    db: DatabaseService,
    private entityCRUD: EntityCRUDService,
    private entityBatch: EntityBatchService,
    private entityQuery: EntityQueryBuilder,
    private entityCache: EntityCacheService,
    private contactList: ContactListService,
    private entityValidation: EntityValidationService
  ) { ... }

  async createEntity(type, data) {
    return this.entityCRUD.create(type, data);
  }

  async queryEntities(filters, options) {
    return this.entityQuery.buildEntityQuery(filters, options);
  }
}
```

### 2.5 Repository Layer

The repository layer abstracts all database access behind a consistent interface.

**BaseRepository** provides:
- Prepared statement caching via LRU cache (100 slots, 30-minute TTL per repository)
- Performance monitoring on every query
- SQL injection prevention through `SecurityValidator` on column names, table names, and sort directions
- Query builders for WHERE, ORDER BY, and LIMIT/OFFSET clauses
- Synchronous transaction support (required by better-sqlite3)
- Batch transaction support for bulk operations

**Concrete Repositories**:

| Repository | Table | Capabilities |
|---|---|---|
| EntityRepository | entities | CRUD, search, similarity, soft deletes, embedding updates |
| RelationRepository | relations | CRUD, graph traversal with recursive CTEs, batch operations |
| AppleSyncStateRepository | apple_sync_state | Apple Contacts sync state tracking |
| ContactSnapshotRepository | contact_snapshots | Point-in-time contact snapshots |
| DuplicateGroupRepository | duplicate_groups | Duplicate detection group management |
| MergeHistoryRepository | merge_history | Entity merge audit trail |
| SqliteVecRepository | (vector ops) | Vector similarity search |

**RepositoryManager** provides centralized dependency injection:

```typescript
const repoManager = new RepositoryManager(db);
await repoManager.initialize();

const entityRepo = repoManager.getEntityRepository();
const relationRepo = repoManager.getRelationRepository();
const vectorRepo = repoManager.getVectorRepository(); // null if unavailable
```

### 2.6 Database Layer (SQLite)

The database is a single SQLite file stored locally on the user's machine, managed by `MainDatabaseService` (better-sqlite3).

**Configuration**:
- WAL (Write-Ahead Logging) mode for concurrent read/write
- Foreign keys enabled with CASCADE deletes
- 17 migrations managed by Umzug
- 20+ performance indexes (partial indexes, covering indexes, JSON extraction indexes)
- PRAGMA optimizations for cache, temp storage, and memory-mapped I/O
- Encryption support for sensitive properties

---

## 3. Knowledge Graph Schema

PersonalFLOW's entire data model is built on **3 core tables**:

```
entities          All data objects (contacts, companies, emails, etc.)
    |
    +-- relations     All connections between entities
    |
    +-- observations  Temporal tracking and metadata about entities
```

### 3.1 Entities Table

```sql
CREATE TABLE entities (
  id                   TEXT PRIMARY KEY,           -- UUID
  type                 TEXT NOT NULL,              -- Contact|Company|Email|Phone|Note|Tag|MeetingID|Setting|User
  name                 TEXT,                       -- Display name / identifier
  properties           JSON,                       -- Type-specific data (flexible schema)
  embedding            BLOB,                       -- 384-dim vector for semantic search
  confidence           REAL DEFAULT 1.0,           -- Data quality score (0.0-1.0)
  source               TEXT,                       -- manual|apple|gmail|linkedin
  is_current           INTEGER DEFAULT 1,          -- Current version flag (soft versioning)
  valid_from           DATETIME,                   -- Temporal: version start
  valid_to             DATETIME,                   -- Temporal: version end
  created_at           DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at           DATETIME DEFAULT CURRENT_TIMESTAMP,
  deleted_at           DATETIME,                   -- Soft delete timestamp
  created_by           TEXT,                       -- User who created this entity
  updated_by           TEXT,                       -- User who last updated
  encrypted_properties TEXT                        -- Encrypted sensitive data
);
```

**Key design decisions**:
- **Flexible JSON properties** eliminate the need for schema migrations when adding new fields.
- **Embedding BLOB** stores 384-dimensional vectors directly in SQLite for semantic search without an external vector database.
- **Bitemporal model** (`is_current`, `valid_from`, `valid_to`) supports version history and point-in-time queries.
- **Soft deletes** (`deleted_at`) preserve data for recovery and audit while keeping it out of normal queries.
- **Source attribution** tracks where each entity came from for confidence scoring and conflict resolution.

### 3.2 Relations Table

```sql
CREATE TABLE relations (
  id                TEXT PRIMARY KEY,              -- UUID
  from_entity_id    TEXT NOT NULL,                 -- Source entity (FK CASCADE)
  to_entity_id      TEXT NOT NULL,                 -- Target entity (FK CASCADE)
  relation_type     TEXT NOT NULL,                 -- has_email|works_at|tagged_with|has_phone|has_meeting_id|has_note
  properties        JSON,                          -- Relation-specific metadata
  confidence        REAL DEFAULT 1.0,              -- Relationship confidence score
  source            TEXT,                          -- How this relation was discovered
  created_at        DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME DEFAULT CURRENT_TIMESTAMP,
  deleted_at        DATETIME,
  created_by        TEXT,
  updated_by        TEXT,
  FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
  FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
);
```

**Relation types and their semantics**:

| Relation Type | From | To | Properties |
|---|---|---|---|
| `has_email` | Contact | Email | `is_primary`, `email_type` |
| `has_phone` | Contact | Phone | `is_primary`, `phone_type` |
| `has_meeting_id` | Contact | MeetingID | `platform`, `is_default` |
| `works_at` | Contact | Company | `job_title`, `department`, `start_date`, `end_date`, `is_current` |
| `has_note` | Any Entity | Note | `note_date`, `is_pinned` |
| `tagged_with` | Any Entity | Tag | `tagged_at`, `auto_tagged` |

### 3.3 Observations Table

```sql
CREATE TABLE observations (
  id                TEXT PRIMARY KEY,              -- UUID
  entity_id         TEXT NOT NULL,                 -- FK CASCADE to entities
  observed_at       DATETIME NOT NULL,             -- When the observation occurred
  observer_type     TEXT NOT NULL,                 -- user|system|ai|external
  observation_type  TEXT NOT NULL,                 -- viewed|updated|enriched|etc.
  data              JSON,                          -- Observation-specific data
  confidence        REAL DEFAULT 1.0,
  created_at        DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
);
```

**Purpose**: Provides time-series data about entity interactions. Used for activity tracking, audit trails, change history reconstruction, and AI-powered insights about entity usage patterns.

### 3.4 Supporting Tables

Beyond the 3 core Knowledge Graph tables, the database includes supporting tables for specific features:

| Table | Migration | Purpose |
|---|---|---|
| `apple_sync_state` | 20251004120000 | Tracks Apple Contacts sync progress |
| `oauth_tokens` | 20251005000000 | OAuth token storage for integrations |
| `contact_list_cache` | 20251008000000 | Materialized contact list for fast pagination |
| `embedding_status` | 20251104000000 | Tracks embedding generation state |
| `duplicate_groups`, `merge_history` | 20251117000000 | Deduplication and merge tracking |

### 3.5 Schema Evolution

The Knowledge Graph schema makes evolution trivial:

- **New entity types**: No migration needed. Create entities with a new `type` value.
- **New properties**: No migration needed. Add keys to the `properties` JSON.
- **New relation types**: No migration needed. Use a new `relation_type` string.
- **Structural changes**: Only needed for new supporting tables or indexes, managed via Umzug migrations.

---

## 4. Service Architecture

### 4.1 The Facade Pattern

PersonalFLOW migrated from 4 monolithic services (6,882 lines total) to a facade pattern (1,252 lines in facades) delegating to 20 specialized services. This decomposition follows the Single Responsibility Principle while maintaining backward compatibility.

```
                     EntityServiceFacade (303 lines)
                    /       |       |       |       \        \
   EntityCRUDService   EntityBatchService  EntityQueryBuilder
   EntityCacheService  ContactListService  EntityValidationService
```

**Import conventions**:

```typescript
// Production code: type-only imports from the types file
import type { Entity, EntityType } from '../services/kg/EntityService.types';

// Test code: import the facade (which acts as the original service)
import { EntityService } from '../services/kg/EntityServiceFacade';
```

### 4.2 EntityService Specializations

Located in `/src/services/kg/`:

| Service | Location | Responsibility |
|---|---|---|
| EntityCRUDService | `crud/EntityCRUDService.ts` | Create, read, update, delete entities with optional duplicate detection |
| EntityBatchService | `batch/EntityBatchService.ts` | Batch create, update, delete, and get operations |
| EntityQueryBuilder | `query/EntityQueryBuilder.ts` | Complex filtering, pagination, and cursor-based navigation |
| EntityCacheService | `cache/EntityCacheService.ts` | LRU caching with hit/miss statistics |
| ContactListService | `contacts/ContactListService.ts` | Paginated contact list with cache refresh |
| EntityValidationService | `validation/EntityValidationService.ts` | Type validation, name extraction, data sanitization |

### 4.3 RelationshipService Specializations

Located in `/src/services/kg/relationship/`:

| Service | Lines | Responsibility |
|---|---|---|
| RelationshipCRUDService | 686 | Create, get, update, delete, query relations; batch relationship fetch |
| RelationshipHelperService | 533 | Symmetric relations, replacement, cloning, merging; convenience methods for email/phone/company linking |
| RelationshipNetworkService | 902 | Graph traversal, path finding, network graphs; recursive CTEs; batch entity fetching (N+1 fix) |
| RelationshipQueryService | 259 | Statistics, orphan detection, common connections; batch existence checks (N+1 fix) |

### 4.4 SearchService Specializations

Located in `/src/services/kg/search/`:

| Service | Lines | Responsibility |
|---|---|---|
| FullTextSearchService | 219 | FTS5 full-text search across entity names and properties |
| SemanticSearchService | 303 | Vector embedding similarity search using cosine distance |
| DuplicateSearchService | 687 | Fuzzy matching and vector similarity for duplicate detection |
| NetworkSearchService | 295 | Relationship-based search and network traversal queries |
| EntitySearchService | 683 | Entity-specific search, dashboard aggregations, cross-type search |

### 4.5 IntelligenceService Specializations

Located in `/src/services/kg/intelligence/`:

| Service | Lines | Responsibility |
|---|---|---|
| EmbeddingService | 151 | Text-to-embedding generation via AIProviderManager |
| EntityExtractionService | 521 | NLP entity extraction from HTML/text; LinkedIn/company page parsing |
| RelationshipInferenceService | 275 | AI-powered relationship discovery from entity properties |
| DuplicationIntelligenceService | 355 | AI-powered duplicate detection using semantic similarity |
| InsightsService | 352 | AI-generated insights and observations about entities |

### 4.6 Workflow Services

Located in `/src/services/kg/workflows/`:

| Service | Responsibility |
|---|---|
| ContactWorkflowService | Multi-step contact creation orchestrating entity, relation, and validation services |
| ContactRelationService | Relationship management for contacts (email, phone, company associations) |
| EntityMergeService | Entity merge with conflict resolution and audit trail |
| BulkImportService | Batch import from CSV with field mapping, validation, and deduplication |
| WorkflowExecutionService | Step execution engine for multi-step workflows |

### 4.7 Supporting Services

| Service | Responsibility |
|---|---|
| TransformersService | Local AI/ML via Transformers.js (Flan-T5-base, all-MiniLM-L6-v2) |
| HTMLParserService | Web content processing, LinkedIn profile and company page parsing |
| StructuredOutputValidator | Zod schema validation for LLM outputs and entity data |
| ValidationService | Business rule validation, entity constraints, data integrity |
| TransactionManager | Cross-service transaction coordination and rollback |
| SecureConfigService | Encrypted configuration storage via OS keychain |
| PlatformSecureStorage | Platform-specific secure storage abstraction |

### 4.8 Integration Services

Located in `/src/services/kg/integrations/`:

| Service | Responsibility |
|---|---|
| GmailService | Gmail API integration for contact discovery and email sync |
| LinkedInService | LinkedIn profile parsing and enrichment |
| AppleContactsSyncService | macOS Contacts app synchronization |
| ContactImportService | Multi-source contact import orchestration |
| OpikService | LLM observability, tracing, and performance metrics |
| PostHogService | Product analytics (optional, consent-required) |

### 4.9 Service Initialization Order

Services are initialized in strict dependency order:

```
1.  DatabaseService (SQLite)
2.  TransactionManager
3.  ValidationService + StructuredOutputValidator
4.  EntityService (core CRUD)
5.  RelationshipService (depends on EntityService)
6.  SearchService (depends on Entity + Relationship)
7.  TransformersService (AI/ML)
8.  HTMLParserService
9.  IntelligenceService (depends on all above)
10. SettingsService (depends on EntityService)
11. UserService (depends on EntityService)
12. WorkflowService (orchestrates all services)
```

---

## 5. IPC Communication

### 5.1 Handler Registration Architecture

All IPC handlers are registered through `registerHandlersWithFactory()` in `registerHandlers.ts`. This function:

1. Initializes the user session (creates default user if needed)
2. Creates a new `IPCHandlerFactory` instance
3. Registers handlers in groups: Core, Intelligence, Integration, Feature-specific
4. Sets up missing handler detection for debugging
5. Logs registration summary with channel counts and timing

### 5.2 IPCHandlerFactory

Each handler is registered with a configuration object:

```typescript
interface IPCHandlerConfig<TParams, TResult> {
  channel: string;                              // e.g., "entity:create"
  schema?: z.ZodSchema<TParams>;                // Zod validation schema
  requireAuth?: boolean;                        // Require authenticated session
  rateLimit?: { maxRequests: number; windowMs: number };
  handler: (
    params: TParams,
    event: IpcMainInvokeEvent,
    context: RequestContext
  ) => Promise<ServiceResult<TResult>>;
}
```

### 5.3 Request Processing Pipeline

Every IPC request passes through this pipeline:

```
1. Channel whitelist check
   |-- Reject if channel not in whitelist --> FORBIDDEN
   |
2. Payload size validation
   |-- Reject if > 10MB --> PAYLOAD_TOO_LARGE
   |
3. Audit logging (for sensitive channels)
   |-- Log with sanitized params for settings:*, user:*, entity:delete, etc.
   |
4. Rate limiting
   |-- Reject if limit exceeded --> RATE_LIMITED (with retryAfter)
   |
5. Authentication check
   |-- Reject if required and not authenticated --> UNAUTHORIZED
   |
6. Zod schema validation
   |-- Reject with detailed field errors --> VALIDATION_ERROR
   |
7. Handler execution
   |-- Execute with RequestContext (requestId, correlationId, userId, timestamp)
   |
8. Response enrichment
   |-- Add correlationId, requestId, duration to response
   |
9. Metrics tracking
   |-- Track channel, duration, success/error status
   |
10. Structured logging
    |-- Log request completion with performance data
```

### 5.4 Channel Namespace Patterns

IPC channels follow consistent naming conventions:

```
entity:create          entity:get            entity:update          entity:delete
relation:create        relation:traverse     relation:network
search:semantic        search:by-email       search:duplicates
contact:create         contact:update        contact:detail
workflow:create-contact  workflow:merge      workflow:import
settings:get           settings:update       settings:consent
user:create            user:session
intelligence:enrich    intelligence:suggest
gmail:*                linkedin:*            mac-contacts:*
bulk-import:*          duplicate:*           merge:*
```

### 5.5 Error Handling

In **development**, full error messages and stack traces are returned to the renderer.

In **production**, errors are mapped to user-friendly messages:

| Error Pattern | User Message |
|---|---|
| `SQLITE_CONSTRAINT` | Data constraint violation. Please check your input. |
| `SQLITE_BUSY` | Database is busy. Please try again. |
| `UNIQUE constraint failed` | This item already exists. |
| `FOREIGN KEY constraint failed` | Related data not found. |
| `NOT NULL constraint failed` | Required field is missing. |
| (Unknown) | An unexpected error occurred. Please try again or contact support. |

---

## 6. AI/ML System

### 6.1 Provider Architecture

PersonalFLOW uses a **local-first AI** architecture through `AIProviderManager`, which orchestrates multiple AI providers with automatic fallback:

```
AIProviderManager
    |
    +-- Transformers.js (local, primary)
    |       |-- Text generation: Xenova/flan-t5-base (580M params)
    |       |-- Embeddings: Xenova/all-MiniLM-L6-v2 (384 dimensions)
    |
    +-- Ollama (local, fallback)
    |       |-- Any locally hosted model
    |
    +-- OpenAI / Anthropic (cloud, optional)
            |-- Requires explicit user consent
```

The provider chain prioritizes local inference to maintain privacy. Cloud providers are only used when the user explicitly enables them.

### 6.2 Embedding Pipeline

Embeddings are central to PersonalFLOW's intelligence features:

1. **Generation**: Text from entity name and properties is fed to `all-MiniLM-L6-v2`, producing a 384-dimensional float vector.
2. **Storage**: Vectors are serialized as BLOBs directly in the `entities.embedding` column. No external vector database is required.
3. **Search**: Semantic search computes cosine similarity between the query embedding and stored entity embeddings.
4. **Deduplication**: Duplicate detection uses embedding similarity to find near-duplicate entities even when names differ.

### 6.3 Intelligence Capabilities

| Capability | Service | Description |
|---|---|---|
| Semantic Search | SemanticSearchService | Find entities by meaning, not just keywords |
| Duplicate Detection | DuplicationIntelligenceService | AI-powered detection using both fuzzy string matching and vector similarity |
| Entity Extraction | EntityExtractionService | Extract structured entities from HTML pages (LinkedIn profiles, company websites) |
| Relationship Inference | RelationshipInferenceService | Discover implied relationships from entity properties |
| Insights | InsightsService | Generate observations and patterns from entity data |
| Embeddings | EmbeddingService | Generate and store vector representations for all entities |

---

## 7. Security Architecture

### 7.1 Electron Security Configuration

PersonalFLOW follows Electron security best practices:

| Setting | Value | Purpose |
|---|---|---|
| `contextIsolation` | `true` | Preload runs in separate context from renderer |
| `sandbox` | `true` | Renderer process is sandboxed |
| `nodeIntegration` | `false` | Renderer cannot access Node.js APIs |
| CSP Headers | Strict in production | Prevents XSS and code injection |

### 7.2 IPC Security

**Channel Whitelist**: Only channels matching approved patterns are processed:

```
system:*    app:*    kg:*    entity:*    relation:*    search:*
contact:*   workflow:*    settings:*    user:*    intelligence:*
gmail:*     linkedin:*    mac-contacts:*    analytics:*    ai:*
bulk-import:*    duplicate:*    merge:*    update:*
```

Any request to an unlisted channel is rejected with `FORBIDDEN`.

**Payload Size Limit**: 10MB per request to prevent denial-of-service via large payloads.

**Trusted Origins**: Only `file://`, `http://localhost:*`, and `http://127.0.0.1:*` are trusted.

**Audit Logging**: Sensitive operations are automatically logged with sanitized parameters:
- `settings:update`, `settings:delete`
- `user:create`, `user:delete`, `user:update`
- `entity:delete`, `entity:batch-delete`
- `gmail:send`, `linkedin:connect`, `mac-contacts:sync`

### 7.3 Data Security

**Parameter Sanitization**: Sensitive keys (`password`, `token`, `secret`, `apiKey`, `client_secret`, `refresh_token`, `access_token`) are redacted from logs.

**SQL Injection Prevention**: `BaseRepository` validates all column names, table names, and sort directions through `SecurityValidator` before interpolating them into SQL. All user-provided values use parameterized queries.

```typescript
// SecurityValidator checks prevent SQL injection in dynamic queries
SecurityValidator.validateColumnName(key);     // Rejects: "id; DROP TABLE"
SecurityValidator.validateTableName(name);     // Rejects: "entities--"
SecurityValidator.validateSortDirection(dir);   // Only allows: "ASC" | "DESC"
```

**Encryption**: Sensitive entity properties can be stored in `encrypted_properties` (field-level encryption). OAuth tokens are stored in the OS keychain via `SecureConfigService`, not in the database.

**Soft Deletes**: Entities are soft-deleted by setting `deleted_at`, preserving data for audit trails and potential recovery. Permanent deletion is available for GDPR compliance.

---

## 8. Performance Optimizations

### 8.1 Database Indexes

PersonalFLOW has 23 total indexes (12 base + 11 performance-optimized):

**Critical Performance Indexes**:

| Index | Purpose | Improvement |
|---|---|---|
| `idx_entities_validation` | Entity type + status validation | 10x (100ms to 10ms) |
| `idx_relations_validation` | Cardinality checks | 10x |
| `idx_relations_stats_outgoing` | Relationship statistics | 50x (500ms to 10ms) |
| `idx_relations_stats_incoming` | Reference counting | 20x (200ms to 10ms) |
| `idx_relations_unique_active` | Duplicate prevention (UNIQUE) | 100x (50ms to <1ms) |
| `idx_relations_bidirectional` | Common connections | 20x |
| `idx_relations_temporal` | Time-based queries | 10x |
| `idx_relations_all_entities` | Orphan detection | 15x |
| `idx_relations_email_primary` | Primary email lookup (JSON index) | JSON parse eliminated |
| `idx_relations_employment_current` | Current employment (JSON index) | JSON parse eliminated |
| `idx_relations_covering_full` | Covering index for common queries | Index-only scans |

**Partial Indexes** for each entity type (Contact, Company, Email, Phone, etc.) and each relation type (works_at, has_email, has_phone, etc.) reduce index size while accelerating type-specific queries.

### 8.2 PRAGMA Optimizations

```sql
PRAGMA cache_size = -64000;          -- 64MB cache (default: 2MB). 3-5x faster queries.
PRAGMA temp_store = MEMORY;          -- In-memory temp tables. 2-3x faster JOINs.
PRAGMA mmap_size = 30000000000;      -- Memory-mapped I/O. 10-20% faster reads.
PRAGMA synchronous = NORMAL;         -- Faster writes (safe with WAL mode).
PRAGMA optimize;                     -- Update query planner statistics.
```

### 8.3 N+1 Query Fixes

Four N+1 query patterns were identified and fixed:

**Batch Entity Fetching** (`batchGetEntities`):
```
Before: 100 individual SELECT queries (one per entity)
After:  1 query with IN clause, chunked at 500 IDs
Result: 100x query reduction
```

**Enhanced Recursive CTE** (`getNetwork`):
```
Before: CTE returns IDs, then N secondary lookups for full relation data
After:  CTE returns complete relation data in a single query
Result: 100x query reduction
```

**Batch Existence Checks** (`batchCheckRelationExists`):
```
Before: N individual SELECT 1 queries
After:  UNION ALL batch check, chunked at 300 relationships (999/3 params)
Result: 50x query reduction
```

**Transaction-Wrapped Bulk Inserts** (`mergeRelationships`):
```
Before: N existence checks + N individual INSERTs
After:  1 batch existence check + 1 transaction with all INSERTs
Result: 50x query reduction
```

### 8.4 Prepared Statement Caching

`BaseRepository` maintains an LRU cache of prepared statements:
- 100 slots per repository instance
- 30-minute TTL
- SQL normalization (whitespace trimming, multi-space collapse) for better cache hit rates

### 8.5 Performance Targets

| Operation | Target | Achieved |
|---|---|---|
| Entity lookup by ID | < 10ms | < 1ms |
| Entity search by type | < 50ms | ~10ms |
| Relationship traversal (100 entities) | < 100ms | ~15ms |
| Complex multi-hop queries | < 300ms | ~30ms |
| Semantic search with embeddings | < 500ms | Varies by dataset |
| Existence checks | < 10ms | < 1ms |
| Relationship statistics | < 50ms | ~10ms |

---

## 9. Data Flow Diagrams

### 9.1 Contact Creation Flow

```
User fills Contact Modal
         |
         v
[Step Components maintain local state]
         |
    handleNext() -- packages stepData
         |
         v
[ContactCreationModal.handleNext()]
    merges stepData into contactData
         |
    (last step?)---yes---> handleSubmit()
         |                      |
         no                     v
         |              window.kg.invoke('contact:create', contactData)
         v                      |
    next step                   v
                        [IPC Handler Layer]
                        Zod schema validation
                                |
                                v
                        [contactCRUDHandlers]
                                |
                                v
                        [ContactWorkflowService.createContact()]
                          |          |          |
                          v          v          v
                  EntityCRUDService  RelationshipCRUDService
                  .create(Contact)   .createRelation(has_email)
                          |          .createRelation(has_phone)
                          |          .createRelation(works_at)
                          v
                  [EntityRepository.create()]
                          |
                          v
                  [SQLite INSERT INTO entities]
                          |
                          v
                  Return Entity to frontend
```

### 9.2 Search Flow

```
User types search query
         |
         v
window.kg.invoke('search:*', { query, options })
         |
         v
[searchHandlers]
         |
         v
[SearchServiceFacade.search()]
         |
    Strategy selection based on search type:
         |
         +---> FullTextSearchService    (FTS5 text matching)
         |
         +---> SemanticSearchService    (vector embedding similarity)
         |
         +---> DuplicateSearchService   (fuzzy string + vector matching)
         |
         +---> NetworkSearchService     (graph traversal queries)
         |
         +---> EntitySearchService      (aggregated cross-type search)
         |
         v
Return ServiceResult<Entity[]>
         |
         v
Frontend renders results
```

### 9.3 Graph Traversal Flow

```
Request: getNetwork(entityId, depth=3)
         |
         v
[RelationshipNetworkService]
         |
         v
Execute Recursive CTE:
+------------------------------------------------------+
| WITH RECURSIVE network AS (                          |
|   -- Base case: direct relations from root entity    |
|   SELECT id, from_entity_id, to_entity_id,          |
|          relation_type, properties, created_at,      |
|          1 as depth                                   |
|   FROM relations                                      |
|   WHERE (from_entity_id = ? OR to_entity_id = ?)    |
|     AND deleted_at IS NULL                           |
|                                                       |
|   UNION ALL                                          |
|                                                       |
|   -- Recursive case: expand frontier                 |
|   SELECT r.id, r.from_entity_id, r.to_entity_id,    |
|          r.relation_type, r.properties, r.created_at,|
|          n.depth + 1                                  |
|   FROM relations r                                    |
|   JOIN network n ON (r.from_entity_id = n.to_entity_id|
|                   OR r.to_entity_id = n.from_entity_id)|
|   WHERE n.depth < 3 AND r.deleted_at IS NULL         |
| )                                                     |
| SELECT * FROM network;                                |
+------------------------------------------------------+
         |
         v
Collect all entity IDs from result
         |
         v
batchGetEntities(entityIds)  -- single query, chunked at 500
         |
         v
Build NetworkGraph { nodes: Entity[], edges: Relation[] }
         |
         v
Return to frontend for visualization
```

### 9.4 IPC Request Lifecycle

```
Renderer                   Preload                 Main Process
   |                         |                         |
   |  window.kg.invoke()     |                         |
   |------------------------>|                         |
   |                         |  ipcRenderer.invoke()   |
   |                         |------------------------>|
   |                         |                         |  Channel whitelist check
   |                         |                         |  Payload size check
   |                         |                         |  Audit log (if sensitive)
   |                         |                         |  Rate limit check
   |                         |                         |  Zod validation
   |                         |                         |  Create RequestContext
   |                         |                         |       |
   |                         |                         |  handler(params, event, ctx)
   |                         |                         |       |
   |                         |                         |  ServiceFacade.method()
   |                         |                         |       |
   |                         |                         |  Repository.query()
   |                         |                         |       |
   |                         |                         |  SQLite execute
   |                         |                         |       |
   |                         |                         |  Track metrics
   |                         |                         |  Log response
   |                         |  ServiceResult<T>       |
   |                         |<------------------------|
   |  result                 |                         |
   |<------------------------|                         |
   |                         |                         |
```

---

## 10. Initialization System

### 10.1 InitializationManager

`InitializationManager` is a singleton that orchestrates application startup in three phases:

```
Phase 1: CRITICAL (blocking)
    |
    +-- DatabaseService
    |       Initialize SQLite, run migrations, verify integrity
    |       FAILURE: Show error dialog, app.exit(1)
    |
    +-- SecureConfigService
            Initialize keychain access, verify encryption
            FAILURE: Show error dialog, app.exit(1)
    |
    v
Phase 2: INTEGRATION (non-blocking, parallel)
    |
    +-- GmailService
            Validate OAuth tokens, check token expiry
            FAILURE: App continues in degraded mode
    |
    v
Phase 3: OPTIONAL (non-blocking)
    |
    +-- (Analytics, telemetry, etc.)
            FAILURE: Silent degradation
    |
    v
Initialization Complete
    Log summary with service health status
```

### 10.2 Service Status Lifecycle

```
PENDING --> INITIALIZING --> READY
                         \-> FAILED
                         \-> DEGRADED
```

| Status | Meaning |
|---|---|
| `PENDING` | Not yet started |
| `INITIALIZING` | Currently starting up |
| `READY` | Fully operational |
| `FAILED` | Initialization failed; service unavailable |
| `DEGRADED` | Partially operational (e.g., Gmail without valid token) |

### 10.3 Health Tracking

Each service has a `ServiceHealth` record:

```typescript
interface ServiceHealth {
  name: string;
  phase: InitializationPhase;     // CRITICAL | INTEGRATION | OPTIONAL
  status: ServiceStatus;          // PENDING | INITIALIZING | READY | FAILED | DEGRADED
  error?: Error;
  metadata?: Record<string, any>; // Service-specific health data
  startTime?: number;
  endTime?: number;
  duration?: number;
}
```

The frontend can query service health through `useServiceReadiness()` hook and display it via `ServiceStatusDebug` component.

### 10.4 Database Verification

During critical phase initialization, the database undergoes:

1. **Single instance lock** (production only) -- prevents database corruption from concurrent access.
2. **Connection test** -- `SELECT 1 as test` to verify basic connectivity.
3. **Integrity check** -- `PRAGMA integrity_check` to detect corruption.
4. **Table verification** -- confirms `entities`, `relations`, and `observations` tables exist.
5. **Migration execution** -- runs any pending Umzug migrations.

---

## 11. Cross-Cutting Concerns

### 11.1 Naming Conventions

PersonalFLOW enforces strict naming convention separation between backend and frontend:

| Context | Convention | Examples |
|---|---|---|
| Database columns | `snake_case` | `first_name`, `last_name`, `is_current`, `created_at` |
| SQL queries | `snake_case` | `from_entity_id`, `relation_type`, `email_type` |
| Backend services | `snake_case` (data) | `is_primary`, `job_title`, `start_date` |
| React components | `camelCase` | `firstName`, `lastName`, `isCurrent` |
| TypeScript interfaces | `camelCase` | `contactData`, `entityType`, `searchResult` |
| JSON properties (stored) | `snake_case` | `{ "first_name": "John", "last_name": "Doe" }` |

A **transformer layer** converts between the two conventions at the IPC boundary.

**Rule of thumb**:
- Writing SQL or backend service code? Use `snake_case`.
- Writing React components or frontend hooks? Use `camelCase`.
- Writing transformers? Convert between the two.

### 11.2 Error Handling

PersonalFLOW uses a consistent `ServiceResult<T>` pattern across all service methods:

```typescript
interface ServiceResult<T> {
  success: boolean;
  data?: T;
  error?: string;
  code?: string;        // VALIDATION_ERROR, NOT_FOUND, INTERNAL_ERROR, etc.
  correlationId?: string;
  requestId?: string;
  duration?: number;
}
```

Error handling follows these principles:

1. **Services never throw** -- they return `{ success: false, error: '...' }`.
2. **Repositories may throw** -- services catch and wrap in ServiceResult.
3. **IPC handlers catch everything** -- unhandled exceptions become `INTERNAL_ERROR`.
4. **Production errors are sanitized** -- internal details (stack traces, SQL errors) are mapped to user-friendly messages.
5. **Sensitive data is redacted** -- passwords, tokens, and secrets are replaced with `[REDACTED]` in logs.

### 11.3 Logging

PersonalFLOW has two logging systems:

**Legacy Logger** (`utils/logger.ts`):
- Winston-based with file and console transports
- Log levels: error, warn, info, debug
- Used throughout existing codebase

**Structured Logger** (`utils/logging.ts`):
- JSON-formatted structured logs
- IPC-specific helpers: `logIPC.request()`, `logIPC.response()`, `logIPC.error()`
- RequestContext integration for correlation
- Gradual migration from legacy to structured logging

### 11.4 Metrics and Observability

**IPC Metrics** (`utils/metrics.ts`):
- `trackIPCRequest(channel, duration, status)` -- records every IPC call
- Available via `metricsHandlers` IPC channel

**Repository Performance Monitoring**:
- Every query is wrapped in `monitoredExecute()` via `PerformanceMonitor`
- Metrics exportable per repository via `getPerformanceMetrics()`
- Resetable for benchmarking via `resetPerformanceMetrics()`

**Cache Statistics**:
- `EntityCacheService` tracks hit rate, size, hits, and misses
- Target cache hit rate: >90%

### 11.5 Testing Infrastructure

**Test Coverage**: 17 test files, 765+ tests, approximately 6,500 lines of test code.

**Testing approach**:
- All tests use **real in-memory SQLite databases** -- no mocking of the database layer
- Facade tests verify delegation and backward compatibility
- Specialized service tests verify isolated business logic
- Integration tests verify cross-service workflows

**Test organization**:
```
tests/unit/services/kg/
    EntityServiceFacade.test.ts
    RelationshipServiceFacade.test.ts
    SearchServiceFacade.test.ts
    IntelligenceServiceFacade.test.ts
    relationship/
        RelationshipCRUDService.test.ts
        RelationshipHelperService.test.ts
        RelationshipNetworkService.test.ts
        RelationshipQueryService.test.ts
    search/
        FullTextSearchService.test.ts
        SemanticSearchService.test.ts
        DuplicateSearchService.test.ts
        NetworkSearchService.test.ts
        EntitySearchService.test.ts
    intelligence/
        EmbeddingService.test.ts
        EntityExtractionService.test.ts
        RelationshipInferenceService.test.ts
        DuplicationIntelligenceService.test.ts
        InsightsService.test.ts
```

### 11.6 Modal Data Flow Pattern

Multi-step modals in PersonalFLOW follow a specific data collection pattern to prevent data loss:

1. Each step maintains data in local React state.
2. Step's `handleNext()` packages local state into a `stepData` object.
3. Step calls `onNext(stepData)` to pass data to the parent modal.
4. Modal's `handleNext()` merges `stepData` into the accumulated `contactData`.
5. Modal calls `handleSubmit()` when the user reaches the last step.

The `handleNext()` flow is the only mechanism that captures step data. Calling `handleSubmit()` directly from a footer button bypasses data collection and results in data loss.

### 11.7 Project Directory Structure

```
/src/
    main/
        initialization/
            InitializationManager.ts        -- Phased startup orchestration
        db/
            MainDatabaseService.ts          -- SQLite connection and PRAGMA config
    electron/
        handlers/
            ipcHandlerFactory.ts            -- Central IPC handler registration
            securityConfig.ts               -- Channel whitelist, payload limits
            registerHandlers.ts             -- Handler group orchestration
            migrated/                       -- 28 handler modules
                entityHandlers.ts
                relationHandlers.ts
                searchHandlers.ts
                ...
    services/
        kg/                                 -- Core Knowledge Graph services
            EntityServiceFacade.ts
            RelationshipServiceFacade.ts
            SearchServiceFacade.ts
            IntelligenceServiceFacade.ts
            SettingsService.ts
            UserService.ts
            WorkflowService.ts
            crud/                           -- EntityCRUDService
            batch/                          -- EntityBatchService
            query/                          -- EntityQueryBuilder
            cache/                          -- EntityCacheService
            contacts/                       -- ContactListService
            validation/                     -- EntityValidationService
            relationship/                   -- 4 specialized relationship services
            search/                         -- 5 specialized search services (not SearchService.ts)
            intelligence/                   -- 5 specialized intelligence services
            workflows/                      -- 5 workflow services
            integrations/                   -- Gmail, LinkedIn, Apple, Opik, PostHog
            embedding/                      -- Embedding pipeline helpers
            agents/                         -- AppleContactsSyncAgent
            parsers/                        -- HTML, LinkedIn, Company parsers
            schemas/                        -- Zod validation schemas
    repositories/
        BaseRepository.ts                   -- Abstract base with caching and monitoring
        EntityRepository.ts
        RelationRepository.ts
        RepositoryManager.ts
        interfaces/                         -- IRepository, IEntityRepository, etc.
        helpers/                            -- Query, validation, mapping helpers
        vector/                             -- SqliteVecRepository
    database/
        migrations/                         -- 17 Umzug migration files
        schema.ts                           -- KG schema constants
    renderer/
        src/
            components/                     -- 361 TSX components
            hooks/                          -- 80+ custom hooks
            pages/                          -- Route-level page components
            stores/                         -- Zustand stores
    types/
        services.ts                         -- ServiceResult, DatabaseService
        kg.ts                               -- Entity, Relation, EntityType, etc.
        RequestContext.ts                    -- Request tracing types
```

---

## Appendix: Key Architectural Decisions

### ADR-001: Knowledge Graph over Relational Schema

**Decision**: Use 3 generic tables (entities, relations, observations) instead of dedicated tables per entity type.

**Rationale**: Eliminates schema migrations for new entity types and properties. The JSON `properties` column provides flexibility while partial indexes maintain query performance. Trade-off is slightly more complex queries but dramatically simpler evolution.

### ADR-002: Facade Pattern for Service Decomposition

**Decision**: Decompose monolithic services into specialized services behind backward-compatible facades.

**Rationale**: Enables incremental migration without breaking existing code. Production code imports types only; tests import facades. Each specialized service has a single responsibility and can be tested in isolation.

### ADR-003: Local-First AI with Provider Fallback

**Decision**: Use Transformers.js for local inference with optional Ollama and cloud fallback.

**Rationale**: Privacy is a core product value. Local inference ensures no user data leaves the device by default. Cloud providers are available as opt-in for users who want higher-quality AI at the cost of privacy.

### ADR-004: SQLite with Embedded Vectors

**Decision**: Store 384-dimensional embeddings as BLOBs in SQLite rather than using a dedicated vector database.

**Rationale**: Simplifies deployment (single file database), maintains privacy (no external services), and performs adequately for the expected data scale (50,000+ entities). Cosine similarity is computed in application code.

### ADR-005: Synchronous Transactions Only

**Decision**: Use synchronous transaction callbacks with better-sqlite3 instead of async transactions.

**Rationale**: better-sqlite3 requires synchronous callbacks for proper atomicity. Async gaps between BEGIN and COMMIT allow other operations to interleave, breaking ACID guarantees. The legacy `transactionAsync()` method is deprecated.
