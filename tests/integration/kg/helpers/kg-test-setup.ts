/**
 * Knowledge Graph Test Setup Helpers
 * Provides utilities for setting up and tearing down KG integration tests
 */

import Database from 'better-sqlite3';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
  createDatabaseWrapper,
  ensureMigratedContactListCacheTable,
  ensureMigratedContactSourceRecordsTable,
  ensureMigratedContactFieldPinsTable,
  ensureMigratedContactInteractionsTable,
} from '../../../helpers/facade-factory';
import type { EntityServiceFacade as EntityService } from '../../../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade as RelationshipService } from '../../../../src/services/kg/RelationshipServiceFacade';
import type { SearchServiceFacade as SearchService } from '../../../../src/services/kg/SearchServiceFacade';
import { ValidationService } from '../../../../src/services/kg/ValidationService';
import { TransactionManager } from '../../../../src/services/kg/TransactionManager';
import { ContactWorkflowService } from '../../../../src/services/kg/workflows/ContactWorkflowService';
import { ContactRelationService } from '../../../../src/services/kg/workflows/ContactRelationService';
import { EntityMergeService } from '../../../../src/services/kg/workflows/EntityMergeService';
import { DeduplicationService } from '../../../../src/services/kg/workflows/deduplication/DeduplicationService';
import { BulkImportService } from '../../../../src/services/kg/workflows/BulkImportService';
import { UnifiedDedupMatcher } from '../../../../src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import { createStoredStateBlockingKeyService } from '../../../../src/services/kg/workflows/deduplication/blocking/createStoredStateBlockingKeyService';
import { ContactSourceRecordRepository } from '../../../../src/repositories/ContactSourceRecordRepository';
import type { Entity } from '../../../../src/services/kg/EntityService.types';
import { WorkflowExecutionService } from '../../../../src/services/kg/workflows/WorkflowExecutionService';
import { MergeHistoryRepository } from '../../../../src/repositories/MergeHistoryRepository';
import { ContactSnapshotRepository } from '../../../../src/repositories/ContactSnapshotRepository';
import { FieldProvenanceRepository } from '../../../../src/repositories/FieldProvenanceRepository';
import type { IDatabaseAccess } from '../../../../src/types/IDatabaseAccess';
import { rawDatabaseAccess } from '../../../helpers/rawDatabaseAccess';
import type { DatabaseService } from '../../../../src/types/services';
import type { GraphChangePort } from '../../../../src/services/kg/graphChange';

