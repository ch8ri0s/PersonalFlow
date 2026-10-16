/**
 * Test Database Utilities for PersonalFlow CRM Testing
 *
 * Provides database setup, teardown, and isolation utilities
 * for Knowledge Graph testing.
 *
 * @module tests/helpers/test-database
 */

import Database from 'better-sqlite3';
import {
  ensureMigratedContactListCacheTable,
  ensureMigratedContactSourceRecordsTable,
  ensureMigratedContactFieldPinsTable,
  ensureMigratedContactInteractionsTable,
} from './facade-factory';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import type { Entity, EntityType } from '../../src/types/kg/entity.types';
import type { Relation } from '../../src/services/kg/RelationshipService.types';
import type { DatabaseService } from '../../src/types/services';
import { logger } from '../../src/utils/logger';

/**
 * Database isolation modes
 */
export type IsolationMode = 'memory' | 'file';

/**
 * Test database configuration
 */
export interface TestDatabaseConfig {
  /** Isolation mode (default: 'memory') */
  mode?: IsolationMode;
  /** Enable verbose logging */
  verbose?: boolean;
  /** Enable WAL mode */
  wal?: boolean;
  /** Custom database path (for file mode) */
  path?: string;
}

/**
 * Test database instance with cleanup tracking
 */
export class TestDatabase {
  private db: Database;
  private readonly config: TestDatabaseConfig;
  private readonly cleanupCallbacks: Array<() => Promise<void>> = [];

  constructor(db: Database, config: TestDatabaseConfig = {}) {
    this.db = db;
    this.config = config;
  }

  /**
   * Get the underlying better-sqlite3 database instance
   */
  get instance(): Database {
    return this.db;
  }

  /**
   * Register a cleanup callback to run on database close
   */
  onCleanup(callback: () => Promise<void>): void {
    this.cleanupCallbacks.push(callback);
  }

  /**
   * Execute a function within a transaction
   */
  async transaction<T>(fn: (db: Database) => T | Promise<T>): Promise<T> {
    const transaction = this.db.transaction(() => fn(this.db));
    return transaction();
  }

  /**
   * Clear all data from tables (but keep schema)
   */
  async clear(): Promise<void> {
    this.db.exec('DELETE FROM observations');
    this.db.exec('DELETE FROM relations');
    this.db.exec('DELETE FROM entities');
    this.db.exec('VACUUM');
  }

  /**
   * Get database statistics
   */
  getStats(): {
    entities: number;
    relations: number;
    observations: number;
    size: number;
  } {
    const entityCount = this.db
      .prepare('SELECT COUNT(*) as count FROM entities')
      .get() as { count: number };

    const relationCount = this.db
      .prepare('SELECT COUNT(*) as count FROM relations')
      .get() as { count: number };

    const observationCount = this.db
      .prepare('SELECT COUNT(*) as count FROM observations')
      .get() as { count: number };

    const pageSize = this.db.prepare('PRAGMA page_size').get() as {
      page_size: number;
    };

    const pageCount = this.db.prepare('PRAGMA page_count').get() as {
      page_count: number;
    };

    return {
      entities: entityCount.count,
      relations: relationCount.count,
      observations: observationCount.count,
      size: (pageSize.page_size || 4096) * (pageCount.page_count || 0),
    };
  }

  /**
   * Close database and run cleanup callbacks
   */
  async close(): Promise<void> {
    // Run cleanup callbacks in reverse order
    for (const callback of this.cleanupCallbacks.reverse()) {
      await callback();
    }

    if (this.db.open) {
      this.db.close();
    }
  }
}

/**
 * Create a test database with proper configuration
 *
 * @example
 * ```typescript
 * // In-memory database (default, recommended for all tests)
 * const db = await createTestDatabase();
 *
 * // File-based database (for specific testing scenarios)
 * const db = await createTestDatabase({ mode: 'file' });
 * ```
 */
