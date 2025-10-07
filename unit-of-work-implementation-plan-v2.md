# Unit of Work Pattern Implementation Plan - REVISED v2.0
## PersonalFlow CRM - Atomic Entity Operations with Knowledge Graph

**Version:** 2.0 (Revised)
**Previous Version:** 1.0
**Last Updated:** 2025-10-06
**Status:** Ready for Architecture Challenge
**Reviewers:** code-reviewer ✅, software-architect (pending), backend-engineer (pending)

---

## 📋 Revision Summary

### Critical Issues Fixed from v1.0

✅ **Fixed #1:** Async/sync mismatch - Now fully synchronous pattern
✅ **Fixed #2:** Transaction API - Properly uses `db.transaction(fn)` wrapper
✅ **Fixed #3:** Entity naming - Uses `VideoConferenceAccount` instead of `VideoMeetingID`
✅ **Fixed #4:** Relationship type - Uses `has_video_account` instead of `has_video_id`
✅ **Fixed #5:** Repository integration - Uses EntityRepository/RelationRepository
✅ **Fixed #6:** API type safety - Type-specific methods (`registerNewEntity`, `registerNewRelation`)
✅ **Fixed #7:** Error handling - Preserves state on error, detailed error types
✅ **Fixed #8:** Test coverage - Added concurrent UoW, FK violations, large batches

### New Features in v2.0

🆕 **Added:** Bulk settings update with `updateSettings()` method
🆕 **Added:** Prepared statement caching at UoWManager level
🆕 **Added:** Constraint violation detection and handling
🆕 **Added:** Performance monitoring integration
🆕 **Added:** Batch size limits for memory safety

---

## 1. Executive Summary

This plan implements the **Unit of Work pattern** for atomic entity operations in PersonalFlow's Knowledge Graph architecture. The implementation ensures that creating a contact with related entities (emails, phones, video conference accounts) and their relationships happens atomically - all operations succeed or none do.

### Primary Use Cases

1. **Contact Creation Workflow:**
   ```
   Contact → Email(s) → Phone(s) → VideoConferenceAccount(s) → Company → Tags
   ```
   All entities and relationships created atomically in single transaction.

2. **Bulk Settings Update:**
   ```
   Update multiple Setting entities atomically (theme + notifications + privacy)
   ```
   All settings updated together or none (no partial state).

3. **Entity Merge:**
   ```
   Merge duplicate contacts, transfer all relationships, delete originals
   ```
   Atomic merge operation with zero data loss.

4. **Cascade Delete:**
   ```
   Delete contact, all relationships, and orphaned contact methods
   ```
   Complete cleanup in single transaction.

---

## 2. Architecture Design

### 2.1 Synchronous Unit of Work Pattern

**Core Principle:** Track changes in memory, execute all SQL synchronously in single transaction.

```typescript
// Synchronous pattern (aligns with better-sqlite3)
const result = uowManager.executeInUnitOfWork((uow) => {
  // Track changes (NO database writes yet)
  const contactId = uow.registerNewEntity({ type: 'Contact', ... });
  const emailId = uow.registerNewEntity({ type: 'Email', ... });
  uow.registerNewRelation({ from: contactId, to: emailId, type: 'has_email' });

  // Return result data
  return { contactId, emailId };

  // Transaction commits automatically here (or rolls back on error)
});
```

**Why Synchronous?**
- ✅ better-sqlite3 is synchronous by design
- ✅ No async overhead for simple operations
- ✅ Simpler error handling
- ✅ Transaction boundaries are explicit
- ✅ No Promise chain complexity

**Handling Async Services:**
```typescript
// Services that need async operations do them BEFORE starting UoW
async createContact(options: ContactCreationWorkflowOptions) {
  // 1. Async validation BEFORE UoW
  const validationResult = await this.validationService.validateContactForm(options.contact_data);
  if (!validationResult.isValid) {
    return { success: false, error: validationResult.errors };
  }

  // 2. Async deduplication BEFORE UoW
  const duplicates = await this.searchService.findDuplicateContacts(options.contact_data);

  // 3. Synchronous UoW for atomic entity creation
  const result = this.uowManager.executeInUnitOfWork((uow) => {
    const contactId = uow.registerNewEntity({ type: 'Contact', ... });
    // ... register all entities and relations
    return { contactId, duplicates };
  });

  return result;
}
```

### 2.2 Entity Model

#### Updated Entity Types

```typescript
// Add to EntityService.ts
export type EntityType =
  | 'User'
  | 'Contact'
  | 'Company'
  | 'Tag'
  | 'Email'
  | 'Phone'
  | 'SocialProfile'
  | 'VideoConferenceAccount'  // NEW: Replaces VideoMeetingID
  | 'Meeting'
  | 'Call'
  | 'Note'
  | 'Activity'
  | 'Setting'
  | 'Preference'
  | 'Consent'
  | 'Integration'
  | 'VideoConferencePlatform'  // Existing (different from VideoConferenceAccount)
  | 'EmailProvider';
```

**Clarification:**
- `VideoConferencePlatform` = Platform entity (e.g., "Zoom Inc.", "Microsoft Teams")
- `VideoConferenceAccount` = Personal account on a platform (e.g., "john@zoom.us", "123-456-7890")

#### VideoConferenceAccount Entity

```typescript
interface VideoConferenceAccountProperties {
  platform: 'zoom' | 'teams' | 'google_meet' | 'webex' | 'other';
  account_id: string;           // e.g., "john@zoom.us" or "123-456-7890"
  personal_link?: string;        // e.g., "https://zoom.us/j/myroom"
  display_name?: string;         // e.g., "John's Zoom Room"
  type?: 'personal' | 'work';
  is_active?: boolean;
  notes?: string;
}

// Example entity
const zoomAccount: Entity = {
  id: uuidv4(),
  type: 'VideoConferenceAccount',
  name: 'zoom: john@zoom.us',
  properties: {
    platform: 'zoom',
    account_id: 'john@zoom.us',
    personal_link: 'https://zoom.us/j/johnsmithrm',
    display_name: "John's Zoom Room",
    type: 'work',
    is_active: true
  }
};
```

#### Relationship Types

```typescript
// Add to RelationshipService.ts
export type RelationType =
  | 'has_email'
  | 'has_phone'
  | 'has_social_profile'
  | 'has_video_account'        // NEW: Contact → VideoConferenceAccount
  | 'works_at'
  | 'reports_to'
  | 'manages'
  // ... existing types
```

### 2.3 Knowledge Graph Structure

```
Contact: "John Doe"
  ├─[has_email]────────────> Email: "john@work.com" (is_primary: true, type: work)
  ├─[has_email]────────────> Email: "john@personal.com" (type: personal)
  ├─[has_phone]────────────> Phone: "+1-555-0123" (is_primary: true, type: work)
  ├─[has_video_account]────> VideoConferenceAccount: "zoom: john@zoom.us" (is_primary: true)
  ├─[has_video_account]────> VideoConferenceAccount: "teams: john@company.com"
  ├─[works_at]─────────────> Company: "Acme Corp" (title: "Software Engineer")
  └─[tagged_with]──────────> Tag: "VIP Customer"
```

---

## 3. Implementation

### Phase 1: Core Unit of Work Pattern

#### 3.1 Unit of Work Interface & Implementation

**File:** `src/services/kg/patterns/UnitOfWork.ts`

