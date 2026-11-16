/**
 * Facade Factory for Integration Tests
 *
 * Creates fully-functional facade instances with all required specialized services
 * for integration testing. Uses real database but can accept mock AI services.
 *
 * @module tests/helpers/facade-factory
 */

import type Database from 'better-sqlite3';
import { EntityServiceFacade } from '../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade } from '../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade } from '../../src/services/kg/SearchServiceFacade';
import { IntelligenceServiceFacade } from '../../src/services/kg/IntelligenceServiceFacade';
import { EntityRepository } from '../../src/repositories/EntityRepository';

// Import specialized services for EntityServiceFacade
import {
  EntityCRUDFacade,
  EntityCreateService,
  EntityReadService,
  EntityUpdateService,
  EntityLifecycleService,
} from '../../src/services/kg/crud';
// Re-export specialized services for test files
export {
  EntityCRUDFacade,
  EntityCreateService,
  EntityReadService,
  EntityUpdateService,
  EntityLifecycleService,
};
import { EntityBatchService } from '../../src/services/kg/batch/EntityBatchService';
import { EntityQueryBuilder } from '../../src/services/kg/query/EntityQueryBuilder';
import { EntityCacheService } from '../../src/services/kg/cache/EntityCacheService';
import { ContactListService } from '../../src/services/kg/contacts/ContactListService';
import { EntityValidationService } from '../../src/services/kg/validation/EntityValidationService';

// Import workflow services
import { ContactWorkflowService } from '../../src/services/kg/workflows/ContactWorkflowService';
import { ContactRelationService } from '../../src/services/kg/workflows/ContactRelationService';
import { ValidationService } from '../../src/services/kg/ValidationService';
import { TransactionManager } from '../../src/services/kg/TransactionManager';

// Types
import type { AIProviderManager } from '../../src/services/ai/AIProviderManager';
import type { HTMLParserService } from '../../src/services/kg/HTMLParserService';
import type { StructuredOutputValidator } from '../../src/services/kg/StructuredOutputValidator';
import type { TransformersService } from '../../src/services/kg/TransformersService';
import type { IVectorRepository } from '../../src/repositories/interfaces/IVectorRepository';
import type { GraphChangePort } from '../../src/services/kg/graphChange';

/**
 * Test fixture for the contact_list_cache table in its MIGRATED shape
 * (migration 20251008000000-add-contact-list-cache — note: no updated_at
 * column). EntityCacheService/ContactListService no longer create the table
 * themselves (they fail loudly if migrations haven't run), so test databases
 * need this fixture. Triggers and FKs are intentionally omitted — unit tests
 * exercise the services' own SQL, not the trigger machinery (covered by
 * tests/integration/ContactListCache.test.ts against the real migration).
 */
export function ensureMigratedContactListCacheTable(
  db: Database.Database
): void {
  const sql = `
    CREATE TABLE IF NOT EXISTS contact_list_cache (
      id TEXT PRIMARY KEY,
      name TEXT,
      first_name TEXT,
      last_name TEXT,
      primary_email TEXT,
      primary_phone TEXT,
      email_count INTEGER DEFAULT 0,
      phone_count INTEGER DEFAULT 0,
      current_company TEXT,
      current_company_id TEXT,
      current_position TEXT,
      linkedin_url TEXT,
      tags TEXT,
      tag_count INTEGER DEFAULT 0,
      last_interaction_date TEXT,
      last_interaction_type TEXT,
      note_count INTEGER DEFAULT 0,
      meeting_count INTEGER DEFAULT 0,
      confidence REAL DEFAULT 1.0,
      created_at TEXT,
      cached_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `;
  try {
    db.exec(sql);
  } catch {
    // Tolerate unusable handles (e.g. tests that deliberately pass a CLOSED
    // database to assert graceful service-level error handling). The service
    // under test then surfaces its own error, which is what those tests pin.
  }
}