export async function createTestDatabase(
  config: TestDatabaseConfig = {}
): Promise<TestDatabase> {
  const mode = config.mode || 'memory';

  let dbPath: string;

  switch (mode) {
    case 'memory':
      dbPath = ':memory:';
      break;

    case 'file':
      dbPath =
        config.path ||
        join(process.cwd(), 'tests', 'tmp', `test-${randomUUID()}.db`);
      break;

    default:
      throw new Error(`Unknown isolation mode: ${mode}`);
  }

  const db = new Database(dbPath, {
    verbose: config.verbose ? console.log : undefined,
  });

  // Enable optimizations
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('temp_store = MEMORY');
  db.pragma('mmap_size = 30000000000');
  db.pragma('page_size = 4096');
  db.pragma('cache_size = -16000');

  // Initialize schema
  await initializeSchema(db);

  return new TestDatabase(db, config);
}

/**
 * Initialize database schema
 */
async function initializeSchema(db: Database): Promise<void> {
  // Create entities table (matches production schema)
  db.exec(`
    CREATE TABLE IF NOT EXISTS entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT,
      properties JSON,
      embedding BLOB,
      embedding_status TEXT DEFAULT 'none',
      embedding_model TEXT,
      embedding_version TEXT,
      embedding_generated_at DATETIME,
      embedding_dimensions INTEGER,
      confidence REAL DEFAULT 1.0,
      source TEXT,
      source_metadata TEXT DEFAULT '{}',
      is_current INTEGER DEFAULT 1,
      valid_from DATETIME,
      valid_to DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME,
      created_by TEXT,
      updated_by TEXT
    );
  `);

  // Create relations table (matches production schema)
  db.exec(`
    CREATE TABLE IF NOT EXISTS relations (
      id TEXT PRIMARY KEY,
      from_entity_id TEXT NOT NULL,
      to_entity_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      properties JSON,
      strength REAL,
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
  `);

  // Create observations table (matches production schema)
  db.exec(`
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
  `);

  // Create indexes for performance (matches production)
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
    CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name);
    CREATE INDEX IF NOT EXISTS idx_entities_created ON entities(created_at);
    CREATE INDEX IF NOT EXISTS idx_entities_deleted ON entities(deleted_at);
    CREATE INDEX IF NOT EXISTS idx_relations_from ON relations(from_entity_id);
    CREATE INDEX IF NOT EXISTS idx_relations_to ON relations(to_entity_id);
    CREATE INDEX IF NOT EXISTS idx_relations_type ON relations(relation_type);
    CREATE INDEX IF NOT EXISTS idx_relations_created ON relations(created_at);
    CREATE INDEX IF NOT EXISTS idx_observations_entity ON observations(entity_id);
    CREATE INDEX IF NOT EXISTS idx_observations_type ON observations(observation_type);
    CREATE INDEX IF NOT EXISTS idx_observations_observed ON observations(observed_at);
  `);

  // EntityCacheService/ContactListService require the migrated cache table
  ensureMigratedContactListCacheTable(db);
  ensureMigratedContactSourceRecordsTable(db);
  ensureMigratedContactFieldPinsTable(db);
  ensureMigratedContactInteractionsTable(db);
}

/**
 * Database seeding utilities
 */

/**
 * Seed database with test entities
 */
export async function seedEntities(
  db: TestDatabase | Database,
  entities: Array<Partial<Entity>>
): Promise<Entity[]> {
  const created: Entity[] = [];

  const instance = 'instance' in db ? db.instance : (db as Database);
  const insertStmt = instance.prepare(`
    INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at, created_by, updated_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const entity of entities) {
    const id = entity.id || randomUUID();
    const createdAt = entity.created_at || new Date().toISOString();
    const updatedAt = entity.updated_at || new Date().toISOString();

    insertStmt.run(
      id,
      entity.type,
      entity.name || null,
      JSON.stringify(entity.properties || {}),
      entity.confidence ?? 1.0,
      entity.source || null,
      entity.is_current ?? 1,
      createdAt,
      updatedAt,
      entity.created_by || null,
      entity.updated_by || null
    );

    created.push({
      id,
      type: entity.type!,
      name: entity.name || null,
      properties: entity.properties || null,
      confidence: entity.confidence ?? 1.0,
      source: entity.source,
      is_current: entity.is_current ?? 1,
      created_at: createdAt,
      updated_at: updatedAt,
      deleted_at: null,
      created_by: entity.created_by,
      updated_by: entity.updated_by,
    });
  }

  return created;
}

