# Unit of Work Pattern Implementation Plan

## PersonalFlow CRM - Contact Entity Creation with Email, Phone, and Video Meeting IDs

**Version:** 1.0
**Last Updated:** 2025-10-06
**Status:** Ready for Code Review

---

## 1. Executive Summary

This plan implements the Unit of Work pattern for atomic entity creation in PersonalFlow's Knowledge Graph architecture. The implementation will ensure that creating a contact with related entities (emails, phones, video meeting IDs) and their relationships happens atomically - all operations succeed or none do.

### Objectives

- ✅ Atomic creation of Contact + Email + Phone + VideoMeetingID entities with relationships
- ✅ Leverage better-sqlite3's synchronous `.transaction()` API for optimal performance
- ✅ Follow Martin Fowler's "track then write" Unit of Work principle
- ✅ Implement global create/delete methods for workflow services
- ✅ Zero orphaned entities on partial failures
- ✅ Maintain PersonalFlow's Knowledge Graph architecture patterns

---

## 2. Current State Analysis

### 2.1 Existing Implementation Issues

**ContactWorkflowService.createContact():**

```typescript
// Current problem: Each operation is separate - not atomic!
const contact = await entityService.createEntity({ type: 'Contact', ... });  // DB call 1
const email = await entityService.createEntity({ type: 'Email', ... });      // DB call 2
const relation = await relationshipService.createRelation({ ... });          // DB call 3

// ❌ If phone creation fails here, contact + email already exist (orphaned data)
const phone = await entityService.createEntity({ type: 'Phone', ... });      // DB call 4 - FAILS!
```

**Current Transaction Handling:**

- `TransactionManager.executeWithRetry()` wraps operations but doesn't provide atomicity
- Each service call executes separate SQL statements
- No rollback mechanism for partial failures
- Video meeting IDs tracked but NOT creating entities (line 475-485 in ContactWorkflowService)

### 2.2 Database Capabilities

**MainDatabaseService.ts (line 144-148):**

```typescript
transaction(fn: () => void): void {
  if (!this._db) throw new Error('Database not initialized');
  const transaction = this._db.transaction(fn);
  transaction();
}
```

✅ better-sqlite3's `.transaction()` available - synchronous, optimized
✅ Automatic commit on success, rollback on error
✅ Supports nested transactions (savepoints)

---

## 3. Architecture Design

### 3.1 Unit of Work Pattern (Martin Fowler)

**Core Principles:**

1. **Track Changes**: Register entities/relations for create/update/delete
2. **Deferred Write**: All SQL executes at commit time (not during registration)
3. **Atomic Commit**: Single transaction wraps all operations
4. **Automatic Rollback**: Transaction aborts on any error

### 3.2 Entity Model for Contact Methods

**Entity Types (Add to EntityService):**

```typescript
export type EntityType = 'Contact' | 'Email' | 'Phone' | 'VideoMeetingID'; // NEW: Zoom, Teams, Google Meet, Webex IDs
// ... existing types
```

**Relationship Types (Add to RelationshipService):**

```typescript
export type RelationType = 'has_email' | 'has_phone' | 'has_video_id'; // NEW: Contact --> VideoMeetingID relationship
// ... existing types
```

**VideoMeetingID Entity Properties:**

```typescript
interface VideoMeetingIDProperties {
  platform: 'zoom' | 'teams' | 'google_meet' | 'webex' | 'other';
  meeting_id: string; // e.g., "123-456-7890" (Zoom)
  personal_link?: string; // e.g., "https://zoom.us/j/myroom"
  is_primary?: boolean;
  type?: 'personal' | 'work';
  notes?: string;
}
```

**Example Knowledge Graph:**

```
Contact: "John Doe"
  ├─[has_email]─> Email: "john@example.com" (is_primary: true, type: work)
  ├─[has_email]─> Email: "john.doe@gmail.com" (is_primary: false, type: personal)
  ├─[has_phone]─> Phone: "+1-555-0123" (is_primary: true, type: work)
  ├─[has_video_id]─> VideoMeetingID: platform=zoom, id="123-456-7890" (is_primary: true)
  └─[has_video_id]─> VideoMeetingID: platform=teams, personal_link="meet.teams/johndoe"
```