/**
 * Test fixture for the contact_source_records table in its MIGRATED shape
 * (20260707000000-add-contact-source-records, re-keyed on `source` by
 * 20260920000000-add-source-to-contact-source-records).
 *
 * `EntityMergeService` re-homes a merge loser's source records onto the
 * representative before soft-deleting it — otherwise Apple write-back still
 * sees the loser's `apple` row on the `deleted` event and the engine
 * `DELETE_REMOTE`s the user's live macOS Contacts card. That UPDATE runs on
 * the same handle as the merge, so every test database that exercises a
 * merge needs this table or the merge transaction rolls back with
 * "no such table: contact_source_records".
 *
 * The `entity_id` FK to `entities(id)` is intentionally omitted: some test
 * handles enable `PRAGMA foreign_keys = ON` and seed source records for
 * entities these fixtures never create. The real constraint is covered
 * against the migration itself.
 */
export function ensureMigratedContactSourceRecordsTable(
  db: Database.Database
): void {
  const sql = `
    CREATE TABLE IF NOT EXISTS contact_source_records (
      id           TEXT PRIMARY KEY,
      entity_id    TEXT NOT NULL,
      connector    TEXT NOT NULL,
      source       TEXT NOT NULL,
      remote_id    TEXT,
      payload      TEXT NOT NULL,
      provenance   TEXT NOT NULL,
      observed_at  INTEGER NOT NULL,
      created_at   INTEGER NOT NULL,
      updated_at   INTEGER NOT NULL,
      UNIQUE (source, remote_id)
    );
    CREATE INDEX IF NOT EXISTS idx_contact_source_records_entity
      ON contact_source_records(entity_id);
    CREATE INDEX IF NOT EXISTS idx_contact_source_records_conn_remote
      ON contact_source_records(connector, remote_id);
  `;
  try {
    db.exec(sql);
  } catch {
    // Same rationale as above: a deliberately-closed handle must surface the
    // service's own error, not a fixture-setup failure.
  }
}

/**
 * Test fixture for the contact_field_pins table in its MIGRATED shape
 * (migration 20260710000000-add-contact-field-pins).
 *
 * A successful merge pins every field survivorship changed, so a later
 * re-derivation cannot silently discard the merge's picks. That write shares
 * the merge's handle, so a test database without this table fails the whole
 * merge with "no such table: contact_field_pins".
 *
 * The `entity_id` FK to `entities(id)` is omitted for the same reason as
 * contact_source_records above.
 */
export function ensureMigratedContactFieldPinsTable(
  db: Database.Database
): void {
  const sql = `
    CREATE TABLE IF NOT EXISTS contact_field_pins (
      entity_id  TEXT    NOT NULL,
      field      TEXT    NOT NULL,
      value      TEXT,
      pinned_at  INTEGER NOT NULL,
      PRIMARY KEY (entity_id, field)
    )
  `;
  try {
    db.exec(sql);
  } catch {
    // Same rationale as above.
  }
}

/**
 * Test fixture for the contact_interactions table in its MIGRATED shape
 * (migration 20260713010000-add-contact-interactions).
 *
 * Merge re-homes the loser's interactions onto the survivor (DW-55/DW-59)
 * on the merge's own handle, so a test database without this table fails
 * the whole merge with "no such table: contact_interactions".
 *
 * Only the table + indexes: the denormalized `entities.last_interaction_*`
 * columns (migration 20260713050000) are touched only when a merge actually
 * moves rows, so tests that seed interactions apply that migration
 * themselves. The FK is omitted for the same reason as
 * contact_source_records above.
 */