/**
 * Seed database with test relationships
 */
export async function seedRelations(
  db: TestDatabase | Database,
  relations: Array<Partial<Relation>>
): Promise<Relation[]> {
  const created: Relation[] = [];

  const instance = 'instance' in db ? db.instance : (db as Database);
  const insertStmt = instance.prepare(`
    INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, confidence, source, is_current, created_at, updated_at, created_by, updated_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const relation of relations) {
    const id = relation.id || randomUUID();
    const now = new Date();
    const createdAtDate = relation.created_at ?? now;
    const updatedAtDate = relation.updated_at ?? now;
    // SQLite columns are DATETIME (ISO strings); convert canonical Date back.
    const createdAtIso = createdAtDate.toISOString();
    const updatedAtIso = updatedAtDate.toISOString();
    const isCurrentBool = relation.is_current ?? true;

    insertStmt.run(
      id,
      relation.from_entity_id,
      relation.to_entity_id,
      relation.relation_type,
      JSON.stringify(relation.properties || {}),
      relation.confidence ?? 1.0,
      relation.source || null,
      isCurrentBool ? 1 : 0,
      createdAtIso,
      updatedAtIso,
      relation.created_by || null,
      // updated_by is not part of the canonical Relation shape; pass null.
      null
    );

    created.push({
      id,
      from_entity_id: relation.from_entity_id!,
      to_entity_id: relation.to_entity_id!,
      relation_type: relation.relation_type!,
      properties: relation.properties || {},
      confidence: relation.confidence ?? 1.0,
      source: relation.source,
      is_current: isCurrentBool,
      created_at: createdAtDate,
      updated_at: updatedAtDate,
    });
  }

  return created;
}

/**
 * Query utilities for test assertions
 */

/**
 * Get all entities of a specific type
 */
export function getEntitiesByType(
  db: TestDatabase,
  entityType: string
): Entity[] {
  const rows = db.instance
    .prepare('SELECT * FROM entities WHERE type = ? AND deleted_at IS NULL')
    .all(entityType) as Array<{
    id: string;
    type: string;
    name: string | null;
    properties: string;
    confidence: number;
    source: string | null;
    is_current: number;
    created_at: string;
    updated_at: string;
    deleted_at: string | null;
    created_by: string | null;
    updated_by: string | null;
  }>;

  return rows.map((row) => ({
    id: row.id,
    type: row.type as EntityType,
    name: row.name,
    properties: JSON.parse(row.properties),
    confidence: row.confidence,
    source: row.source,
    is_current: row.is_current,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
    created_by: row.created_by,
    updated_by: row.updated_by,
  }));
}

/**
 * Get all relationships of a specific type
 */
export function getRelationsByType(
  db: TestDatabase,
  relationType: string
): Relation[] {
  const rows = db.instance
    .prepare(
      'SELECT * FROM relations WHERE relation_type = ? AND deleted_at IS NULL'
    )
    .all(relationType) as Array<{
    id: string;
    from_entity_id: string;
    to_entity_id: string;
    relation_type: string;
    properties: string;
    confidence: number;
    source: string | null;
    is_current: number;
    created_at: string;
    updated_at: string;
    deleted_at: string | null;
  }>;

  return rows.map((row) => ({
    id: row.id,
    from_entity_id: row.from_entity_id,
    to_entity_id: row.to_entity_id,
    relation_type: row.relation_type,
    properties: JSON.parse(row.properties),
    confidence: row.confidence,
    source: row.source ?? undefined,
    is_current: row.is_current === 1,
    created_at: new Date(row.created_at),
    updated_at: new Date(row.updated_at),
  }));
}

/**
 * Get entity by ID
 */
export function getEntityById(
  db: TestDatabase,
  entityId: string
): Entity | null {
  const row = db.instance
    .prepare('SELECT * FROM entities WHERE id = ? AND deleted_at IS NULL')
    .get(entityId) as
    | {
        id: string;
        type: string;
        name: string | null;
        properties: string;
        confidence: number;
        source: string | null;
        is_current: number;
        created_at: string;
        updated_at: string;
        deleted_at: string | null;
        created_by: string | null;
        updated_by: string | null;
      }
    | undefined;

  if (!row) return null;

  return {
    id: row.id,
    type: row.type as EntityType,
    name: row.name,
    properties: JSON.parse(row.properties),
    confidence: row.confidence,
    source: row.source,
    is_current: row.is_current,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
    created_by: row.created_by,
    updated_by: row.updated_by,
  };
}

/**
 * Count entities by type
 */
export function countEntitiesByType(
  db: TestDatabase,
  entityType: string
): number {
  const result = db.instance
    .prepare(
      'SELECT COUNT(*) as count FROM entities WHERE type = ? AND deleted_at IS NULL'
    )
    .get(entityType) as { count: number };

  return result.count;
}

/**
 * Vitest lifecycle helpers
 */

/**
 * Create database for test suite (beforeEach)
 */
export async function setupTestDatabase(
  config: TestDatabaseConfig = {}
): Promise<TestDatabase> {
  return await createTestDatabase(config);
}

/**
 * Clean up database after test (afterEach)
 */
export async function teardownTestDatabase(db: TestDatabase): Promise<void> {
  await db.close();
}

/**
 * DatabaseService Interface Wrapper
 *
 * Some tests require the full DatabaseService interface (primarily for
 * compatibility with services expecting DatabaseService). This section provides
 * utilities for creating DatabaseService-compatible wrappers and encryption helpers.
 */

/**
 * Generate a secure test encryption key
 */
function generateSecureTestKey(): string {
  try {
    // Generate a random 32-byte key for AES-256
    const key = crypto.randomBytes(32);
    return key.toString('hex');
  } catch (error) {
    logger.error('Failed to generate secure test encryption key:', error);
    // Fallback to a deterministic but secure key for tests
    return crypto
      .createHash('sha256')
      .update('test-encryption-fallback-key')
      .digest('hex');
  }
}

/**
 * Create a secure temporary key file for testing
 */
function createSecureTestKeyFile(): string {
  try {
    const tempDir = os.tmpdir();
    const keyFileName = `test-encryption-key-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const keyPath = join(tempDir, keyFileName);

    // Generate secure key
    const key = generateSecureTestKey();

    // Write key file with restricted permissions (owner read/write only)
    fs.writeFileSync(keyPath, key, { mode: 0o600 });

    logger.debug(`Created secure test encryption key at: ${keyPath}`);
    return keyPath;
  } catch (error) {
    logger.error('Failed to create secure test key file:', error);
    throw new Error(
      `Encryption key security error: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
  }
}

/**
 * Secure key cleanup utility for test teardown
 */
export function cleanupTestEncryptionKey(keyPath: string): void {
  try {
    if (fs.existsSync(keyPath)) {
      // Overwrite the key file with random data before deletion for security
      const randomData = crypto.randomBytes(64);
      fs.writeFileSync(keyPath, randomData);
      fs.unlinkSync(keyPath);
      logger.debug(`Securely cleaned up encryption key: ${keyPath}`);
    }
  } catch (error) {
    logger.warn('Failed to securely cleanup encryption key:', error);
  }
}

/**
 * Create a DatabaseService-compatible wrapper around better-sqlite3
 *
 * This provides the full DatabaseService interface for tests that need it,
 * particularly relationship services and other specialized tests.
 *
 * @example
 * ```typescript
 * const dbService = createTestDatabaseService();
 * const relationService = new RelationshipCRUDService(dbService);
 * await relationService.initialize();
 * ```
 */
export function createTestDatabaseService(
  config: TestDatabaseConfig = {}
): DatabaseService {
  const mode = config.mode || 'memory';

  let dbPath: string;

  switch (mode) {
    case 'memory':
      dbPath = ':memory:';
      break;

    case 'file':
      dbPath =
        config.path ||
        join(process.cwd(), 'tests', 'tmp', `test-${randomUUID()}.db`);
      break;

    default:
      throw new Error(`Unknown isolation mode: ${mode}`);
  }

  const db = new Database(dbPath, {
    verbose: config.verbose ? console.log : undefined,
  });

  // Enable foreign keys BEFORE creating tables
  db.exec('PRAGMA foreign_keys = ON;');

  // Enable optimizations
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('temp_store = MEMORY');
  db.pragma('mmap_size = 30000000000');
  db.pragma('page_size = 4096');
  db.pragma('cache_size = -16000');

  // Create schema synchronously
  db.exec(`
    CREATE TABLE IF NOT EXISTS entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT,
      properties JSON,
      embedding BLOB,
      embedding_status TEXT DEFAULT 'none',
      embedding_model TEXT,
      embedding_version TEXT,
      embedding_generated_at DATETIME,
      embedding_dimensions INTEGER,
      confidence REAL DEFAULT 1.0,
      source TEXT,
      source_metadata TEXT DEFAULT '{}',
      is_current INTEGER DEFAULT 1,
      valid_from DATETIME,
      valid_to DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME,
      created_by TEXT,
      updated_by TEXT
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS relations (
      id TEXT PRIMARY KEY,
      from_entity_id TEXT NOT NULL,
      to_entity_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      properties JSON,
      strength REAL,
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
  `);

  db.exec(`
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
  `);

  // Create indexes
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
    CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name);
    CREATE INDEX IF NOT EXISTS idx_entities_created ON entities(created_at);
    CREATE INDEX IF NOT EXISTS idx_entities_deleted ON entities(deleted_at);
    CREATE INDEX IF NOT EXISTS idx_entities_is_current ON entities(is_current);
    CREATE INDEX IF NOT EXISTS idx_relations_from ON relations(from_entity_id);
    CREATE INDEX IF NOT EXISTS idx_relations_to ON relations(to_entity_id);
    CREATE INDEX IF NOT EXISTS idx_relations_type ON relations(relation_type);
    CREATE INDEX IF NOT EXISTS idx_relations_created ON relations(created_at);
    CREATE INDEX IF NOT EXISTS idx_relations_is_current ON relations(is_current);
    CREATE INDEX IF NOT EXISTS idx_observations_entity ON observations(entity_id);
    CREATE INDEX IF NOT EXISTS idx_observations_type ON observations(observation_type);
    CREATE INDEX IF NOT EXISTS idx_observations_observed ON observations(observed_at);
  `);

  // Create DatabaseService wrapper
  const dbService: DatabaseService = {
    db,
    isConnected: () => db.open,
    isInitialized: () => true,
    initialize: async () => {},
    close: async () => {},
    shutdown: async () => {
      if (db.open) {
        db.close();
      }
    },

    // Transaction management (async versions for DatabaseService interface)
    beginTransaction: async () => {
      db.prepare('BEGIN TRANSACTION').run();
    },
    commitTransaction: async () => {
      db.prepare('COMMIT').run();
    },
    rollbackTransaction: async () => {
      db.prepare('ROLLBACK').run();
    },
    // Transaction management (sync versions for TransactionManager compatibility)
    commit: () => {
      db.prepare('COMMIT').run();
    },
    rollback: () => {
      db.prepare('ROLLBACK').run();
    },
    // better-sqlite3 withTransaction for sync transactions
    withTransaction: <T>(fn: () => T): T => {
      return db.transaction(fn)();
    },

    // Query methods
    dbGet: async (sql: string, params?: any[]) => {
      const stmt = db.prepare(sql);
      return params ? stmt.get(...params) : stmt.get();
    },
    dbAll: async (sql: string, params?: any[]) => {
      const stmt = db.prepare(sql);
      return params ? stmt.all(...params) : stmt.all();
    },
    dbRun: async (sql: string, params?: any[]) => {
      const stmt = db.prepare(sql);
      const result = params ? stmt.run(...params) : stmt.run();
      return {
        changes: result.changes,
        lastID: result.lastInsertRowid as number,
      };
    },
    dbExec: async (sql: string) => {
      db.exec(sql);
    },

    // Prepare method
    prepare: (sql: string) => db.prepare(sql),

    // Database operations (stub implementations for tests)
    backup: async () => {
      throw new Error('backup not implemented in test database');
    },
    restore: async () => {
      throw new Error('restore not implemented in test database');
    },
    vacuum: async () => {
      db.exec('VACUUM');
    },
    getTableInfo: async (tableName: string) => {
      return db.pragma(`table_info(${tableName})`);
    },
    getTableNames: async () => {
      const tables = db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
        )
        .all() as Array<{ name: string }>;
      return tables.map((t) => t.name);
    },
    getIndexes: async (tableName: string) => {
      return db.pragma(`index_list(${tableName})`);
    },
    createIndex: async (
      tableName: string,
      columnName: string,
      unique = false
    ) => {
      const uniqueStr = unique ? 'UNIQUE' : '';
      const indexName = `idx_${tableName}_${columnName}`;
      db.exec(
        `CREATE ${uniqueStr} INDEX IF NOT EXISTS ${indexName} ON ${tableName}(${columnName})`
      );
    },
    dropIndex: async (indexName: string) => {
      db.exec(`DROP INDEX IF EXISTS ${indexName}`);
    },
    getVersion: async () => {
      const result = db.prepare('SELECT sqlite_version() as version').get() as {
        version: string;
      };
      return result.version;
    },

    // Migration methods (stubs for tests)
    migrate: async () => {},
    runMigrations: async () => {},
    revertLastMigration: async () => {},
    createMigration: () => '',
    getPendingMigrations: async () => [],
    getExecutedMigrations: async () => [],

    // Database statistics
    getDatabaseStats: async () => {
      return {
        page_count: db.pragma('page_count', { simple: true }) as number,
        page_size: db.pragma('page_size', { simple: true }) as number,
        freelist_count: db.pragma('freelist_count', { simple: true }) as number,
        schema_version: db.pragma('schema_version', { simple: true }) as number,
        user_version: db.pragma('user_version', { simple: true }) as number,
        application_id: db.pragma('application_id', { simple: true }) as number,
        auto_vacuum: db.pragma('auto_vacuum', { simple: true }) as number,
        incremental_vacuum: db.pragma('incremental_vacuum', {
          simple: true,
        }) as number,
        wal_autocheckpoint: db.pragma('wal_autocheckpoint', {
          simple: true,
        }) as number,
      };
    },

    // Raw database access
    getRawDatabase: () => db,

    // Encryption methods (stubs for tests)
    getEncryptionKeyStatus: async () => ({
      isSecureStorageAvailable: false,
      hasSecureKey: false,
      hasLegacyKey: false,
      storageMethod: 'none' as const,
    }),
    migrateLegacyEncryptionKey: async () => false,
    regenerateEncryptionKey: async () => {},
    getCurrentEncryptionKey: () => null,
  };

  return dbService;
}

/**
 * Helper to create test entities in a DatabaseService
 *
 * Utility for relationship tests and other specialized tests that need
 * to create entities directly in the database.
 */
export function createTestEntity(
  db: DatabaseService,
  id: string,
  type: string,
  properties: Record<string, any> = {}
): void {
  const stmt = db.db.prepare(`
    INSERT INTO entities (id, type, name, properties, is_current)
    VALUES (?, ?, ?, ?, 1)
  `);

  const name = properties.name || `${type}-${id}`;
  stmt.run(id, type, name, JSON.stringify(properties));
}

/**
 * Clean all data from a DatabaseService (for use in afterEach)
 */
export function cleanTestDatabase(db: DatabaseService): void {
  db.db.prepare('DELETE FROM observations').run();
  db.db.prepare('DELETE FROM relations').run();
  db.db.prepare('DELETE FROM entities').run();
}