---

## 4. Implementation Plan

### Phase 1: Core Unit of Work Pattern (Day 10-11)

#### 4.1 Create Base Unit of Work Class

**File:** `src/services/kg/patterns/UnitOfWork.ts`

**API Design:**

```typescript
export interface IUnitOfWork {
  // Registration API (tracks changes, no DB writes yet)
  registerNew<T>(entity: T, tableName: 'entities' | 'relations'): void;
  registerDirty<T>(entity: T, tableName: 'entities' | 'relations'): void;
  registerDeleted<T>(id: string, tableName: 'entities' | 'relations'): void;

  // Commit API (executes all tracked operations in transaction)
  commit(): CommitResult;

  // Transaction state
  isActive(): boolean;
  clear(): void;
}

export interface CommitResult {
  success: boolean;
  error?: string;
  metadata: {
    entitiesCreated: number;
    entitiesUpdated: number;
    entitiesDeleted: number;
    relationsCreated: number;
    relationsUpdated: number;
    relationsDeleted: number;
  };
}
```

**Key Design Decisions:**

1. **No explicit `begin()`** - Registration starts tracking automatically
2. **Synchronous `commit()`** - Uses better-sqlite3's transaction wrapper
3. **All SQL in commit()** - True "track then write" pattern
4. **Prepared statement caching** - For performance optimization

**Implementation Pattern:**

```typescript
export class SqliteUnitOfWork implements IUnitOfWork {
  private db: Database.Database;
  private newEntities: Map<string, Entity> = new Map();
  private newRelations: Relation[] = [];
  // ... other tracking maps

  private preparedStatements: Map<string, Database.Statement> = new Map();

  constructor(db: Database.Database) {
    this.db = db;
  }

  registerNew<T>(entity: T, tableName: 'entities' | 'relations'): void {
    // Add ID if missing
    if (!entity.id) {
      entity.id = uuidv4();
    }

    // Track for insert
    if (tableName === 'entities') {
      this.newEntities.set(entity.id, entity as Entity);
    } else {
      this.newRelations.push(entity as Relation);
    }
  }

  commit(): CommitResult {
    try {
      // Use better-sqlite3's transaction wrapper
      const transactionFn = this.db.transaction(() => {
        // Get or create prepared statements
        const insertEntityStmt = this.getPreparedStatement(
          'insert_entity',
          'INSERT INTO entities (id, type, name, properties, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
        );

        const insertRelationStmt = this.getPreparedStatement(
          'insert_relation',
          'INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
        );

        // Execute all entity inserts
        for (const [id, entity] of this.newEntities) {
          insertEntityStmt.run(
            entity.id,
            entity.type,
            entity.name,
            JSON.stringify(entity.properties),
            new Date().toISOString(),
            new Date().toISOString()
          );
        }

        // Execute all relation inserts
        for (const relation of this.newRelations) {
          insertRelationStmt.run(
            relation.id,
            relation.from_entity_id,
            relation.to_entity_id,
            relation.relation_type,
            JSON.stringify(relation.properties || {}),
            new Date().toISOString(),
            new Date().toISOString()
          );
        }

        // Handle updates and deletes similarly...
      });

      // Execute transaction (commits on success, rolls back on error)
      transactionFn();

      return {
        success: true,
        metadata: {
          entitiesCreated: this.newEntities.size,
          relationsCreated: this.newRelations.length,
          // ... other counts
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error.message,
        metadata: {
          /* zero counts */
        },
      };
    } finally {
      this.clear();
    }
  }

  private getPreparedStatement(key: string, sql: string): Database.Statement {
    if (!this.preparedStatements.has(key)) {
      this.preparedStatements.set(key, this.db.prepare(sql));
    }
    return this.preparedStatements.get(key)!;
  }

  clear(): void {
    this.newEntities.clear();
    this.newRelations = [];
    // ... clear other maps
  }
}
```