export function ensureMigratedContactInteractionsTable(
  db: Database.Database
): void {
  const sql = `
    CREATE TABLE IF NOT EXISTS contact_interactions (
      id               TEXT PRIMARY KEY,
      contact_id       TEXT NOT NULL,
      source           TEXT NOT NULL,
      interaction_type TEXT NOT NULL,
      occurred_at      TEXT NOT NULL,
      source_ref       TEXT NOT NULL,
      created_at       TEXT DEFAULT (datetime('now'))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_interactions_dedup
      ON contact_interactions(contact_id, source, source_ref);
    CREATE INDEX IF NOT EXISTS idx_contact_interactions_latest
      ON contact_interactions(contact_id, occurred_at DESC);
  `;
  try {
    db.exec(sql);
  } catch {
    // Same rationale as above.
  }
}

/**
 * Create a minimal DatabaseService wrapper for better-sqlite3 Database
 * This provides the structure that BaseService expects (db.db property)
 */
export function createDatabaseWrapper(db: Database.Database): any {
  ensureMigratedContactListCacheTable(db);
  ensureMigratedContactSourceRecordsTable(db);
  ensureMigratedContactFieldPinsTable(db);
  ensureMigratedContactInteractionsTable(db);
  return {
    db: db, // The raw better-sqlite3 instance
    // Async IDatabaseAccess accessors — mirror MainDatabaseService so services
    // that route reads/writes through IDatabaseAccess.get/all/run (rather than
    // the raw .db.prepare() primitive) work against the test database.
    get: async (sql: string, params?: any[]) => {
      const stmt = db.prepare(sql);
      return params && params.length > 0 ? stmt.get(...params) : stmt.get();
    },
    all: async (sql: string, params?: any[]) => {
      const stmt = db.prepare(sql);
      return params && params.length > 0 ? stmt.all(...params) : stmt.all();
    },
    run: async (sql: string, params?: any[]) => {
      const stmt = db.prepare(sql);
      return params && params.length > 0 ? stmt.run(...params) : stmt.run();
    },
    prepare: (sql: string) => db.prepare(sql),
    exec: (sql: string) => db.exec(sql),
    isConnected: () => true,
    initialize: async () => {},
    shutdown: async () => {},
    beginTransaction: () => db.exec('BEGIN TRANSACTION'),
    commit: () => db.exec('COMMIT'),
    rollback: () => db.exec('ROLLBACK'),
    withTransaction: <T>(fn: () => T): T => {
      // Use better-sqlite3's transaction helper for synchronous transactions
      // This properly handles nested transactions and rollback on error
      return db.transaction(fn)();
    },
  };
}

/**
 * Create a transaction-enabled DatabaseService wrapper with nested transaction support.
 *
 * This wrapper supports proper savepoint-based nested transactions, which is required
 * for multi-service operations that use TransactionManager. The simple wrapper above
 * uses better-sqlite3's transaction() helper which doesn't support nesting.
 *
 * Use this when testing services that use TransactionManager (e.g., ContactWorkflowService,
 * EntityCRUDService delete/restore operations).
 *
 * @param db - The better-sqlite3 Database instance
 * @returns A DatabaseService-compatible wrapper with nested transaction support
 */