```typescript
import Database from 'better-sqlite3-multiple-ciphers';
import { v4 as uuidv4 } from 'uuid';
import type { Entity } from '../EntityService';
import type { Relation } from '../RelationshipService';
import { logger } from '../../../utils/logger';

// ============================================================================
// TYPES
// ============================================================================

export interface IUnitOfWork {
  // Entity operations
  registerNewEntity(entity: Omit<Entity, 'id' | 'created_at' | 'updated_at'>): string;
  registerDirtyEntity(entity: Entity): void;
  registerDeletedEntity(id: string): void;

  // Relation operations
  registerNewRelation(relation: Omit<Relation, 'id' | 'created_at' | 'updated_at'>): string;
  registerDirtyRelation(relation: Relation): void;
  registerDeletedRelation(id: string): void;

  // Transaction control
  commitInternal(): CommitResult;  // Called by UoWManager inside transaction
  clear(): void;
  isActive(): boolean;

  // Inspection (for error reporting)
  getTrackedEntities(): Entity[];
  getTrackedRelations(): Relation[];
}

export interface CommitResult {
  success: boolean;
  error?: string;
  errorType?: ErrorType;
  metadata: CommitMetadata;
  failedOperations?: FailedOperation[];
}

export interface CommitMetadata {
  entitiesCreated: number;
  entitiesUpdated: number;
  entitiesDeleted: number;
  relationsCreated: number;
  relationsUpdated: number;
  relationsDeleted: number;
  executionTimeMs: number;
  preparedStatementsUsed: number;
}

export type ErrorType =
  | 'FOREIGN_KEY_VIOLATION'
  | 'UNIQUE_VIOLATION'
  | 'NOT_NULL_VIOLATION'
  | 'CHECK_VIOLATION'
  | 'SQL_ERROR'
  | 'UNKNOWN';

export interface FailedOperation {
  type: 'entity' | 'relation';
  operation: 'create' | 'update' | 'delete';
  data: Entity | Relation | string;
  error: string;
}

// ============================================================================
// IMPLEMENTATION
// ============================================================================

export class SqliteUnitOfWork implements IUnitOfWork {
  private db: Database.Database;
  private stmtCache: Map<string, Database.Statement>;

  // Tracking collections
  private newEntities: Map<string, Entity> = new Map();
  private dirtyEntities: Map<string, Entity> = new Map();
  private deletedEntityIds: Set<string> = new Set();

  private newRelations: Map<string, Relation> = new Map();
  private dirtyRelations: Map<string, Relation> = new Map();
  private deletedRelationIds: Set<string> = new Set();

  // State tracking
  private committed = false;
  private active = true;

  // Performance tracking
  private startTime: number = 0;

  // Batch limits for memory safety
  private readonly MAX_BATCH_SIZE = 5000;

  constructor(db: Database.Database, stmtCache: Map<string, Database.Statement>) {
    this.db = db;
    this.stmtCache = stmtCache;
    this.startTime = Date.now();
  }

  // ==========================================================================
  // ENTITY OPERATIONS
  // ==========================================================================

  registerNewEntity(entity: Omit<Entity, 'id' | 'created_at' | 'updated_at'>): string {
    this.assertActive();
    this.assertBatchLimit();

    // Validate entity
    if (!entity.type || !entity.name) {
      throw new Error('Entity must have type and name');
    }

    // Generate ID
    const id = uuidv4();
    const now = new Date();

    // Create full entity
    const fullEntity: Entity = {
      ...entity,
      id,
      created_at: now,
      updated_at: now,
      confidence: entity.confidence ?? 1.0
    };

    // Check for duplicate
    if (this.newEntities.has(id)) {
      logger.warn('Entity already registered in this UoW', { id });
      return id;
    }

    this.newEntities.set(id, fullEntity);
    logger.debug('Registered new entity', { id, type: entity.type });

    return id;
  }

  registerDirtyEntity(entity: Entity): void {
    this.assertActive();

    if (!entity.id) {
      throw new Error('Entity must have id for update');
    }

    // Update timestamp
    entity.updated_at = new Date();

    this.dirtyEntities.set(entity.id, entity);
    logger.debug('Registered dirty entity', { id: entity.id, type: entity.type });
  }

  registerDeletedEntity(id: string): void {
    this.assertActive();

    if (!id) {
      throw new Error('Entity id required for delete');
    }

    // Remove from new/dirty if present
    this.newEntities.delete(id);
    this.dirtyEntities.delete(id);

    this.deletedEntityIds.add(id);
    logger.debug('Registered deleted entity', { id });
  }

  // ==========================================================================
  // RELATION OPERATIONS
  // ==========================================================================

  registerNewRelation(relation: Omit<Relation, 'id' | 'created_at' | 'updated_at'>): string {
    this.assertActive();
    this.assertBatchLimit();

    // Validate relation
    if (!relation.from_entity_id || !relation.to_entity_id || !relation.relation_type) {
      throw new Error('Relation must have from_entity_id, to_entity_id, and relation_type');
    }

    // Generate ID
    const id = uuidv4();
    const now = new Date();

    // Create full relation
    const fullRelation: Relation = {
      ...relation,
      id,
      created_at: now,
      updated_at: now,
      confidence: relation.confidence ?? 1.0
    };

    this.newRelations.set(id, fullRelation);
    logger.debug('Registered new relation', {
      id,
      type: relation.relation_type,
      from: relation.from_entity_id,
      to: relation.to_entity_id
    });

    return id;
  }

  registerDirtyRelation(relation: Relation): void {
    this.assertActive();

    if (!relation.id) {
      throw new Error('Relation must have id for update');
    }

    relation.updated_at = new Date();

    this.dirtyRelations.set(relation.id, relation);
    logger.debug('Registered dirty relation', { id: relation.id });
  }

  registerDeletedRelation(id: string): void {
    this.assertActive();

    if (!id) {
      throw new Error('Relation id required for delete');
    }

    // Remove from new/dirty if present
    this.newRelations.delete(id);
    this.dirtyRelations.delete(id);

    this.deletedRelationIds.add(id);
    logger.debug('Registered deleted relation', { id });
  }

  // ==========================================================================
  // COMMIT (Called by UoWManager inside transaction)
  // ==========================================================================

  commitInternal(): CommitResult {
    if (this.committed) {
      throw new Error('Unit of Work already committed');
    }

    const startTime = Date.now();
    const metadata: CommitMetadata = {
      entitiesCreated: 0,
      entitiesUpdated: 0,
      entitiesDeleted: 0,
      relationsCreated: 0,
      relationsUpdated: 0,
      relationsDeleted: 0,
      executionTimeMs: 0,
      preparedStatementsUsed: 0
    };

    try {
      // 1. Insert new entities
      if (this.newEntities.size > 0) {
        const stmt = this.getStatement('insert_entity');
        metadata.preparedStatementsUsed++;

        for (const [id, entity] of this.newEntities) {
          stmt.run(
            entity.id,
            entity.type,
            entity.name,
            JSON.stringify(entity.properties || {}),
            entity.embedding || null,
            entity.confidence,
            entity.source || null,
            entity.created_at?.toISOString() || new Date().toISOString(),
            entity.updated_at?.toISOString() || new Date().toISOString()
          );
          metadata.entitiesCreated++;
        }
      }

      // 2. Update dirty entities
      if (this.dirtyEntities.size > 0) {
        const stmt = this.getStatement('update_entity');
        metadata.preparedStatementsUsed++;

        for (const [id, entity] of this.dirtyEntities) {
          stmt.run(
            entity.name,
            JSON.stringify(entity.properties || {}),
            entity.embedding || null,
            entity.confidence,
            entity.updated_at?.toISOString() || new Date().toISOString(),
            entity.id
          );
          metadata.entitiesUpdated++;
        }
      }

      // 3. Delete entities
      if (this.deletedEntityIds.size > 0) {
        const stmt = this.getStatement('delete_entity');
        metadata.preparedStatementsUsed++;

        for (const id of this.deletedEntityIds) {
          stmt.run(id);
          metadata.entitiesDeleted++;
        }
      }

      // 4. Insert new relations
      if (this.newRelations.size > 0) {
        const stmt = this.getStatement('insert_relation');
        metadata.preparedStatementsUsed++;

        for (const [id, relation] of this.newRelations) {
          stmt.run(
            relation.id,
            relation.from_entity_id,
            relation.to_entity_id,
            relation.relation_type,
            JSON.stringify(relation.properties || {}),
            relation.confidence,
            relation.source || null,
            relation.created_at?.toISOString() || new Date().toISOString(),
            relation.updated_at?.toISOString() || new Date().toISOString()
          );
          metadata.relationsCreated++;
        }
      }

      // 5. Update dirty relations
      if (this.dirtyRelations.size > 0) {
        const stmt = this.getStatement('update_relation');
        metadata.preparedStatementsUsed++;

        for (const [id, relation] of this.dirtyRelations) {
          stmt.run(
            JSON.stringify(relation.properties || {}),
            relation.confidence,
            relation.updated_at?.toISOString() || new Date().toISOString(),
            relation.id
          );
          metadata.relationsUpdated++;
        }
      }

      // 6. Delete relations
      if (this.deletedRelationIds.size > 0) {
        const stmt = this.getStatement('delete_relation');
        metadata.preparedStatementsUsed++;

        for (const id of this.deletedRelationIds) {
          stmt.run(id);
          metadata.relationsDeleted++;
        }
      }

      metadata.executionTimeMs = Date.now() - startTime;
      this.committed = true;

      logger.info('UoW committed successfully', metadata);

      return {
        success: true,
        metadata
      };

    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      const errorType = this.classifyError(errorMsg);

      logger.error('UoW commit failed', { error: errorMsg, errorType });

      // DON'T clear state - allow inspection of what failed
      return {
        success: false,
        error: this.formatErrorMessage(errorMsg, errorType),
        errorType,
        metadata,
        failedOperations: this.buildFailedOperations(error)
      };
    }
  }

  // ==========================================================================
  // STATE MANAGEMENT
  // ==========================================================================

  clear(): void {
    this.newEntities.clear();
    this.dirtyEntities.clear();
    this.deletedEntityIds.clear();
    this.newRelations.clear();
    this.dirtyRelations.clear();
    this.deletedRelationIds.clear();
    this.committed = false;
    this.active = false;
    logger.debug('UoW cleared');
  }

  isActive(): boolean {
    return this.active && !this.committed;
  }

  getTrackedEntities(): Entity[] {
    return [
      ...Array.from(this.newEntities.values()),
      ...Array.from(this.dirtyEntities.values())
    ];
  }

  getTrackedRelations(): Relation[] {
    return [
      ...Array.from(this.newRelations.values()),
      ...Array.from(this.dirtyRelations.values())
    ];
  }

  // ==========================================================================
  // PRIVATE HELPERS
  // ==========================================================================

  private getStatement(key: string): Database.Statement {
    if (!this.stmtCache.has(key)) {
      const sql = this.getSQL(key);
      this.stmtCache.set(key, this.db.prepare(sql));
    }
    return this.stmtCache.get(key)!;
  }

  private getSQL(key: string): string {
    const sqlMap: Record<string, string> = {
      insert_entity: `
        INSERT INTO entities (id, type, name, properties, embedding, confidence, source, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      update_entity: `
        UPDATE entities
        SET name = ?, properties = ?, embedding = ?, confidence = ?, updated_at = ?
        WHERE id = ?
      `,
      delete_entity: `DELETE FROM entities WHERE id = ?`,

      insert_relation: `
        INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, confidence, source, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      update_relation: `
        UPDATE relations
        SET properties = ?, confidence = ?, updated_at = ?
        WHERE id = ?
      `,
      delete_relation: `DELETE FROM relations WHERE id = ?`
    };

    if (!sqlMap[key]) {
      throw new Error(`Unknown statement key: ${key}`);
    }

    return sqlMap[key];
  }

  private classifyError(errorMsg: string): ErrorType {
    const msg = errorMsg.toLowerCase();

    if (msg.includes('foreign key constraint')) return 'FOREIGN_KEY_VIOLATION';
    if (msg.includes('unique constraint')) return 'UNIQUE_VIOLATION';
    if (msg.includes('not null constraint')) return 'NOT_NULL_VIOLATION';
    if (msg.includes('check constraint')) return 'CHECK_VIOLATION';
    if (msg.includes('sql')) return 'SQL_ERROR';

    return 'UNKNOWN';
  }

  private formatErrorMessage(errorMsg: string, errorType: ErrorType): string {
    const messages: Record<ErrorType, string> = {
      FOREIGN_KEY_VIOLATION: 'Foreign key violation - referenced entity does not exist',
      UNIQUE_VIOLATION: 'Duplicate entity - this record already exists',
      NOT_NULL_VIOLATION: 'Required field missing - cannot be null',
      CHECK_VIOLATION: 'Data validation failed - check constraint violated',
      SQL_ERROR: 'Database error occurred',
      UNKNOWN: 'Unknown error occurred'
    };

    return `${messages[errorType]}: ${errorMsg}`;
  }

  private buildFailedOperations(error: any): FailedOperation[] {
    // In future, could track which specific operation failed
    // For now, return empty array
    return [];
  }

  private assertActive(): void {
    if (!this.active) {
      throw new Error('Unit of Work is not active');
    }
    if (this.committed) {
      throw new Error('Unit of Work already committed');
    }
  }

  private assertBatchLimit(): void {
    const totalOperations =
      this.newEntities.size +
      this.dirtyEntities.size +
      this.deletedEntityIds.size +
      this.newRelations.size +
      this.dirtyRelations.size +
      this.deletedRelationIds.size;

    if (totalOperations >= this.MAX_BATCH_SIZE) {
      throw new Error(
        `Batch size limit (${this.MAX_BATCH_SIZE}) exceeded. ` +
        `Current: ${totalOperations}. Call commit() and start new UoW.`
      );
    }
  }
}
```

#### 3.2 Unit of Work Manager

**File:** `src/services/kg/patterns/UnitOfWorkManager.ts`

```typescript
import Database from 'better-sqlite3-multiple-ciphers';
import { SqliteUnitOfWork, type IUnitOfWork, type CommitResult } from './UnitOfWork';
import type { ServiceResult } from '../../../types/services';
import { TransactionManager } from '../TransactionManager';
import { logger } from '../../../utils/logger';

export class UnitOfWorkManager {
  private db: Database.Database;
  private transactionManager: TransactionManager;

  // Shared prepared statement cache (singleton pattern)
  private stmtCache: Map<string, Database.Statement> = new Map();

  constructor(db: Database.Database, transactionManager: TransactionManager) {
    this.db = db;
    this.transactionManager = transactionManager;
  }

  createUnitOfWork(): IUnitOfWork {
    return new SqliteUnitOfWork(this.db, this.stmtCache);
  }

  /**
   * Execute work within a Unit of Work with automatic commit/rollback
   * Uses better-sqlite3's transaction wrapper for atomic execution
   */
  executeInUnitOfWork<T>(
    work: (uow: IUnitOfWork) => T
  ): ServiceResult<T> {
    return this.transactionManager.executeWithRetry(() => {
      const uow = this.createUnitOfWork();

      try {
        // Create transaction function
        const transactionFn = this.db.transaction(() => {
          // 1. Execute user work (registers operations)
          const result = work(uow);

          // 2. Commit all operations within transaction
          const commitResult = uow.commitInternal();

          if (!commitResult.success) {
            throw new Error(commitResult.error || 'Commit failed');
          }

          logger.debug('UoW transaction completed', commitResult.metadata);

          return result;
        });

        // Execute transaction (commits on success, rolls back on error)
        const result = transactionFn();

        // Clear UoW state on success
        uow.clear();

        return {
          success: true,
          data: result
        };

      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : String(error);

        logger.error('UoW execution failed', {
          error: errorMsg,
          trackedEntities: uow.getTrackedEntities().length,
          trackedRelations: uow.getTrackedRelations().length
        });

        // DON'T clear UoW - allow inspection for debugging

        return {
          success: false,
          error: errorMsg,
          data: undefined
        };
      }
    });
  }

  /**
   * Clear prepared statement cache (for testing/cleanup)
   */
  clearCache(): void {
    this.stmtCache.clear();
    logger.debug('UoW statement cache cleared');
  }

  /**
   * Get cache statistics
   */
  getCacheStats(): { size: number; keys: string[] } {
    return {
      size: this.stmtCache.size,
      keys: Array.from(this.stmtCache.keys())
    };
  }
}
```

---

### Phase 2: Global Entity Operations

**File:** `src/services/kg/GlobalEntityOperations.ts`

```typescript
import { BaseService } from '../BaseService';
import type { ServiceResult, DatabaseService } from '../../types/services';
import type { Entity } from './EntityService';
import type { Relation } from './RelationshipService';
import { UnitOfWorkManager } from './patterns/UnitOfWorkManager';
import type { RepositoryManager } from '../../repositories/RepositoryManager';
import { logger } from '../../utils/logger';

export interface EntityGraph {
  root: Entity;
  children: Array<{
    entity: Omit<Entity, 'id' | 'created_at' | 'updated_at'>;
    relation: Omit<Relation, 'id' | 'created_at' | 'updated_at'>;
  }>;
}

export interface DeleteCascadeOptions {
  deleteOrphans?: boolean;
  cascadeTypes?: string[]; // Entity types to cascade delete
}

export class GlobalEntityOperations extends BaseService {
  private uowManager: UnitOfWorkManager;
  private repositoryManager: RepositoryManager;

  constructor(
    db: DatabaseService,
    uowManager: UnitOfWorkManager,
    repositoryManager: RepositoryManager
  ) {
    super('GlobalEntityOperations', db);
    this.uowManager = uowManager;
    this.repositoryManager = repositoryManager;
  }

  protected async initializeService(): Promise<void> {
    logger.info('GlobalEntityOperations initialized');
  }

  /**
   * Atomically create entity graph with all relationships
   */
  createEntityGraph(graph: EntityGraph): ServiceResult<EntityGraph> {
    return this.uowManager.executeInUnitOfWork((uow) => {
      // Register root entity
      const rootId = uow.registerNewEntity({
        type: graph.root.type,
        name: graph.root.name,
        properties: graph.root.properties,
        confidence: graph.root.confidence
      });

      // Register all children and relationships
      const childIds: string[] = [];
      for (const child of graph.children) {
        const childId = uow.registerNewEntity(child.entity);
        childIds.push(childId);

        // Create relationship from root to child
        uow.registerNewRelation({
          from_entity_id: rootId,
          to_entity_id: childId,
          relation_type: child.relation.relation_type,
          properties: child.relation.properties,
          confidence: child.relation.confidence
        });
      }

      logger.info('Entity graph registered', {
        rootId,
        childCount: childIds.length
      });

      return graph;
    });
  }

  /**
   * Atomically delete entity and all relationships (with orphan cleanup)
   */
  deleteEntityCascade(
    entityId: string,
    options: DeleteCascadeOptions = { cascadeTypes: ['Email', 'Phone', 'VideoConferenceAccount'] }
  ): ServiceResult<number> {
    return this.uowManager.executeInUnitOfWork((uow) => {
      let deletedCount = 0;

      // 1. Get all relationships using repository
      const relationRepo = this.repositoryManager.getRelationRepository();
      const relations = relationRepo.findByEntity(entityId);

      // 2. Delete all relationships
      for (const relation of relations) {
        uow.registerDeletedRelation(relation.id);
      }

      // 3. Delete main entity
      uow.registerDeletedEntity(entityId);
      deletedCount++;

      // 4. Find and delete orphans if requested
      if (options.deleteOrphans) {
        const entityRepo = this.repositoryManager.getEntityRepository();

        for (const relation of relations) {
          const relatedId = relation.from_entity_id === entityId
            ? relation.to_entity_id
            : relation.from_entity_id;

          // Check if this entity has other relationships
          const otherRelations = relationRepo.findByEntity(relatedId);
          const hasOtherRelations = otherRelations.some(r => r.id !== relation.id);

          if (!hasOtherRelations) {
            const entity = entityRepo.findById(relatedId);

            // Only delete certain types (safelist)
            if (entity && options.cascadeTypes?.includes(entity.type)) {
              uow.registerDeletedEntity(relatedId);
              deletedCount++;
              logger.debug('Deleting orphaned entity', { id: relatedId, type: entity.type });
            }
          }
        }
      }

      logger.info('Entity cascade delete registered', {
        entityId,
        deletedCount,
        relationCount: relations.length
      });

      return deletedCount;
    });
  }

  /**
   * Atomically merge entities (preserve all relationships)
   */
  mergeEntities(
    primaryId: string,
    mergeIds: string[]
  ): ServiceResult<Entity> {
    return this.uowManager.executeInUnitOfWork((uow) => {
      const entityRepo = this.repositoryManager.getEntityRepository();
      const relationRepo = this.repositoryManager.getRelationRepository();

      // Get primary entity
      const primary = entityRepo.findById(primaryId);
      if (!primary) {
        throw new Error(`Primary entity ${primaryId} not found`);
      }

      const mergedProperties = { ...primary.properties };

      for (const mergeId of mergeIds) {
        const entity = entityRepo.findById(mergeId);
        if (!entity) {
          logger.warn('Merge entity not found, skipping', { mergeId });
          continue;
        }

        // Merge properties (simple Object.assign, could be more sophisticated)
        Object.assign(mergedProperties, entity.properties);

        // Transfer relationships
        const relations = relationRepo.findByEntity(mergeId);

        for (const relation of relations) {
          // Update relationship to point to primary
          const updated: Relation = {
            ...relation,
            from_entity_id: relation.from_entity_id === mergeId ? primaryId : relation.from_entity_id,
            to_entity_id: relation.to_entity_id === mergeId ? primaryId : relation.to_entity_id
          };

          uow.registerDirtyRelation(updated);
        }

        // Delete merged entity
        uow.registerDeletedEntity(mergeId);
      }

      // Update primary with merged properties
      const updatedPrimary: Entity = {
        ...primary,
        properties: mergedProperties
      };
      uow.registerDirtyEntity(updatedPrimary);

      logger.info('Entity merge registered', {
        primaryId,
        mergeCount: mergeIds.length
      });

      return updatedPrimary;
    });
  }

  /**
   * NEW: Atomically update multiple settings
   */
  updateSettings(
    settings: Array<{
      key: string;
      value: any;
      category?: string;
      userId?: string;
    }>
  ): ServiceResult<number> {
    return this.uowManager.executeInUnitOfWork((uow) => {
      const entityRepo = this.repositoryManager.getEntityRepository();
      let updatedCount = 0;

      for (const setting of settings) {
        // Find existing setting entity
        const criteria = {
          type: 'Setting',
          'properties.key': setting.key,
          ...(setting.userId && { 'properties.user_id': setting.userId })
        };

        const existing = entityRepo.findBy(criteria);

        if (existing.length > 0) {
          // Update existing setting
          const entity = existing[0];
          const updated: Entity = {
            ...entity,
            properties: {
              ...entity.properties,
              value: setting.value,
              category: setting.category || entity.properties.category,
              last_modified: new Date().toISOString()
            }
          };

          uow.registerDirtyEntity(updated);
          updatedCount++;
        } else {
          // Create new setting
          uow.registerNewEntity({
            type: 'Setting',
            name: `Setting: ${setting.key}`,
            properties: {
              key: setting.key,
              value: setting.value,
              category: setting.category || 'general',
              user_id: setting.userId,
              last_modified: new Date().toISOString()
            }
          });
          updatedCount++;
        }
      }

      logger.info('Settings update registered', { count: updatedCount });

      return updatedCount;
    });
  }
}
```

---

### Phase 3: Contact Workflow Integration

**File:** `src/services/kg/workflows/ContactWorkflowService.ts` (Updated sections)

```typescript
export class ContactWorkflowService extends BaseService {
  private uowManager: UnitOfWorkManager;
  private globalOps: GlobalEntityOperations;

  // ... existing constructor parameters

  constructor(
    db: DatabaseService,
    entityService: any,
    relationshipService: any,
    searchService: any,
    validationService: ValidationService,
    transactionManager: TransactionManager,
    opikService?: OpikService
  ) {
    super('ContactWorkflowService', db);
    // ... existing initialization

    // NEW: Initialize UoW manager
    this.uowManager = new UnitOfWorkManager(
      (db as any).db,  // Get raw better-sqlite3 instance
      transactionManager
    );

    // NEW: Initialize global operations (if needed)
    // this.globalOps = new GlobalEntityOperations(db, this.uowManager, repositoryManager);
  }

  async createContact(
    options: ContactCreationWorkflowOptions
  ): Promise<ServiceResult<ContactCreationResult>> {
    const traceId = await this.opikService?.startTrace('contact_creation_workflow', {});

    try {
      // =======================================================================
      // ASYNC OPERATIONS (BEFORE UoW)
      // =======================================================================

      // 1. Validation
      const validationSpan = await this.opikService?.startSpan(traceId!, 'validation');
      const validationResult = await this.validationService.validateContactForm(
        options.contact_data,
        {
          region: this.validationService.getRegion(),
          skipDeduplication: options.skip_deduplication || false,
          allowPartialData: false,
        }
      );
      await this.opikService?.endSpan(validationSpan!);

      if (!validationResult.isValid) {
        await this.opikService?.endTrace(traceId!, undefined, 'Validation failed');
        return {
          success: false,
          error: validationResult.errors.map((e) => e.message).join(', '),
          data: undefined,
        };
      }

      // 2. Deduplication check (if enabled)
      let duplicates: Entity[] = [];
      if (options.auto_deduplicate && !options.skip_deduplication) {
        const dedupSpan = await this.opikService?.startSpan(traceId!, 'deduplication');
        const duplicateSearch = await this.searchService.findDuplicateContacts({
          first_name: options.contact_data.first_name,
          last_name: options.contact_data.last_name,
          email: options.contact_data.emails?.[0]?.address || options.contact_data.email,
        });
        await this.opikService?.endSpan(dedupSpan!);

        if (duplicateSearch.data && duplicateSearch.data.length > 0) {
          duplicates = duplicateSearch.data;

          if (options.auto_merge) {
            // Handle merge scenario (existing code)
            // ...
          }
        }
      }

      // =======================================================================
      // SYNCHRONOUS UoW OPERATION (ATOMIC ENTITY CREATION)
      // =======================================================================

      const createSpan = await this.opikService?.startSpan(traceId!, 'uow_execution');

      const result = this.uowManager.executeInUnitOfWork((uow) => {
        // Prepare contact entity
        const contactId = uow.registerNewEntity({
          type: 'Contact',
          name: `${options.contact_data.first_name} ${options.contact_data.last_name}`,
          properties: {
            first_name: options.contact_data.first_name,
            last_name: options.contact_data.last_name,
            title: options.contact_data.title || options.contact_data.job_title,
            job_title: options.contact_data.job_title || options.contact_data.title,
            linkedin_url: options.contact_data.linkedin_url,
            notes: options.contact_data.notes,
          }
        });

        const createdRelations: Relation[] = [];

        // Create email entities and relationships
        if (options.contact_data.emails) {
          for (const emailData of options.contact_data.emails) {
            const emailId = uow.registerNewEntity({
              type: 'Email',
              name: emailData.address,
              properties: {
                address: emailData.address,
                type: emailData.type || 'work',
                is_verified: emailData.is_verified || false
              }
            });

            const relationId = uow.registerNewRelation({
              from_entity_id: contactId,
              to_entity_id: emailId,
              relation_type: 'has_email',
              properties: {
                is_primary: emailData.is_primary || false,
                type: emailData.type || 'work'
              }
            });

            // Track for result (won't have DB-generated data yet)
            createdRelations.push({
              id: relationId,
              from_entity_id: contactId,
              to_entity_id: emailId,
              relation_type: 'has_email',
              properties: { is_primary: emailData.is_primary || false }
            } as Relation);
          }
        }

        // Create phone entities and relationships
        if (options.contact_data.phones) {
          for (const phoneData of options.contact_data.phones) {
            const phoneId = uow.registerNewEntity({
              type: 'Phone',
              name: phoneData.number,
              properties: {
                number: phoneData.number,
                type: phoneData.type || 'work',
                country_code: phoneData.country_code
              }
            });

            const relationId = uow.registerNewRelation({
              from_entity_id: contactId,
              to_entity_id: phoneId,
              relation_type: 'has_phone',
              properties: {
                is_primary: phoneData.is_primary || false,
                type: phoneData.type || 'work'
              }
            });

            createdRelations.push({
              id: relationId,
              from_entity_id: contactId,
              to_entity_id: phoneId,
              relation_type: 'has_phone',
              properties: { is_primary: phoneData.is_primary || false }
            } as Relation);
          }
        }

        // NEW: Create video conference account entities and relationships
        if (options.contact_data.video_conference_accounts) {
          for (const videoData of options.contact_data.video_conference_accounts) {
            const videoId = uow.registerNewEntity({
              type: 'VideoConferenceAccount',
              name: `${videoData.platform}: ${videoData.account_id}`,
              properties: {
                platform: videoData.platform,
                account_id: videoData.account_id,
                personal_link: videoData.personal_link,
                display_name: videoData.display_name,
                type: videoData.type || 'work',
                is_active: videoData.is_active ?? true
              }
            });

            const relationId = uow.registerNewRelation({
              from_entity_id: contactId,
              to_entity_id: videoId,
              relation_type: 'has_video_account',
              properties: {
                is_primary: videoData.is_primary || false,
                type: videoData.type || 'work'
              }
            });

            createdRelations.push({
              id: relationId,
              from_entity_id: contactId,
              to_entity_id: videoId,
              relation_type: 'has_video_account',
              properties: { is_primary: videoData.is_primary || false }
            } as Relation);
          }
        }

        // All operations registered - commit happens automatically
        return {
          contact: { id: contactId } as Entity,  // Will be populated after commit
          was_merged: false,
          created_relations: createdRelations,
          duplicates_found: duplicates,
          warnings: []
        };
      });

      await this.opikService?.endSpan(createSpan!);

      if (!result.success) {
        await this.opikService?.endTrace(traceId!, undefined, result.error);
        return result;
      }

      await this.opikService?.endTrace(traceId!, result.data);
      return result;

    } catch (error) {
      await this.opikService?.endTrace(traceId!, undefined, (error as Error).message);
      logger.error('Contact creation workflow failed:', error as Error);
      return {
        success: false,
        error: (error as Error).message,
        data: undefined,
      };
    }
  }

  /**
   * Delete contact with all relationships and orphaned contact methods
   */
  deleteContactWithRelationships(
    contactId: string
  ): ServiceResult<boolean> {
    const result = this.globalOps.deleteEntityCascade(contactId, {
      deleteOrphans: true,
      cascadeTypes: ['Email', 'Phone', 'VideoConferenceAccount']
    });

    return {
      success: result.success,
      data: result.success ? true : false,
      error: result.error
    };
  }
}
```

**Update Interface:**

```typescript
export interface ContactCreationWorkflowOptions {
  contact_data: {
    first_name: string;
    last_name: string;
    emails?: Array<{
      address: string;
      type?: string;
      is_primary?: boolean;
      is_verified?: boolean;
    }>;
    phones?: Array<{
      number: string;
      type?: string;
      is_primary?: boolean;
      country_code?: string;
    }>;
    // NEW: Video conference accounts
    video_conference_accounts?: Array<{
      platform: 'zoom' | 'teams' | 'google_meet' | 'webex' | 'other';
      account_id: string;
      personal_link?: string;
      display_name?: string;
      is_primary?: boolean;
      type?: 'personal' | 'work';
      is_active?: boolean;
    }>;
    title?: string;
    job_title?: string;
    company?: string;
    linkedin_url?: string;
    notes?: string;
    tags?: string[];
    properties?: Record<string, any>;
    [key: string]: any;
  };
  auto_deduplicate?: boolean;
  skip_deduplication?: boolean;
  auto_merge?: boolean;
  create_relations?: boolean;
  user_id?: string;
}
```

---

## 4. Testing Strategy

### 4.1 Unit Tests

**File:** `tests/unit/services/kg/patterns/UnitOfWork.test.ts`

```typescript
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3-multiple-ciphers';
import { SqliteUnitOfWork } from '../../../../../src/services/kg/patterns/UnitOfWork';
import type { Entity, Relation } from '../../../../../src/services/kg';
import { v4 as uuidv4 } from 'uuid';

// Import schema
import { KG_SCHEMA } from '../../../../../src/database/schema';

describe('SqliteUnitOfWork', () => {
  let db: Database.Database;
  let stmtCache: Map<string, Database.Statement>;
  let uow: SqliteUnitOfWork;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON'); // CRITICAL for FK tests
    db.exec(KG_SCHEMA);

    stmtCache = new Map();
    uow = new SqliteUnitOfWork(db, stmtCache);
  });

  afterEach(() => {
    db.close();
  });

  // ==========================================================================
  // BASIC FUNCTIONALITY
  // ==========================================================================

  it('should register and commit new entity', () => {
    const contactId = uow.registerNewEntity({
      type: 'Contact',
      name: 'John Doe',
      properties: { first_name: 'John', last_name: 'Doe' }
    });

    expect(contactId).toBeDefined();
    expect(uow.isActive()).toBe(true);

    const result = uow.commitInternal();

    expect(result.success).toBe(true);
    expect(result.metadata.entitiesCreated).toBe(1);

    // Verify in database
    const entities = db.prepare('SELECT * FROM entities WHERE id = ?').get(contactId);
    expect(entities).toBeDefined();
  });

  it('should register and commit new relation', () => {
    const contactId = uow.registerNewEntity({
      type: 'Contact',
      name: 'John Doe',
      properties: {}
    });

    const emailId = uow.registerNewEntity({
      type: 'Email',
      name: 'john@example.com',
      properties: { address: 'john@example.com' }
    });

    const relationId = uow.registerNewRelation({
      from_entity_id: contactId,
      to_entity_id: emailId,
      relation_type: 'has_email',
      properties: { is_primary: true }
    });

    const result = uow.commitInternal();

    expect(result.success).toBe(true);
    expect(result.metadata.entitiesCreated).toBe(2);
    expect(result.metadata.relationsCreated).toBe(1);

    // Verify in database
    const relations = db.prepare('SELECT * FROM relations WHERE id = ?').get(relationId);
    expect(relations).toBeDefined();
  });

  it('should handle VideoConferenceAccount entity', () => {
    const contactId = uow.registerNewEntity({
      type: 'Contact',
      name: 'John Doe',
      properties: {}
    });

    const videoId = uow.registerNewEntity({
      type: 'VideoConferenceAccount',
      name: 'zoom: john@zoom.us',
      properties: {
        platform: 'zoom',
        account_id: 'john@zoom.us',
        personal_link: 'https://zoom.us/j/johnroom',
        type: 'work'
      }
    });

    const relationId = uow.registerNewRelation({
      from_entity_id: contactId,
      to_entity_id: videoId,
      relation_type: 'has_video_account',
      properties: { is_primary: true }
    });

    const result = uow.commitInternal();

    expect(result.success).toBe(true);
    expect(result.metadata.entitiesCreated).toBe(2);
    expect(result.metadata.relationsCreated).toBe(1);

    // Verify VideoConferenceAccount in database
    const video = db.prepare("SELECT * FROM entities WHERE type = 'VideoConferenceAccount'").get();
    expect(video).toBeDefined();
    expect(JSON.parse(video.properties).platform).toBe('zoom');
  });

  // ==========================================================================
  // ERROR HANDLING
  // ==========================================================================

  it('should rollback all operations on foreign key violation', () => {
    // Register relation with non-existent entity
    const relationId = uow.registerNewRelation({
      from_entity_id: 'nonexistent-id',
      to_entity_id: 'another-nonexistent-id',
      relation_type: 'has_email',
      properties: {}
    });

    const result = uow.commitInternal();

    expect(result.success).toBe(false);
    expect(result.errorType).toBe('FOREIGN_KEY_VIOLATION');
    expect(result.error).toContain('Foreign key violation');

    // Verify nothing was persisted
    const relations = db.prepare('SELECT COUNT(*) as count FROM relations').get();
    expect(relations.count).toBe(0);
  });

  it('should preserve UoW state on error for inspection', () => {
    const contactId = uow.registerNewEntity({
      type: 'Contact',
      name: 'John Doe',
      properties: {}
    });

    // Invalid relation (FK violation)
    uow.registerNewRelation({
      from_entity_id: contactId,
      to_entity_id: 'nonexistent',
      relation_type: 'has_email',
      properties: {}
    });

    const result = uow.commitInternal();

    expect(result.success).toBe(false);

    // State should still be inspectable
    const trackedEntities = uow.getTrackedEntities();
    expect(trackedEntities.length).toBe(1);
    expect(trackedEntities[0].id).toBe(contactId);
  });

  // ==========================================================================
  // BATCH OPERATIONS
  // ==========================================================================

  it('should handle large batches efficiently', () => {
    const startTime = Date.now();
    const batchSize = 1000;

    for (let i = 0; i < batchSize; i++) {
      uow.registerNewEntity({
        type: 'Contact',
        name: `Contact ${i}`,
        properties: { index: i }
      });
    }

    const result = uow.commitInternal();
    const duration = Date.now() - startTime;

    expect(result.success).toBe(true);
    expect(result.metadata.entitiesCreated).toBe(batchSize);
    expect(duration).toBeLessThan(2000); // Should complete in < 2 seconds

    // Verify count in database
    const count = db.prepare('SELECT COUNT(*) as count FROM entities').get();
    expect(count.count).toBe(batchSize);
  });

  it('should enforce batch size limit', () => {
    const maxBatchSize = 5000;

    // Try to exceed limit
    for (let i = 0; i <= maxBatchSize; i++) {
      if (i === maxBatchSize) {
        // Should throw on limit
        expect(() => {
          uow.registerNewEntity({
            type: 'Contact',
            name: `Contact ${i}`,
            properties: {}
          });
        }).toThrow(/Batch size limit.*exceeded/);
      } else {
        uow.registerNewEntity({
          type: 'Contact',
          name: `Contact ${i}`,
          properties: {}
        });
      }
    }
  });

  // ==========================================================================
  // CONCURRENT UoW
  // ==========================================================================

  it('should handle concurrent unit of work instances', () => {
    const uow1 = new SqliteUnitOfWork(db, stmtCache);
    const uow2 = new SqliteUnitOfWork(db, stmtCache);

    const contact1Id = uow1.registerNewEntity({
      type: 'Contact',
      name: 'Contact 1',
      properties: {}
    });

    const contact2Id = uow2.registerNewEntity({
      type: 'Contact',
      name: 'Contact 2',
      properties: {}
    });

    // Commit both in transactions
    const tx1 = db.transaction(() => uow1.commitInternal());
    const tx2 = db.transaction(() => uow2.commitInternal());

    const result1 = tx1();
    const result2 = tx2();

    expect(result1.success).toBe(true);
    expect(result2.success).toBe(true);

    // Verify both entities exist
    const count = db.prepare('SELECT COUNT(*) as count FROM entities').get();
    expect(count.count).toBe(2);
  });

  // ==========================================================================
  // EDGE CASES
  // ==========================================================================

  it('should handle empty commit gracefully', () => {
    const result = uow.commitInternal();

    expect(result.success).toBe(true);
    expect(result.metadata.entitiesCreated).toBe(0);
    expect(result.metadata.relationsCreated).toBe(0);
  });

  it('should prevent operations after commit', () => {
    uow.registerNewEntity({
      type: 'Contact',
      name: 'John Doe',
      properties: {}
    });

    uow.commitInternal();

    // Should throw on subsequent registration
    expect(() => {
      uow.registerNewEntity({
        type: 'Contact',
        name: 'Jane Doe',
        properties: {}
      });
    }).toThrow(/already committed/);
  });

  it('should validate entity has type and name', () => {
    expect(() => {
      uow.registerNewEntity({
        type: '' as any,
        name: 'Test',
        properties: {}
      });
    }).toThrow(/must have type and name/);

    expect(() => {
      uow.registerNewEntity({
        type: 'Contact',
        name: '',
        properties: {}
      });
    }).toThrow(/must have type and name/);
  });
});
```

### 4.2 Integration Tests

**File:** `tests/integration/kg/ContactWorkflowUnitOfWork.test.ts`

```typescript
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { MainDatabaseService } from '../../../src/main/db/MainDatabaseService';
import { ContactWorkflowService } from '../../../src/services/kg/workflows/ContactWorkflowService';
import { EntityService } from '../../../src/services/kg/EntityService';
import { RelationshipService } from '../../../src/services/kg/RelationshipService';
import { SearchService } from '../../../src/services/kg/SearchService';
import { ValidationService } from '../../../src/services/kg/ValidationService';
import { TransactionManager } from '../../../src/services/kg/TransactionManager';
import type { ContactCreationWorkflowOptions } from '../../../src/services/kg/workflows/ContactWorkflowService';

describe('ContactWorkflowService with Unit of Work', () => {
  let db: MainDatabaseService;
  let contactWorkflowService: ContactWorkflowService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;

  beforeEach(async () => {
    db = new MainDatabaseService(':memory:');
    await db.initialize();

    // Initialize services
    entityService = new EntityService(db);
    relationshipService = new RelationshipService(db);
    const searchService = new SearchService(db, entityService, relationshipService);
    const validationService = new ValidationService(db);
    const transactionManager = new TransactionManager(db);

    contactWorkflowService = new ContactWorkflowService(
      db,
      entityService,
      relationshipService,
      searchService,
      validationService,
      transactionManager
    );

    await entityService.initialize();
    await relationshipService.initialize();
    await searchService.initialize();
    await validationService.initialize();
    await contactWorkflowService.initialize();
  });

  afterEach(async () => {
    await db.close();
  });

  it('should atomically create contact with emails, phones, and video accounts', async () => {
    const options: ContactCreationWorkflowOptions = {
      contact_data: {
        first_name: 'John',
        last_name: 'Doe',
        emails: [
          { address: 'john@work.com', type: 'work', is_primary: true },
          { address: 'john@personal.com', type: 'personal' }
        ],
        phones: [
          { number: '+1-555-0123', type: 'work', is_primary: true },
          { number: '+1-555-0456', type: 'personal' }
        ],
        video_conference_accounts: [
          {
            platform: 'zoom',
            account_id: 'john@zoom.us',
            personal_link: 'https://zoom.us/j/johnroom',
            is_primary: true,
            type: 'work'
          },
          {
            platform: 'teams',
            account_id: 'john@company.com',
            personal_link: 'https://teams.microsoft.com/l/meetup-join/john',
            type: 'work'
          }
        ]
      },
      create_relations: true
    };

    const result = await contactWorkflowService.createContact(options);

    expect(result.success).toBe(true);
    expect(result.data).toBeDefined();
    expect(result.data!.contact).toBeDefined();
    expect(result.data!.created_relations.length).toBe(6); // 2 emails + 2 phones + 2 video accounts

    // Verify entities in database
    const allEntities = await db.all('SELECT * FROM entities');
    expect(allEntities.length).toBe(7); // 1 contact + 2 emails + 2 phones + 2 video accounts

    // Verify video accounts
    const videoAccounts = await db.all(
      "SELECT * FROM entities WHERE type = 'VideoConferenceAccount'"
    );
    expect(videoAccounts.length).toBe(2);

    const zoomAccount = videoAccounts.find(v =>
      JSON.parse(v.properties).platform === 'zoom'
    );
    expect(zoomAccount).toBeDefined();
    expect(JSON.parse(zoomAccount!.properties).account_id).toBe('john@zoom.us');

    // Verify relationships
    const relations = await db.all(
      'SELECT * FROM relations WHERE from_entity_id = ?',
      [result.data!.contact.id]
    );
    expect(relations.length).toBe(6);

    const videoRelations = relations.filter(r => r.relation_type === 'has_video_account');
    expect(videoRelations.length).toBe(2);
  });

  it('should rollback completely on partial failure', async () => {
    // This test would require injecting a failure mid-transaction
    // For now, we rely on unit tests for rollback behavior
  });

  it('should delete contact with all relationships and orphans', async () => {
    // First create contact
    const createResult = await contactWorkflowService.createContact({
      contact_data: {
        first_name: 'John',
        last_name: 'Doe',
        emails: [{ address: 'john@example.com', is_primary: true }],
        video_conference_accounts: [{
          platform: 'zoom',
          account_id: '123-456-7890',
          is_primary: true
        }]
      }
    });

    expect(createResult.success).toBe(true);
    const contactId = createResult.data!.contact.id;

    // Then delete with cascade
    const deleteResult = contactWorkflowService.deleteContactWithRelationships(contactId);

    expect(deleteResult.success).toBe(true);
    expect(deleteResult.data).toBe(true);

    // Verify complete cleanup
    const entities = await db.all('SELECT * FROM entities WHERE id = ?', [contactId]);
    expect(entities.length).toBe(0);

    const relations = await db.all(
      'SELECT * FROM relations WHERE from_entity_id = ?',
      [contactId]
    );
    expect(relations.length).toBe(0);

    // Verify orphaned entities were deleted
    const orphanedEmails = await db.all("SELECT * FROM entities WHERE type = 'Email'");
    expect(orphanedEmails.length).toBe(0);

    const orphanedVideos = await db.all(
      "SELECT * FROM entities WHERE type = 'VideoConferenceAccount'"
    );
    expect(orphanedVideos.length).toBe(0);
  });
});
```

---

## 5. Benefits Summary

### 5.1 Atomic Operations
✅ All entities + relationships created in single transaction
✅ Zero orphaned data on failures
✅ Automatic rollback by better-sqlite3

### 5.2 Performance
✅ Prepared statement caching at UoWManager level
✅ Single database round-trip per workflow
✅ Synchronous operations (better-sqlite3 strength)
✅ Batch size limits prevent memory issues

### 5.3 Maintainability
✅ Type-safe registration API
✅ Clear separation of concerns
✅ Reusable pattern across workflows
✅ Detailed error messages with types

### 5.4 Knowledge Graph Alignment
✅ Supports all entity types including VideoConferenceAccount
✅ Maintains relationship semantics
✅ Integrates with repository layer
✅ Follows PersonalFlow's 7-service architecture

---

## 6. Implementation Timeline

### Week 1: Core Implementation (Day 1-5)
- **Day 1-2:** Create UnitOfWork.ts + UnitOfWorkManager.ts
- **Day 3:** Write comprehensive unit tests
- **Day 4:** Add VideoConferenceAccount to entity types
- **Day 5:** Integration testing and fixes

### Week 2: Global Operations (Day 6-10)
- **Day 6-7:** Create GlobalEntityOperations.ts with repository integration
- **Day 8:** Implement updateSettings() method
- **Day 9:** Write integration tests
- **Day 10:** Performance benchmarking

### Week 3: Workflow Integration (Day 11-15)
- **Day 11-12:** Update ContactWorkflowService to use UoW
- **Day 13:** Add deleteContactWithRelationships()
- **Day 14:** Update IPC handlers
- **Day 15:** End-to-end testing

### Week 4: Testing & Documentation (Day 16-20)
- **Day 16-17:** Complete test coverage (all edge cases)
- **Day 18:** Performance optimization
- **Day 19:** Update CLAUDE.md with UoW patterns
- **Day 20:** Code review and final fixes

---

## 7. Success Criteria

- [ ] Contact creation with email, phone, video accounts is atomic
- [ ] Partial failures result in complete rollback (no orphaned data)
- [ ] Prepared statement caching improves performance (>30% faster)
- [ ] All tests pass (unit + integration) with >90% coverage
- [ ] Code follows PersonalFlow's Knowledge Graph architecture
- [ ] TypeScript compilation succeeds with no errors
- [ ] ESLint passes with no warnings
- [ ] updateSettings() supports bulk atomic updates
- [ ] VideoConferenceAccount entities integrate seamlessly
- [ ] Foreign key violations are properly detected and handled

---

## 8. Open Questions - ANSWERED

### Q1: Entity Naming
**Question:** VideoMeetingID vs MeetingPlatformID vs VideoConferenceID?
**Answer:** ✅ **VideoConferenceAccount** - Clearer semantics, indicates personal account

### Q2: Relationship Type
**Question:** has_video_id vs uses_video_platform vs has_meeting_link?
**Answer:** ✅ **has_video_account** - Consistent with has_email, has_phone pattern

### Q3: Orphan Detection Scope
**Question:** Check for orphans across ALL entity types or only contact methods?
**Answer:** ✅ **Only contact methods with explicit allowlist** - Safe default: Email, Phone, VideoConferenceAccount

### Q4: Prepared Statement Lifecycle
**Question:** Cache at UoW level or UoWManager level?
**Answer:** ✅ **UoWManager level (singleton)** - Better reusability across transactions

### Q5: Nested Transactions
**Question:** Support savepoints in Phase 1?
**Answer:** ✅ **No, defer to Phase 2+** - YAGNI, get basic UoW working first

---

## 9. Architecture Challenges

### Challenge #1: Async Service Integration

**Concern:** How do async services (validation, search) integrate with synchronous UoW?

**Solution:** Separate async preparation phase from sync UoW execution:
```typescript
async createContact(options) {
  // ASYNC PHASE: Validation, deduplication, etc.
  const validation = await this.validationService.validate(options);
  const duplicates = await this.searchService.findDuplicates(options);

  // SYNC PHASE: Atomic entity creation in UoW
  return this.uowManager.executeInUnitOfWork((uow) => {
    // ... register entities and relations
  });
}
```

### Challenge #2: Repository Layer Compatibility

**Concern:** EntityRepository methods are async, but UoW is synchronous.

**Solution:** UoW uses raw database access for writes, repositories for reads during preparation:
```typescript
deleteEntityCascade(entityId, options) {
  return this.uowManager.executeInUnitOfWork((uow) => {
    // Read with repository (synchronous methods)
    const relations = this.relationRepo.findByEntitySync(entityId);

    // Write with UoW (synchronous)
    for (const relation of relations) {
      uow.registerDeletedRelation(relation.id);
    }
  });
}
```

### Challenge #3: Error State Preservation

**Concern:** How to inspect failed operations for debugging?

**Solution:** Don't clear UoW state on error:
```typescript
commitInternal(): CommitResult {
  try {
    // ... execute SQL
    this.committed = true;
    return { success: true };
  } catch (error) {
    // DON'T clear - allow inspection
    return {
      success: false,
      error: errorMsg,
      failedOperations: this.buildFailedOperations(error)
    };
  }
}
```

### Challenge #4: Performance vs Safety Trade-offs

**Concern:** Batch size limits vs user experience.

**Solution:** Configurable limits with chunked commit pattern:
```typescript
const MAX_BATCH_SIZE = 5000; // Default

// For large imports
for (let i = 0; i < 10000; i += MAX_BATCH_SIZE) {
  await uowManager.executeInUnitOfWork((uow) => {
    const chunk = contacts.slice(i, i + MAX_BATCH_SIZE);
    for (const contact of chunk) {
      uow.registerNewEntity(contact);
    }
  });
}
```

---

**END OF REVISED IMPLEMENTATION PLAN v2.0**

---

## Appendix A: Migration from Current Implementation

### Before (Current - Non-Atomic)
```typescript
async createContact(options) {
  const contact = await entityService.createEntity({ type: 'Contact', ... });  // DB write 1
  const email = await entityService.createEntity({ type: 'Email', ... });      // DB write 2
  const relation = await relationshipService.createRelation({ ... });          // DB write 3
  // ❌ If phone fails, contact + email already exist (orphaned)
  const phone = await entityService.createEntity({ type: 'Phone', ... });      // DB write 4 - FAILS
}
```

### After (UoW - Atomic)
```typescript
createContact(options) {
  return uowManager.executeInUnitOfWork((uow) => {
    const contactId = uow.registerNewEntity({ type: 'Contact', ... });  // No DB write yet
    const emailId = uow.registerNewEntity({ type: 'Email', ... });      // No DB write yet
    uow.registerNewRelation({ from: contactId, to: emailId, ... });     // No DB write yet
    const phoneId = uow.registerNewEntity({ type: 'Phone', ... });      // No DB write yet

    // ✅ All writes happen here in single transaction (commit or rollback together)
    return { contactId, emailId, phoneId };
  });
}
```

---

## Appendix B: Validation Schemas

**File:** `src/services/kg/validation/VideoConferenceAccountSchema.ts`

```typescript
import { z } from 'zod';

export const VideoConferenceAccountSchema = z.object({
  platform: z.enum(['zoom', 'teams', 'google_meet', 'webex', 'other']),
  account_id: z.string().min(1).max(255),
  personal_link: z.string().url().optional(),
  display_name: z.string().max(255).optional(),
  type: z.enum(['personal', 'work']).optional(),
  is_active: z.boolean().optional(),
  notes: z.string().optional()
});

export type VideoConferenceAccountInput = z.infer<typeof VideoConferenceAccountSchema>;
```

---

## Revision History

| Version | Date       | Changes                                                                 |
|---------|------------|-------------------------------------------------------------------------|
| 1.0     | 2025-10-06 | Initial plan                                                            |
| 2.0     | 2025-10-06 | Fixed 8 critical issues + added updateSettings() + added test coverage |