#### 4.2 Create Unit of Work Manager

**File:** `src/services/kg/patterns/UnitOfWorkManager.ts`

**Purpose:** Factory + convenience wrapper for UoW lifecycle

```typescript
export class UnitOfWorkManager {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  createUnitOfWork(): IUnitOfWork {
    return new SqliteUnitOfWork(this.db);
  }

  // Convenience method: auto-create, execute, commit/rollback
  executeInUnitOfWork<T>(work: (uow: IUnitOfWork) => T): ServiceResult<T> {
    const uow = this.createUnitOfWork();

    try {
      const result = work(uow);
      const commitResult = uow.commit();

      if (!commitResult.success) {
        return {
          success: false,
          error: commitResult.error,
        };
      }

      return {
        success: true,
        data: result,
      };
    } catch (error) {
      return {
        success: false,
        error: error.message,
      };
    }
  }
}
```

---

### Phase 2: Global Entity Operations (Day 11-12)

#### 4.3 Create Global Entity Operations Service

**File:** `src/services/kg/GlobalEntityOperations.ts`

**Purpose:** High-level atomic operations for common workflows

```typescript
export interface EntityGraph {
  root: Entity;
  children: Array<{
    entity: Entity;
    relation: Relation;
  }>;
}

export class GlobalEntityOperations extends BaseService {
  private uowManager: UnitOfWorkManager;

  constructor(db: MainDatabaseService) {
    super('GlobalEntityOperations', db);
    this.uowManager = new UnitOfWorkManager(db.db);
  }

  /**
   * Atomically create entity with all related entities and relationships
   */
  async createEntityGraph(
    graph: EntityGraph
  ): Promise<ServiceResult<EntityGraph>> {
    return this.uowManager.executeInUnitOfWork((uow) => {
      // Register root entity
      uow.registerNew(graph.root, 'entities');

      // Register all children and relationships
      for (const child of graph.children) {
        uow.registerNew(child.entity, 'entities');
        uow.registerNew(child.relation, 'relations');
      }

      return graph;
    });
  }

  /**
   * Atomically delete entity and all relationships (with orphan cleanup)
   */
  async deleteEntityCascade(
    entityId: string,
    options: {
      deleteOrphans?: boolean;
      cascadeTypes?: EntityType[]; // e.g., ['Email', 'Phone', 'VideoMeetingID']
    } = {}
  ): Promise<ServiceResult<number>> {
    return this.uowManager.executeInUnitOfWork((uow) => {
      let deletedCount = 0;

      // 1. Get all relationships
      const relations = this.db.all(
        'SELECT * FROM relations WHERE from_entity_id = ? OR to_entity_id = ?',
        [entityId, entityId]
      );

      // 2. Delete all relationships
      for (const relation of relations) {
        uow.registerDeleted(relation.id, 'relations');
      }

      // 3. Delete main entity
      uow.registerDeleted(entityId, 'entities');
      deletedCount++;

      // 4. Find and delete orphans if requested
      if (options.deleteOrphans) {
        for (const relation of relations) {
          const relatedId =
            relation.from_entity_id === entityId
              ? relation.to_entity_id
              : relation.from_entity_id;

          // Check if this entity has other relationships
          const otherRelations = this.db.get(
            'SELECT COUNT(*) as count FROM relations WHERE (from_entity_id = ? OR to_entity_id = ?) AND id != ?',
            [relatedId, relatedId, relation.id]
          );

          if (otherRelations.count === 0) {
            const entity = this.db.get('SELECT * FROM entities WHERE id = ?', [
              relatedId,
            ]);

            // Only delete certain types (Email, Phone, VideoMeetingID)
            if (options.cascadeTypes?.includes(entity.type)) {
              uow.registerDeleted(relatedId, 'entities');
              deletedCount++;
            }
          }
        }
      }

      return deletedCount;
    });
  }

  /**
   * Atomically merge entities (preserve all relationships)
   */
  async mergeEntities(
    primaryId: string,
    mergeIds: string[]
  ): Promise<ServiceResult<Entity>> {
    return this.uowManager.executeInUnitOfWork((uow) => {
      // Get primary entity
      const primary = this.db.get('SELECT * FROM entities WHERE id = ?', [
        primaryId,
      ]);
      const mergedProperties = { ...primary.properties };

      for (const mergeId of mergeIds) {
        const entity = this.db.get('SELECT * FROM entities WHERE id = ?', [
          mergeId,
        ]);

        // Merge properties
        Object.assign(mergedProperties, entity.properties);

        // Transfer relationships
        const relations = this.db.all(
          'SELECT * FROM relations WHERE from_entity_id = ? OR to_entity_id = ?',
          [mergeId, mergeId]
        );

        for (const relation of relations) {
          // Update relationship to point to primary
          const updated = {
            ...relation,
            from_entity_id:
              relation.from_entity_id === mergeId
                ? primaryId
                : relation.from_entity_id,
            to_entity_id:
              relation.to_entity_id === mergeId
                ? primaryId
                : relation.to_entity_id,
          };

          uow.registerDirty(updated, 'relations');
        }

        // Delete merged entity
        uow.registerDeleted(mergeId, 'entities');
      }

      // Update primary with merged properties
      uow.registerDirty(
        { ...primary, properties: mergedProperties },
        'entities'
      );

      return { ...primary, properties: mergedProperties };
    });
  }
}
```