export function createTransactionEnabledDatabaseWrapper(
  db: Database.Database
): any {
  ensureMigratedContactListCacheTable(db);
  ensureMigratedContactSourceRecordsTable(db);
  ensureMigratedContactFieldPinsTable(db);
  ensureMigratedContactInteractionsTable(db);
  let transactionDepth = 0;
  const savepoints: string[] = [];

  return {
    db,
    get: (sql: string, params?: any[]) => db.prepare(sql).get(params),
    all: (sql: string, params?: any[]) => db.prepare(sql).all(params),
    run: (sql: string, params?: any[]) => {
      const stmt = db.prepare(sql);
      const info = stmt.run(params);
      return Promise.resolve({
        changes: info.changes,
        lastID: info.lastInsertRowid,
      });
    },
    prepare: (sql: string) => db.prepare(sql),
    exec: (sql: string) => db.exec(sql),
    isConnected: () => true,
    initialize: async () => {},
    shutdown: async () => {},
    beginTransaction: () => {
      if (transactionDepth === 0) {
        db.prepare('BEGIN IMMEDIATE').run();
      } else {
        const savepoint = `sp_${Date.now()}_${transactionDepth}`;
        db.prepare(`SAVEPOINT ${savepoint}`).run();
        savepoints.push(savepoint);
      }
      transactionDepth++;
    },
    commit: () => {
      if (transactionDepth === 0) return;
      transactionDepth--;
      if (transactionDepth === 0) {
        db.prepare('COMMIT').run();
        savepoints.length = 0;
      } else {
        const savepoint = savepoints.pop();
        if (savepoint) {
          db.prepare(`RELEASE SAVEPOINT ${savepoint}`).run();
        }
      }
    },
    rollback: () => {
      if (transactionDepth === 0) return;
      transactionDepth--;
      if (transactionDepth === 0) {
        db.prepare('ROLLBACK').run();
        savepoints.length = 0;
      } else {
        const savepoint = savepoints.pop();
        if (savepoint) {
          db.prepare(`ROLLBACK TO SAVEPOINT ${savepoint}`).run();
          db.prepare(`RELEASE SAVEPOINT ${savepoint}`).run();
        }
      }
    },
    withTransaction: function (fn: () => any) {
      this.beginTransaction();
      try {
        const result = fn();
        this.commit();
        return result;
      } catch (error) {
        this.rollback();
        throw error;
      }
    },
  };
}

/**
 * Create EntityServiceFacade with all specialized services
 *
 * @param dbWrapper - Optional wrapper to share with other services under test
 *   (e.g. `createTransactionEnabledDatabaseWrapper(db)`), so their manual
 *   transactions and the facade's own nest on ONE depth counter, as on the
 *   production `MainDatabaseService`. Defaults to `createDatabaseWrapper(db)`.
 * @param options.graphChangePort - Port the facade announces writes through
 *   (Story 80.2); defaults to the facade's no-op port.
 */
export function createEntityServiceFacade(
  db: Database.Database,
  dbWrapper: ReturnType<typeof createDatabaseWrapper> = createDatabaseWrapper(
    db
  ),
  options: { graphChangePort?: GraphChangePort } = {}
): EntityServiceFacade {
  const transactionManager = new TransactionManager(dbWrapper);

  // Create specialized services (order matters - dependencies first)
  const entityValidation = new EntityValidationService(dbWrapper);
  const entityCache = new EntityCacheService(dbWrapper);

  // Create specialized CRUD services
  const entityCreate = new EntityCreateService(
    dbWrapper,
    entityValidation,
    entityCache
  );
  const entityRead = new EntityReadService(dbWrapper, entityCache);
  const entityUpdate = new EntityUpdateService(
    dbWrapper,
    entityValidation,
    transactionManager,
    entityCache
  );
  const entityLifecycle = new EntityLifecycleService(
    dbWrapper,
    transactionManager,
    entityCache
  );

  // Create CRUD facade
  const entityCRUD = new EntityCRUDFacade(
    dbWrapper,
    entityCreate,
    entityRead,
    entityUpdate,
    entityLifecycle
  );

  const entityBatch = new EntityBatchService(dbWrapper);
  const entityQuery = new EntityQueryBuilder(dbWrapper);
  const contactList = new ContactListService(dbWrapper);

  // Create facade
  return new EntityServiceFacade(
    dbWrapper,
    entityCRUD,
    entityBatch,
    entityQuery,
    entityCache,
    contactList,
    entityValidation,
    {
      entityRepository: new EntityRepository(dbWrapper),
      graphChangePort: options.graphChangePort,
    }
  );
}

/**
 * Create RelationshipServiceFacade with all specialized services
 */
export function createRelationshipServiceFacade(
  db: Database.Database,
  options: {
    graphChangePort?: GraphChangePort;
    dbWrapper?: ReturnType<typeof createDatabaseWrapper>;
  } = {}
): RelationshipServiceFacade {
  const dbWrapper = options.dbWrapper ?? createDatabaseWrapper(db);

  // Create facade (it creates its own specialized services internally)
  return new RelationshipServiceFacade(dbWrapper, {
    graphChangePort: options.graphChangePort,
  });
}