// Full KG schema from migration
export const KG_SCHEMA = `
  CREATE TABLE IF NOT EXISTS entities (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    name TEXT,
    properties JSON,
    embedding BLOB,
    confidence REAL DEFAULT 1.0,
    source TEXT,
    is_current INTEGER DEFAULT 1,
    valid_from DATETIME,
    valid_to DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME,
    created_by TEXT,
    updated_by TEXT
  );

  CREATE TABLE IF NOT EXISTS relations (
    id TEXT PRIMARY KEY,
    from_entity_id TEXT NOT NULL,
    to_entity_id TEXT NOT NULL,
    relation_type TEXT NOT NULL,
    properties JSON,
    confidence REAL DEFAULT 1.0,
    source TEXT,
    is_current INTEGER DEFAULT 1,
    valid_from DATETIME,
    valid_to DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME,
    created_by TEXT,
    updated_by TEXT,
    FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
    FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS observations (
    id TEXT PRIMARY KEY,
    entity_id TEXT NOT NULL,
    observed_at DATETIME NOT NULL,
    observer_type TEXT NOT NULL,
    observation_type TEXT NOT NULL,
    data JSON,
    confidence REAL DEFAULT 1.0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
  );

  -- Core indexes
  CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
  CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name);
  CREATE INDEX IF NOT EXISTS idx_entities_is_current ON entities(is_current);
  CREATE INDEX IF NOT EXISTS idx_entities_deleted ON entities(deleted_at);

  CREATE INDEX IF NOT EXISTS idx_relations_from ON relations(from_entity_id);
  CREATE INDEX IF NOT EXISTS idx_relations_to ON relations(to_entity_id);
  CREATE INDEX IF NOT EXISTS idx_relations_type ON relations(relation_type);

  CREATE INDEX IF NOT EXISTS idx_observations_entity ON observations(entity_id);

  -- Performance indexes
  CREATE INDEX IF NOT EXISTS idx_entities_type_current_created
  ON entities(type, is_current, created_at DESC)
  WHERE is_current = 1 AND deleted_at IS NULL;

  CREATE INDEX IF NOT EXISTS idx_relations_covering
  ON relations(from_entity_id, relation_type, to_entity_id, created_at, properties)
  WHERE deleted_at IS NULL;

  -- Merge History table for EntityMergeService
  CREATE TABLE IF NOT EXISTS merge_history (
    id TEXT PRIMARY KEY,
    source_entity_ids TEXT NOT NULL,
    source_entity_type TEXT NOT NULL,
    target_entity_id TEXT NOT NULL,
    field_selections TEXT NOT NULL,
    relationship_handling TEXT,
    merged_by TEXT NOT NULL,
    merged_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    merge_strategy TEXT DEFAULT 'manual',
    is_undone INTEGER DEFAULT 0,
    undone_at DATETIME,
    undone_by TEXT,
    undo_reason TEXT,
    duplicate_group_id TEXT,
    FOREIGN KEY (target_entity_id) REFERENCES entities(id)
  );

  -- Contact Snapshots table for undo support
  CREATE TABLE IF NOT EXISTS contact_snapshots (
    id TEXT PRIMARY KEY,
    entity_id TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    snapshot_data TEXT NOT NULL,
    snapshot_relationships TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    snapshot_reason TEXT DEFAULT 'pre_merge',
    merge_history_id TEXT,
    expires_at DATETIME,
    FOREIGN KEY (entity_id) REFERENCES entities(id),
    FOREIGN KEY (merge_history_id) REFERENCES merge_history(id)
  );

  CREATE INDEX IF NOT EXISTS idx_merge_history_target ON merge_history(target_entity_id);
  CREATE INDEX IF NOT EXISTS idx_contact_snapshots_entity ON contact_snapshots(entity_id);

  -- Blocking keys for the Story 52.3 create-path tap
  -- (ContactWorkflowFacade.recordBlockingKeys), which runs on every
  -- createContact. Mirrors
  -- src/database/migrations/20260709000000-add-contact-blocking-keys.ts.
  -- Absent here, the tap threw "no such table" and the best-effort try/catch
  -- swallowed it into a logger.warn, so this harness wrote no blocking keys
  -- at all and the dedup candidate path went silently unexercised.
  CREATE TABLE IF NOT EXISTS contact_blocking_keys (
    entity_id         TEXT PRIMARY KEY,
    email_norm        TEXT,
    phone_e164        TEXT,
    name_dm           TEXT,
    company_domain    TEXT,
    linkedin_url_norm TEXT,
    updated_at        INTEGER NOT NULL,
    FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_cbk_email_norm
    ON contact_blocking_keys(email_norm);
  CREATE INDEX IF NOT EXISTS idx_cbk_phone_e164
    ON contact_blocking_keys(phone_e164);
  CREATE INDEX IF NOT EXISTS idx_cbk_name_dm
    ON contact_blocking_keys(name_dm);
  CREATE INDEX IF NOT EXISTS idx_cbk_company_domain
    ON contact_blocking_keys(company_domain);
  CREATE INDEX IF NOT EXISTS idx_cbk_linkedin_url_norm
    ON contact_blocking_keys(linkedin_url_norm);
  -- DW-340: every email/phone of a contact as a child key. Mirrors
  -- src/database/migrations/20261125120000-add-contact-blocking-key-values.ts;
  -- absent here, every key upsert would throw inside the swallowing tap.
  CREATE TABLE IF NOT EXISTS contact_blocking_key_values (
    entity_id TEXT NOT NULL,
    kind      TEXT NOT NULL CHECK (kind IN ('email', 'phone')),
    value     TEXT NOT NULL,
    PRIMARY KEY (entity_id, kind, value),
    FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_cbkv_kind_value
    ON contact_blocking_key_values(kind, value);

  -- Field provenance table for EntityMergeService (Story 39.1).
  -- Mirrors src/database/migrations/20260514000000-create-entity-field-provenance.ts.
  CREATE TABLE IF NOT EXISTS entity_field_provenance (
    entity_id  TEXT    NOT NULL,
    field      TEXT    NOT NULL,
    source     TEXT    NOT NULL,
    confidence REAL    NOT NULL,
    set_at     INTEGER NOT NULL,
    PRIMARY KEY (entity_id, field),
    FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_efp_entity_id ON entity_field_provenance(entity_id);
`;

/**
 * KG Test Environment
 * Contains all services and database connection for integration tests
 */