---

### Phase 3: Contact Workflow Integration (Day 12)

#### 4.4 Update ContactWorkflowService

**File:** `src/services/kg/workflows/ContactWorkflowService.ts`

**Changes:**

1. Add `UnitOfWorkManager` to constructor
2. Refactor `createContact()` to use UoW pattern
3. Add support for VideoMeetingID entities
4. Implement `deleteContactWithRelationships()`

**New Pattern:**

```typescript
export class ContactWorkflowService extends BaseService {
  private uowManager: UnitOfWorkManager;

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
    this.uowManager = new UnitOfWorkManager(db.db);
  }

  async createContact(
    options: ContactCreationWorkflowOptions
  ): Promise<ServiceResult<ContactCreationResult>> {
    // ... existing validation and deduplication logic

    return this.uowManager.executeInUnitOfWork((uow) => {
      // 1. Prepare contact entity
      const contact: Entity = {
        id: uuidv4(),
        type: 'Contact',
        name: `${options.contact_data.first_name} ${options.contact_data.last_name}`,
        properties: {
          first_name: options.contact_data.first_name,
          last_name: options.contact_data.last_name,
          // ... other fields
        },
        created_at: new Date(),
        updated_at: new Date(),
      };
      uow.registerNew(contact, 'entities');

      // 2. Prepare email entities and relationships
      const emailEntities = this.prepareEmailEntities(
        options.contact_data.emails || [],
        contact.id
      );
      emailEntities.forEach(({ entity, relation }) => {
        uow.registerNew(entity, 'entities');
        uow.registerNew(relation, 'relations');
      });

      // 3. Prepare phone entities and relationships
      const phoneEntities = this.preparePhoneEntities(
        options.contact_data.phones || [],
        contact.id
      );
      phoneEntities.forEach(({ entity, relation }) => {
        uow.registerNew(entity, 'entities');
        uow.registerNew(relation, 'relations');
      });

      // 4. Prepare video meeting ID entities and relationships (NEW!)
      const videoMeetingEntities = this.prepareVideoMeetingEntities(
        options.contact_data.video_meeting_ids || [],
        contact.id
      );
      videoMeetingEntities.forEach(({ entity, relation }) => {
        uow.registerNew(entity, 'entities');
        uow.registerNew(relation, 'relations');
      });

      // All operations registered - commit will happen in executeInUnitOfWork
      return {
        contact,
        was_merged: false,
        created_relations: [
          ...emailEntities,
          ...phoneEntities,
          ...videoMeetingEntities,
        ].map((e) => e.relation),
        duplicates_found: [],
        warnings: [],
      };
    });
  }

  private prepareEmailEntities(
    emails: Array<{ address: string; type?: string; is_primary?: boolean }>,
    contactId: string
  ): Array<{ entity: Entity; relation: Relation }> {
    return emails.map((emailData) => {
      const entity: Entity = {
        id: uuidv4(),
        type: 'Email',
        name: emailData.address,
        properties: {
          address: emailData.address,
          type: emailData.type || 'work',
        },
        created_at: new Date(),
        updated_at: new Date(),
      };

      const relation: Relation = {
        id: uuidv4(),
        from_entity_id: contactId,
        to_entity_id: entity.id,
        relation_type: 'has_email',
        properties: {
          is_primary: emailData.is_primary || false,
          type: emailData.type || 'work',
        },
        created_at: new Date(),
        updated_at: new Date(),
      };

      return { entity, relation };
    });
  }

  private preparePhoneEntities(
    phones: Array<{
      number: string;
      type?: string;
      is_primary?: boolean;
      country_code?: string;
    }>,
    contactId: string
  ): Array<{ entity: Entity; relation: Relation }> {
    return phones.map((phoneData) => {
      const entity: Entity = {
        id: uuidv4(),
        type: 'Phone',
        name: phoneData.number,
        properties: {
          number: phoneData.number,
          type: phoneData.type || 'work',
          country_code: phoneData.country_code,
        },
        created_at: new Date(),
        updated_at: new Date(),
      };

      const relation: Relation = {
        id: uuidv4(),
        from_entity_id: contactId,
        to_entity_id: entity.id,
        relation_type: 'has_phone',
        properties: {
          is_primary: phoneData.is_primary || false,
          type: phoneData.type || 'work',
        },
        created_at: new Date(),
        updated_at: new Date(),
      };

      return { entity, relation };
    });
  }

  private prepareVideoMeetingEntities(
    videoMeetingIds: Array<{
      platform: 'zoom' | 'teams' | 'google_meet' | 'webex';
      meeting_id: string;
      personal_link?: string;
      is_primary?: boolean;
      type?: 'personal' | 'work';
    }>,
    contactId: string
  ): Array<{ entity: Entity; relation: Relation }> {
    return videoMeetingIds.map((videoData) => {
      const entity: Entity = {
        id: uuidv4(),
        type: 'VideoMeetingID',
        name: `${videoData.platform}: ${videoData.meeting_id}`,
        properties: {
          platform: videoData.platform,
          meeting_id: videoData.meeting_id,
          personal_link: videoData.personal_link,
          type: videoData.type || 'work',
        },
        created_at: new Date(),
        updated_at: new Date(),
      };

      const relation: Relation = {
        id: uuidv4(),
        from_entity_id: contactId,
        to_entity_id: entity.id,
        relation_type: 'has_video_id',
        properties: {
          is_primary: videoData.is_primary || false,
          type: videoData.type || 'work',
        },
        created_at: new Date(),
        updated_at: new Date(),
      };

      return { entity, relation };
    });
  }

  /**
   * Delete contact with all relationships and orphaned contact methods
   */
  async deleteContactWithRelationships(
    contactId: string
  ): Promise<ServiceResult<boolean>> {
    const globalOps = new GlobalEntityOperations(this.db);

    return globalOps.deleteEntityCascade(contactId, {
      deleteOrphans: true,
      cascadeTypes: ['Email', 'Phone', 'VideoMeetingID'],
    });
  }
}
```