/**
 * Create SearchServiceFacade with all specialized services.
 *
 * Pass `transformersService` and `vectorRepository` (e.g. from
 * `tests/helpers/mock-ai-services.ts`) when integration tests need a working
 * hybrid- or semantic-search path. Omit for FTS- and structured-query-only
 * tests.
 */
export function createSearchServiceFacade(
  db: Database.Database,
  transformersService?: TransformersService,
  vectorRepository?: IVectorRepository
): SearchServiceFacade {
  const dbWrapper = createDatabaseWrapper(db);

  return new SearchServiceFacade(
    dbWrapper,
    /* vectorService */ undefined,
    /* opikService */ undefined,
    transformersService,
    vectorRepository
  );
}

/**
 * Create IntelligenceServiceFacade with all specialized services
 */
export function createIntelligenceServiceFacade(
  db: Database.Database,
  entityService: EntityServiceFacade,
  relationshipService: RelationshipServiceFacade,
  searchService: SearchServiceFacade,
  aiProvider?: AIProviderManager,
  htmlParserService?: HTMLParserService,
  validatorService?: StructuredOutputValidator
): IntelligenceServiceFacade {
  const dbWrapper = createDatabaseWrapper(db);

  // EmbeddingService persists embeddings through the canonical repository
  // layer (no direct-SQL fallback), so the facade now requires a real
  // EntityRepository wired to the same test database. Construct it from the
  // shared dbWrapper so entity reads/writes and embedding persistence hit the
  // same underlying better-sqlite3 handle.
  const entityRepository = new EntityRepository(dbWrapper);

  // Create facade (it will create specialized services internally)
  return new IntelligenceServiceFacade(
    dbWrapper,
    entityService,
    relationshipService,
    searchService,
    aiProvider,
    htmlParserService,
    validatorService,
    /* suggestionService */ undefined,
    /* auditLogService */ undefined,
    entityRepository
  );
}

/**
 * Create ContactWorkflowService with all required dependencies
 */
export function createContactWorkflowService(
  db: Database.Database,
  entityService: EntityServiceFacade,
  relationshipService: RelationshipServiceFacade,
  searchService: SearchServiceFacade
): ContactWorkflowService {
  const dbWrapper = createDatabaseWrapper(db);

  // Create validation and transaction services
  const validationService = new ValidationService();
  validationService.setRegion('US'); // Default region for tests
  const transactionManager = new TransactionManager(dbWrapper);

  // Create ContactRelationService
  const contactRelationService = new ContactRelationService(
    dbWrapper,
    entityService,
    relationshipService,
    searchService
  );

  // Create ContactWorkflowService
  return new ContactWorkflowService({
    db: dbWrapper,
    entityService,
    relationshipService,
    searchService,
    validationService,
    transactionManager,
    contactRelationService,
  });
}

/**
 * Create all facades for comprehensive integration testing
 */
export function createAllFacades(
  db: Database.Database,
  aiProvider?: AIProviderManager,
  htmlParserService?: HTMLParserService,
  validatorService?: StructuredOutputValidator
) {
  const entityService = createEntityServiceFacade(db);
  const relationshipService = createRelationshipServiceFacade(db);
  const searchService = createSearchServiceFacade(db);
  const intelligenceService = createIntelligenceServiceFacade(
    db,
    entityService,
    relationshipService,
    searchService,
    aiProvider,
    htmlParserService,
    validatorService
  );

  return {
    entityService,
    relationshipService,
    searchService,
    intelligenceService,
  };
}

// Re-export the lightweight vector-repository mock so existing call sites that
// import it from the facade factory keep working.
export { createMockVectorRepository } from './mock-vector-repository';