export interface KGTestEnvironment {
  db: Database.Database;
  dbService: any;
  entityService: EntityService;
  relationshipService: RelationshipService;
  searchService: SearchService;
  contactWorkflowService: ContactWorkflowService;
  entityMergeService: EntityMergeService;
  bulkImportService: BulkImportService;
  workflowExecutionService: WorkflowExecutionService;
  /** Creates Email/Phone/Company relations (Story 90.1 vCard import test). */
  contactRelationService: ContactRelationService;
}

/**
 * Setup KG test environment with in-memory database.
 *
 * @param options.graphChangePort - Port the entity and relationship facades
 *   announce committed writes through (Story 80.2); defaults to the no-op.
 */
export async function setupKGTestEnvironment(
  options: { graphChangePort?: GraphChangePort } = {}
): Promise<KGTestEnvironment> {
  // Create in-memory database with foreign keys enabled
  // Note: better-sqlite3 requires foreign_keys to be set immediately after connection
  const db = new Database(':memory:');

  // CRITICAL: Enable foreign key constraints using exec() before ANY other operations
  db.exec('PRAGMA foreign_keys = ON;');

  // Apply full KG schema
  db.exec(KG_SCHEMA);

  // EntityCacheService/ContactListService require the migrated cache table
  ensureMigratedContactListCacheTable(db);
  ensureMigratedContactSourceRecordsTable(db);
  ensureMigratedContactFieldPinsTable(db);
  ensureMigratedContactInteractionsTable(db);

  // Nested transactions on ONE depth counter, as on the production
  // `MainDatabaseService` (`NestedTransactionStack`): the outermost level is a
  // real transaction, every inner level a SAVEPOINT. The approval's
  // best-effort steps (DW-336) nest a savepoint inside the approval
  // transaction; a plain BEGIN here would throw "cannot start a transaction
  // within a transaction" where production nests.
  // REAL_TRANSACTION marks the outermost level; a name marks a SAVEPOINT
  // (also used when the connection is already inside a transaction this
  // stack did not open).
  const REAL_TRANSACTION = Symbol('real-transaction');
  type Level = typeof REAL_TRANSACTION | string;
  const levels: Level[] = [];
  const beginTransaction = () => {
    if (levels.length === 0 && !db.inTransaction) {
      db.prepare('BEGIN TRANSACTION').run();
      levels.push(REAL_TRANSACTION);
      return;
    }
    const savepoint = `kg_sp_${levels.length}`;
    db.prepare(`SAVEPOINT ${savepoint}`).run();
    levels.push(savepoint);
  };
  const commit = () => {
    const top = levels.at(-1);
    if (top === undefined || top === REAL_TRANSACTION) {
      db.prepare('COMMIT').run();
      levels.length = 0;
      return;
    }
    db.prepare(`RELEASE SAVEPOINT ${top}`).run();
    levels.pop();
  };
  // Like `NestedTransactionStack.rollback`: when SQLite already ended the
  // transaction there is nothing to undo, so the stack is reset instead.
  const rollback = () => {
    if (!db.inTransaction) {
      levels.length = 0;
      return;
    }
    const top = levels.at(-1);
    if (top === undefined || top === REAL_TRANSACTION) {
      levels.length = 0;
      db.prepare('ROLLBACK').run();
      return;
    }
    db.prepare(`ROLLBACK TO SAVEPOINT ${top}`).run();
    db.prepare(`RELEASE SAVEPOINT ${top}`).run();
    levels.pop();
  };
  const withTransaction = <T>(fn: () => T): T => {
    beginTransaction();
    try {
      const result = fn();
      commit();
      return result;
    } catch (error) {
      rollback();
      throw error;
    }
  };

  // Create database service wrapper with all required methods
  const dbService = {
    db,
    isConnected: () => true,
    initialize: async () => {},
    close: async () => {},
    shutdown: async () => {},
    // Transaction management methods for TransactionManager
    beginTransaction,
    commit,
    rollback,
    // The `IDatabaseAccess` names the approval workflow calls.
    commitTransaction: commit,
    rollbackTransaction: rollback,
    getTransactionDepth: () => levels.length,
    withTransaction,
    // Faithfully implement the IDatabaseAccess async API: forward bound
    // params to the prepared statement. The prior signatures dropped the
    // `params` argument, so any parameterized run/get (e.g. the dismissed
    // email blocklist writes/reads) threw "expects N bound parameters" and
    // was silently swallowed by the services' try/catch.
    run: (sql: string, params: unknown[] = []) =>
      db.prepare(sql).run(...(params as never[])),
    get: (sql: string, params: unknown[] = []) =>
      db.prepare(sql).get(...(params as never[])),
    all: (sql: string, params: unknown[] = []) =>
      db.prepare(sql).all(...(params as never[])),
    // `prepare` is part of IDatabaseAccess (see IDatabaseAccess.ts) and the
    // repository layer uses it directly — BlockingKeyRepository,
    // FieldProvenanceRepository and ContactSourceRecordRepository all call
    // `this.db.prepare(...)`. It was omitted here on the theory that a service
    // reaching for it "should fail loudly"; it did not fail loudly. The
    // create-path taps in ContactWorkflowFacade are best-effort and swallow the
    // throw into a `logger.warn`, so every test on this harness silently wrote
    // no contact_blocking_keys at all while still passing.
    prepare: (sql: string) => db.prepare(sql),
    // Type-only cast: the wrapper implements the subset of
    // IDatabaseAccess/DatabaseService these integration tests exercise. The
    // cast keeps the
    // standalone e2e-extension tsc project (which imports this file through the
    // LinkedIn server harness) compiling without widening the wrapper's runtime
    // surface.
  } as unknown as IDatabaseAccess & DatabaseService;

  // Initialize core KG services using facade factory pattern
  // This ensures all specialized sub-services are properly initialized
  const entityService = createEntityServiceFacade(db, undefined, {
    graphChangePort: options.graphChangePort,
  });
  await entityService.initialize();

  const relationshipService = createRelationshipServiceFacade(db, {
    graphChangePort: options.graphChangePort,
  });
  await relationshipService.initialize();

  const searchService = createSearchServiceFacade(db);
  await searchService.initialize();

  // Initialize supporting services
  const validationService = new ValidationService();
  const transactionManager = new TransactionManager(dbService);

  // Initialize ContactRelationService for contact workflow operations
  const contactRelationService = new ContactRelationService(
    dbService,
    entityService,
    relationshipService,
    searchService
  );
  await contactRelationService.initialize();

  // Initialize workflow services with all required dependencies
  const contactWorkflowService = new ContactWorkflowService({
    db: dbService,
    entityService,
    relationshipService,
    searchService,
    validationService,
    transactionManager,
    contactRelationService,
  });
  await contactWorkflowService.initialize();

  // Create repositories for EntityMergeService
  const mergeHistoryRepo = new MergeHistoryRepository(dbService);
  const snapshotRepo = new ContactSnapshotRepository(dbService);
  // FieldProvenanceRepository calls `db.prepare(...)` and, for DW-363's
  // `replaceForEntity`, `db.withTransaction(...)` directly (it does not extend
  // BaseRepository). `rawDatabaseAccess` gives it both over the raw
  // better-sqlite3 handle, matching the `IDatabaseAccess` contract.
  const fieldProvenanceRepo = new FieldProvenanceRepository(
    rawDatabaseAccess(db)
  );

  const deduplicationService = new DeduplicationService(dbService);
  await deduplicationService.initialize();

  const entityMergeService = new EntityMergeService(dbService, {
    entityService,
    relationshipService,
    transactionManager,
    mergeHistoryRepo,
    snapshotRepo,
    fieldProvenanceRepo,
    deduplicationService,
    graphChangePort: options.graphChangePort,
  });
  await entityMergeService.initialize();

  const bulkImportService = new BulkImportService(
    dbService,
    entityService,
    relationshipService,
    searchService,
    transactionManager
  );
  // DW-1294: wired like production (`initializeCSVImportServices`): the
  // app's matcher with the live source-record reader; keys from properties
  // only, as in production (DW-1299).
  // Unlike production, no AggregationRuleService: this schema has no
  // aggregation_rules table. import-dedup-parity re-wires import with it.
  const importSourceRecordRepo = new ContactSourceRecordRepository(
    rawDatabaseAccess(db)
  );
  bulkImportService.setContactDuplicateMatching({
    unifiedMatcher: new UnifiedDedupMatcher({
      sourceRecordRepo: importSourceRecordRepo,
    }),
    blockingKeys: createStoredStateBlockingKeyService(
      rawDatabaseAccess(db),
      importSourceRecordRepo
    ),
    loadContacts: async () => {
      const result = await entityService.searchEntities({ type: 'Contact' });
      if (!result.success || !result.data) {
        throw new Error(result.error || 'Could not read contacts');
      }
      return result.data as Entity[];
    },
  });
  await bulkImportService.initialize();

  const workflowExecutionService = new WorkflowExecutionService(
    dbService,
    entityService,
    relationshipService,
    searchService,
    transactionManager
  );
  await workflowExecutionService.initialize();

  return {
    db,
    dbService,
    entityService,
    relationshipService,
    searchService,
    contactWorkflowService,
    entityMergeService,
    bulkImportService,
    workflowExecutionService,
    contactRelationService,
  };
}