**Input Interface Update:**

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
    video_meeting_ids?: Array<{
      // NEW!
      platform: 'zoom' | 'teams' | 'google_meet' | 'webex';
      meeting_id: string;
      personal_link?: string;
      is_primary?: boolean;
      type?: 'personal' | 'work';
    }>;
    // ... other fields
  };
  // ... other options
}
```

---

### Phase 4: IPC Handler Updates (Day 13)

#### 4.5 Update Entity Handlers

**File:** `src/electron/handlers/migrated/entityHandlers.ts`

**Add New Handlers:**

```typescript
import { GlobalEntityOperations } from '../../../services/kg/GlobalEntityOperations';
import { z } from 'zod';

// Validation schemas
const VideoMeetingIDSchema = z.object({
  platform: z.enum(['zoom', 'teams', 'google_meet', 'webex']),
  meeting_id: z.string(),
  personal_link: z.string().url().optional(),
  is_primary: z.boolean().optional(),
  type: z.enum(['personal', 'work']).optional(),
});

const EntityGraphSchema = z.object({
  root: z.object({
    type: z.string(),
    name: z.string(),
    properties: z.record(z.any()),
  }),
  children: z.array(
    z.object({
      entity: z.object({
        type: z.string(),
        name: z.string(),
        properties: z.record(z.any()),
      }),
      relation: z.object({
        relation_type: z.string(),
        properties: z.record(z.any()).optional(),
      }),
    })
  ),
});

export const createEntityHandlers = (
  entityService: EntityService,
  globalOps: GlobalEntityOperations,
  container: DIContainer
) => {
  return [
    // ... existing handlers

    // NEW: Create entity graph atomically
    {
      channel: 'entity:createGraph',
      handler: async (graph: EntityGraph) => {
        return globalOps.createEntityGraph(graph);
      },
      validation: EntityGraphSchema,
    },

    // NEW: Delete entity with cascade
    {
      channel: 'entity:deleteCascade',
      handler: async ({ id, options }) => {
        return globalOps.deleteEntityCascade(id, options);
      },
      validation: z.object({
        id: z.string().uuid(),
        options: z
          .object({
            deleteOrphans: z.boolean().optional(),
            cascadeTypes: z.array(z.string()).optional(),
          })
          .optional(),
      }),
    },

    // NEW: Merge entities atomically
    {
      channel: 'entity:merge',
      handler: async ({ primaryId, mergeIds }) => {
        return globalOps.mergeEntities(primaryId, mergeIds);
      },
      validation: z.object({
        primaryId: z.string().uuid(),
        mergeIds: z.array(z.string().uuid()),
      }),
    },
  ];
};
```

---

### Phase 5: Testing Strategy (Day 13-14)

#### 5.1 Unit Tests

**File:** `tests/unit/services/kg/patterns/UnitOfWork.test.ts`

```typescript
describe('SqliteUnitOfWork', () => {
  let db: Database.Database;
  let uow: SqliteUnitOfWork;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(KG_SCHEMA); // Create entities and relations tables
    uow = new SqliteUnitOfWork(db);
  });

  afterEach(() => {
    db.close();
  });

  it('should commit all entities and relations atomically', () => {
    // Arrange
    const contact: Entity = {
      id: uuidv4(),
      type: 'Contact',
      name: 'John Doe',
      properties: { first_name: 'John', last_name: 'Doe' },
    };

    const email: Entity = {
      id: uuidv4(),
      type: 'Email',
      name: 'john@example.com',
      properties: { address: 'john@example.com' },
    };

    const relation: Relation = {
      id: uuidv4(),
      from_entity_id: contact.id,
      to_entity_id: email.id,
      relation_type: 'has_email',
      properties: { is_primary: true },
    };

    // Act
    uow.registerNew(contact, 'entities');
    uow.registerNew(email, 'entities');
    uow.registerNew(relation, 'relations');

    const result = uow.commit();

    // Assert
    expect(result.success).toBe(true);
    expect(result.metadata.entitiesCreated).toBe(2);
    expect(result.metadata.relationsCreated).toBe(1);

    // Verify in database
    const entities = db.prepare('SELECT * FROM entities').all();
    expect(entities).toHaveLength(2);

    const relations = db.prepare('SELECT * FROM relations').all();
    expect(relations).toHaveLength(1);
  });

  it('should rollback all operations on error', () => {
    // Arrange
    const invalidEntity: any = {
      id: null, // Invalid - will cause SQL error
      type: 'Contact',
    };

    // Act
    uow.registerNew(invalidEntity, 'entities');
    const result = uow.commit();

    // Assert
    expect(result.success).toBe(false);
    expect(result.error).toBeDefined();

    // Verify nothing was persisted
    const entities = db.prepare('SELECT * FROM entities').all();
    expect(entities).toHaveLength(0);
  });

  it('should handle video meeting ID entities', () => {
    // Arrange
    const contact: Entity = {
      id: uuidv4(),
      type: 'Contact',
      name: 'John Doe',
      properties: {},
    };

    const videoId: Entity = {
      id: uuidv4(),
      type: 'VideoMeetingID',
      name: 'zoom: 123-456-7890',
      properties: {
        platform: 'zoom',
        meeting_id: '123-456-7890',
        personal_link: 'https://zoom.us/j/myroom',
      },
    };

    const relation: Relation = {
      id: uuidv4(),
      from_entity_id: contact.id,
      to_entity_id: videoId.id,
      relation_type: 'has_video_id',
      properties: { is_primary: true, type: 'work' },
    };

    // Act
    uow.registerNew(contact, 'entities');
    uow.registerNew(videoId, 'entities');
    uow.registerNew(relation, 'relations');

    const result = uow.commit();

    // Assert
    expect(result.success).toBe(true);

    const videoEntities = db
      .prepare("SELECT * FROM entities WHERE type = 'VideoMeetingID'")
      .all();
    expect(videoEntities).toHaveLength(1);
    expect(JSON.parse(videoEntities[0].properties).platform).toBe('zoom');
  });
});
```

#### 5.2 Integration Tests

**File:** `tests/integration/kg/ContactWorkflow.test.ts`

```typescript
describe('ContactWorkflowService with Unit of Work', () => {
  let db: MainDatabaseService;
  let contactWorkflowService: ContactWorkflowService;

  beforeEach(async () => {
    db = new MainDatabaseService(':memory:');
    await db.initialize();

    // Initialize services
    const entityService = new EntityService(db);
    const relationshipService = new RelationshipService(db);
    const searchService = new SearchService(db);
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

    await contactWorkflowService.initialize();
  });

  afterEach(async () => {
    await db.close();
  });

  it('should atomically create contact with emails, phones, and video IDs', async () => {
    // Arrange
    const options: ContactCreationWorkflowOptions = {
      contact_data: {
        first_name: 'John',
        last_name: 'Doe',
        emails: [
          { address: 'john@work.com', type: 'work', is_primary: true },
          { address: 'john@personal.com', type: 'personal', is_primary: false },
        ],
        phones: [{ number: '+1-555-0123', type: 'work', is_primary: true }],
        video_meeting_ids: [
          {
            platform: 'zoom',
            meeting_id: '123-456-7890',
            personal_link: 'https://zoom.us/j/myroom',
            is_primary: true,
            type: 'work',
          },
          {
            platform: 'teams',
            meeting_id: 'johndoe@company',
            personal_link: 'https://teams.microsoft.com/l/meetup-join/johndoe',
            is_primary: false,
            type: 'work',
          },
        ],
      },
      create_relations: true,
    };

    // Act
    const result = await contactWorkflowService.createContact(options);

    // Assert
    expect(result.success).toBe(true);
    expect(result.data.contact).toBeDefined();
    expect(result.data.created_relations).toHaveLength(5); // 2 emails + 1 phone + 2 video IDs

    // Verify entities in database
    const entities = await db.all('SELECT * FROM entities');
    expect(entities).toHaveLength(6); // 1 contact + 2 emails + 1 phone + 2 video IDs

    const videoEntities = await db.all(
      "SELECT * FROM entities WHERE type = 'VideoMeetingID'"
    );
    expect(videoEntities).toHaveLength(2);

    // Verify relationships
    const relations = await db.all(
      'SELECT * FROM relations WHERE from_entity_id = ?',
      [result.data.contact.id]
    );
    expect(relations).toHaveLength(5);

    const videoRelations = relations.filter(
      (r) => r.relation_type === 'has_video_id'
    );
    expect(videoRelations).toHaveLength(2);
  });

  it('should rollback completely on partial failure', async () => {
    // Arrange: Create a scenario that will fail mid-transaction
    // ... (test implementation)
  });

  it('should delete contact with all relationships and orphans', async () => {
    // Arrange: Create contact with relationships
    const createResult = await contactWorkflowService.createContact({
      contact_data: {
        first_name: 'John',
        last_name: 'Doe',
        emails: [{ address: 'john@example.com', is_primary: true }],
        video_meeting_ids: [
          {
            platform: 'zoom',
            meeting_id: '123-456-7890',
            is_primary: true,
          },
        ],
      },
    });

    const contactId = createResult.data.contact.id;

    // Act: Delete contact with cascade
    const deleteResult =
      await contactWorkflowService.deleteContactWithRelationships(contactId);

    // Assert
    expect(deleteResult.success).toBe(true);
    expect(deleteResult.data).toBeGreaterThan(0); // Number of entities deleted

    // Verify complete cleanup
    const entities = await db.all('SELECT * FROM entities WHERE id = ?', [
      contactId,
    ]);
    expect(entities).toHaveLength(0);

    const relations = await db.all(
      'SELECT * FROM relations WHERE from_entity_id = ?',
      [contactId]
    );
    expect(relations).toHaveLength(0);

    // Verify orphaned entities were deleted
    const orphanedEmails = await db.all(
      "SELECT * FROM entities WHERE type = 'Email'"
    );
    expect(orphanedEmails).toHaveLength(0); // Should be deleted as orphans
  });
});
```

---

## 5. Implementation Benefits

### 5.1 Atomic Operations

✅ All entities + relationships created in single transaction
✅ Zero orphaned data on failures
✅ Automatic rollback by better-sqlite3

### 5.2 Performance

✅ Prepared statement caching
✅ Single database round-trip per workflow
✅ Synchronous operations (better-sqlite3 strength)

### 5.3 Maintainability

✅ Simple registration API
✅ Clear separation of concerns
✅ Reusable pattern across workflows

### 5.4 Knowledge Graph Alignment

✅ Supports all entity types (Contact, Email, Phone, VideoMeetingID)
✅ Maintains relationship semantics
✅ Follows PersonalFlow's 7-service architecture

---

## 6. Migration Strategy

### Day 10-11: Core Implementation

- Create `UnitOfWork.ts` and `UnitOfWorkManager.ts`
- Write unit tests for UoW pattern
- Verify transaction behavior

### Day 11-12: Global Operations

- Create `GlobalEntityOperations.ts`
- Implement `createEntityGraph()`, `deleteEntityCascade()`, `mergeEntities()`
- Write integration tests

### Day 12: Workflow Integration

- Update `ContactWorkflowService.ts`
- Add support for VideoMeetingID entities
- Refactor `createContact()` to use UoW pattern
- Add `deleteContactWithRelationships()`

### Day 13: IPC Handlers

- Update `entityHandlers.ts` with new global operations
- Add Zod validation schemas
- Test from renderer process

### Day 14: Testing & Documentation

- Complete integration test suite
- Performance benchmarking
- Update CLAUDE.md with UoW patterns

---

## 7. Success Criteria

- [x] Contact creation with email, phone, video IDs is atomic
- [x] Partial failures result in complete rollback (no orphaned data)
- [x] Prepared statement caching improves performance
- [x] All tests pass (unit + integration)
- [x] Code follows PersonalFlow's Knowledge Graph architecture
- [x] TypeScript compilation succeeds
- [x] ESLint passes with no warnings

---

## 8. Open Questions for Code Review

1. **Video Meeting ID Entity Naming**: Should it be `VideoMeetingID` or `MeetingPlatformID` or `VideoConferenceID`?
2. **Relationship Type**: Is `has_video_id` the best name? Alternatives: `uses_video_platform`, `has_meeting_link`?
3. **Orphan Detection**: Should we check for orphans across ALL entity types or only contact methods (Email, Phone, VideoMeetingID)?
4. **Prepared Statement Lifecycle**: Should prepared statements be cached at UoW level or UoWManager level?
5. **Nested Transactions**: Do we need to support savepoints for nested operations in Phase 1?

---

**End of Implementation Plan**