/**
 * Teardown KG test environment
 */
export async function teardownKGTestEnvironment(
  env: KGTestEnvironment
): Promise<void> {
  // Shutdown services
  await env.workflowExecutionService?.shutdown?.();
  await env.bulkImportService?.shutdown?.();
  await env.entityMergeService?.shutdown?.();
  await env.contactWorkflowService?.shutdown?.();
  await env.searchService?.shutdown?.();
  await env.relationshipService?.shutdown?.();
  await env.entityService?.shutdown?.();

  // Close database
  env.db.close();
}

/**
 * Clean all KG tables
 */
export function cleanKGTables(db: Database.Database): void {
  db.prepare('DELETE FROM observations').run();
  db.prepare('DELETE FROM relations').run();
  db.prepare('DELETE FROM entities').run();
}

/**
 * Get entity count by type
 */
export function getEntityCount(db: Database.Database, type?: string): number {
  if (type) {
    const result = db
      .prepare('SELECT COUNT(*) as count FROM entities WHERE type = ?')
      .get(type) as any;
    return result?.count ?? 0;
  }
  const result = db
    .prepare('SELECT COUNT(*) as count FROM entities')
    .get() as any;
  return result?.count ?? 0;
}

/**
 * Get relation count by type
 */
export function getRelationCount(
  db: Database.Database,
  relationType?: string
): number {
  if (relationType) {
    const result = db
      .prepare(
        'SELECT COUNT(*) as count FROM relations WHERE relation_type = ? AND is_current = 1'
      )
      .get(relationType) as any;
    return result?.count ?? 0;
  }
  const result = db
    .prepare('SELECT COUNT(*) as count FROM relations WHERE is_current = 1')
    .get() as any;
  return result?.count ?? 0;
}

/**
 * Get all entities of a specific type
 */
export function getAllEntitiesByType(
  db: Database.Database,
  type: string
): any[] {
  return db.prepare('SELECT * FROM entities WHERE type = ?').all(type);
}

/**
 * Get all relations for an entity
 */
export function getAllRelationsForEntity(
  db: Database.Database,
  entityId: string
): any[] {
  return db
    .prepare(
      'SELECT * FROM relations WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1'
    )
    .all(entityId, entityId);
}

/**
 * Verify foreign key constraints are enabled
 */
export function verifyForeignKeysEnabled(db: Database.Database): boolean {
  const result = db.pragma('foreign_keys') as any[];
  return result.length > 0 && result[0].foreign_keys === 1;
}

/**
 * Get performance stats for a database
 */
export function getDatabaseStats(db: Database.Database): {
  entityCount: number;
  relationCount: number;
  observationCount: number;
  entityTypes: Record<string, number>;
  relationTypes: Record<string, number>;
} {
  const entityCountResult = db
    .prepare('SELECT COUNT(*) as count FROM entities')
    .get() as any;
  const entityCount = entityCountResult?.count ?? 0;

  const relationCountResult = db
    .prepare('SELECT COUNT(*) as count FROM relations')
    .get() as any;
  const relationCount = relationCountResult?.count ?? 0;

  const observationCountResult = db
    .prepare('SELECT COUNT(*) as count FROM observations')
    .get() as any;
  const observationCount = observationCountResult?.count ?? 0;

  // Get entity type distribution
  const entityTypeRows = db
    .prepare('SELECT type, COUNT(*) as count FROM entities GROUP BY type')
    .all() as any[];
  const entityTypes: Record<string, number> = {};
  entityTypeRows.forEach((row) => {
    entityTypes[row.type] = row.count;
  });

  // Get relation type distribution
  const relationTypeRows = db
    .prepare(
      'SELECT relation_type, COUNT(*) as count FROM relations GROUP BY relation_type'
    )
    .all() as any[];
  const relationTypes: Record<string, number> = {};
  relationTypeRows.forEach((row) => {
    relationTypes[row.relation_type] = row.count;
  });

  return {
    entityCount,
    relationCount,
    observationCount,
    entityTypes,
    relationTypes,
  };
}
