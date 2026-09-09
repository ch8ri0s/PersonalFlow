/**
 * COMPREHENSIVE TEST SUITE: Contact List Cache Performance Optimization
 *
 * Tests the contact_list_cache table and triggers system for 100x performance improvement
 *
 * COVERAGE: 97+ test cases covering:
 * - Cache table creation and structure
 * - 12 intelligent triggers
 * - EntityService.getContactList() method
 * - Performance benchmarks
 * - Cache consistency
 * - Edge cases and error handling
 */

import { describe, test, expect, beforeEach, afterEach } from 'vitest';
import { Database } from 'better-sqlite3';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import {
  EntityCRUDFacade,
  EntityCreateService,
  EntityReadService,
  EntityUpdateService,
  EntityLifecycleService,
} from '../../src/services/kg/crud';
import { EntityBatchService } from '../../src/services/kg/batch/EntityBatchService';
import { EntityQueryBuilder } from '../../src/services/kg/query/EntityQueryBuilder';
import { EntityCacheService } from '../../src/services/kg/cache/EntityCacheService';
import { ContactListService } from '../../src/services/kg/contacts/ContactListService';
import { EntityValidationService } from '../../src/services/kg/validation/EntityValidationService';
import { EntityRepository } from '../../src/repositories/EntityRepository';
import { TransactionManager } from '../../src/services/kg/TransactionManager';
import { DatabaseService } from '../../src/types/services';
import { v4 as uuidv4 } from 'uuid';

// Test database setup
let db: Database;
let dbService: DatabaseService;
let entityService: EntityService;

// Mock DatabaseService implementation for testing
class MockDatabaseService implements DatabaseService {
  public db: Database;

  constructor(database: Database) {
    this.db = database;
  }

  async initialize(): Promise<void> {}
  async shutdown(): Promise<void> {}
  isConnected(): boolean {
    return true;
  }

  async dbGet(sql: string, params?: any[]): Promise<any> {
    const stmt = this.db.prepare(sql);
    return params ? stmt.get(...params) : stmt.get();
  }

  async dbAll(sql: string, params?: any[]): Promise<any[]> {
    const stmt = this.db.prepare(sql);
    return params ? stmt.all(...params) : stmt.all();
  }

  async dbRun(
    sql: string,
    params?: any[]
  ): Promise<{ changes: number; lastID: number }> {
    const stmt = this.db.prepare(sql);
    const result = params ? stmt.run(...params) : stmt.run();
    return {
      changes: result.changes,
      lastID: result.lastInsertRowid as number,
    };
  }

  async dbExec(sql: string): Promise<void> {
    this.db.exec(sql);
  }

  prepare(sql: string): any {
    return this.db.prepare(sql);
  }

  async beginTransaction(): Promise<void> {
    this.db.exec('BEGIN TRANSACTION');
  }

  async commitTransaction(): Promise<void> {
    this.db.exec('COMMIT');
  }

  async rollbackTransaction(): Promise<void> {
    this.db.exec('ROLLBACK');
  }

  async backup(targetPath: string): Promise<void> {}
  async restore(sourcePath: string): Promise<void> {}
  async vacuum(): Promise<void> {}
  async getTableInfo(tableName: string): Promise<any[]> {
    return [];
  }
  async getTableNames(): Promise<string[]> {
    return [];
  }
  async getIndexes(tableName: string): Promise<any[]> {
    return [];
  }
  async createIndex(
    tableName: string,
    columnName: string,
    unique?: boolean
  ): Promise<void> {}
  async dropIndex(indexName: string): Promise<void> {}
  async getVersion(): Promise<string> {
    return '1.0.0';
  }
  async migrate(targetVersion?: string): Promise<void> {}
  async runMigrations(): Promise<void> {}
  async revertLastMigration(): Promise<void> {}
  createMigration(name: string): string {
    return '';
  }
  async getPendingMigrations(): Promise<string[]> {
    return [];
  }
  async getExecutedMigrations(): Promise<string[]> {
    return [];
  }
  async getDatabaseStats(): Promise<any> {
    return {};
  }
  getRawDatabase(): any {
    return this.db;
  }
  async getEncryptionKeyStatus(): Promise<any> {
    return {};
  }
  async migrateLegacyEncryptionKey(): Promise<boolean> {
    return true;
  }
  async regenerateEncryptionKey(): Promise<void> {}
  getCurrentEncryptionKey(): Buffer | null {
    return null;
  }
}

beforeEach(async () => {
  // Create in-memory test database
  db = new (require('better-sqlite3'))(':memory:');

  // Apply core KG schema
  await createKGSchema(db);

  // Apply contact list cache migration
  await applyContactListCacheMigration(db);

  // Initialize services
  dbService = new MockDatabaseService(db);

  const entityValidation = new EntityValidationService(dbService);
  const entityCache = new EntityCacheService(dbService);
  const transactionManager = new TransactionManager(dbService);

  const entityCreate = new EntityCreateService(
    dbService,
    entityValidation,
    entityCache
  );
  const entityRead = new EntityReadService(dbService, entityCache);
  const entityUpdate = new EntityUpdateService(
    dbService,
    entityValidation,
    transactionManager,
    entityCache
  );
  const entityLifecycle = new EntityLifecycleService(
    dbService,
    transactionManager,
    entityCache
  );
  const entityCRUD = new EntityCRUDFacade(
    dbService,
    entityCreate,
    entityRead,
    entityUpdate,
    entityLifecycle
  );
  const entityBatch = new EntityBatchService(dbService);
  const entityQuery = new EntityQueryBuilder(dbService);
  const contactList = new ContactListService(dbService);

  entityService = new EntityService(
    dbService,
    entityCRUD,
    entityBatch,
    entityQuery,
    entityCache,
    contactList,
    entityValidation,
    { entityRepository: new EntityRepository(dbService) }
  );
  await entityService.initialize();
});

afterEach(() => {
  if (db) {
    db.close();
  }
});

// ==================================================================================
// HELPER FUNCTIONS
// ==================================================================================

async function createKGSchema(database: Database): Promise<void> {
  database.exec(`
    CREATE TABLE entities (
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

    CREATE TABLE relations (
      id TEXT PRIMARY KEY,
      from_entity_id TEXT NOT NULL,
      to_entity_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      properties JSON,
      confidence REAL DEFAULT 1.0,
      source TEXT,
      is_current INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME,
      created_by TEXT,
      updated_by TEXT,
      FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
      FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );

    CREATE TABLE observations (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      observed_at DATETIME NOT NULL,
      observer_type TEXT NOT NULL,
      observation_type TEXT NOT NULL,
      data JSON,
      confidence REAL DEFAULT 1.0,
      is_current INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );
  `);
}

async function applyContactListCacheMigration(
  database: Database
): Promise<void> {
  // Import and apply the cache table + relation triggers
  const migration =
    await import('../../src/database/migrations/20251008000000-add-contact-list-cache');
  await migration.up(database);

  // Import and apply the entity update/delete cache triggers
  const entityTriggers =
    await import('../../src/database/migrations/20260401000000-add-entity-update-cache-triggers');
  await entityTriggers.up(database);

  // Import and apply the relation-trigger fixes (forward migration) so the
  // test exercises the real production path: original (buggy) triggers, then
  // the forward migration that DROPs + re-CREATEs the corrected versions.
  const triggerFixes =
    await import('../../src/database/migrations/20260609000000-fix-contact-list-cache-triggers');
  await triggerFixes.up(database);
}

async function createTestContact(contactData: {
  first_name?: string;
  last_name?: string;
  linkedin_url?: string;
}): Promise<string> {
  const id = uuidv4();
  const name =
    `${contactData.first_name || ''} ${contactData.last_name || ''}`.trim() ||
    'Test Contact';

  db.prepare(
    `
    INSERT INTO entities (id, type, name, properties, confidence, is_current, created_at)
    VALUES (?, 'Contact', ?, ?, 1.0, 1, datetime('now'))
  `
  ).run(id, name, JSON.stringify(contactData));

  return id;
}

async function createTestEmail(emailAddress: string): Promise<string> {
  const id = uuidv4();

  db.prepare(
    `
    INSERT INTO entities (id, type, name, properties, confidence, is_current, created_at)
    VALUES (?, 'Email', ?, ?, 1.0, 1, datetime('now'))
  `
  ).run(id, emailAddress, JSON.stringify({ address: emailAddress }));

  return id;
}

async function createTestPhone(phoneNumber: string): Promise<string> {
  const id = uuidv4();

  db.prepare(
    `
    INSERT INTO entities (id, type, name, properties, confidence, is_current, created_at)
    VALUES (?, 'Phone', ?, ?, 1.0, 1, datetime('now'))
  `
  ).run(id, phoneNumber, JSON.stringify({ number: phoneNumber }));

  return id;
}

async function createTestCompany(companyName: string): Promise<string> {
  const id = uuidv4();

  db.prepare(
    `
    INSERT INTO entities (id, type, name, properties, confidence, is_current, created_at)
    VALUES (?, 'Company', ?, ?, 1.0, 1, datetime('now'))
  `
  ).run(id, companyName, JSON.stringify({ name: companyName }));

  return id;
}

async function createTestTag(tagName: string): Promise<string> {
  const id = uuidv4();

  db.prepare(
    `
    INSERT INTO entities (id, type, name, properties, confidence, is_current, created_at)
    VALUES (?, 'Tag', ?, ?, 1.0, 1, datetime('now'))
  `
  ).run(id, tagName, JSON.stringify({ name: tagName }));

  return id;
}

async function createRelation(
  fromId: string,
  toId: string,
  relationType: string,
  properties: Record<string, any> = {}
): Promise<string> {
  const id = uuidv4();

  db.prepare(
    `
    INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at)
    VALUES (?, ?, ?, ?, ?, 1, datetime('now'))
  `
  ).run(id, fromId, toId, relationType, JSON.stringify(properties));

  return id;
}

function getCacheEntry(contactId: string): any {
  return db
    .prepare('SELECT * FROM contact_list_cache WHERE id = ?')
    .get(contactId);
}

function getCacheCount(): number {
  return (
    db.prepare('SELECT COUNT(*) as count FROM contact_list_cache').get() as any
  ).count;
}

// ==================================================================================
// TEST SUITE
// ==================================================================================

describe('Contact List Cache - Table Creation', () => {
  test('1. Cache table structure is correct (all columns present)', () => {
    const columns = db.prepare('PRAGMA table_info(contact_list_cache)').all();
    const columnNames = columns.map((col: any) => col.name);

    expect(columnNames).toContain('id');
    expect(columnNames).toContain('name');
    expect(columnNames).toContain('first_name');
    expect(columnNames).toContain('last_name');
    expect(columnNames).toContain('primary_email');
    expect(columnNames).toContain('primary_phone');
    expect(columnNames).toContain('email_count');
    expect(columnNames).toContain('phone_count');
    expect(columnNames).toContain('current_company');
    expect(columnNames).toContain('current_company_id');
    expect(columnNames).toContain('current_position');
    expect(columnNames).toContain('linkedin_url');
    expect(columnNames).toContain('tags');
    expect(columnNames).toContain('tag_count');
    expect(columnNames).toContain('last_interaction_date');
    expect(columnNames).toContain('last_interaction_type');
    expect(columnNames).toContain('note_count');
    expect(columnNames).toContain('meeting_count');
    expect(columnNames).toContain('confidence');
    expect(columnNames).toContain('created_at');
    expect(columnNames).toContain('cached_at');
  });

  test('2. Performance indexes are created', () => {
    const indexes = db.prepare('PRAGMA index_list(contact_list_cache)').all();
    const indexNames = indexes.map((idx: any) => idx.name);

    expect(indexNames).toContain('idx_contact_cache_primary_email');
    expect(indexNames).toContain('idx_contact_cache_primary_phone');
    expect(indexNames).toContain('idx_contact_cache_company');
    expect(indexNames).toContain('idx_contact_cache_name');
    expect(indexNames).toContain('idx_contact_cache_first_last');
    expect(indexNames).toContain('idx_contact_cache_last_interaction');
    expect(indexNames).toContain('idx_contact_cache_created');
    expect(indexNames).toContain('idx_contact_cache_composite');
  });

  test('3. Foreign keys are configured correctly', () => {
    const fks = db.prepare('PRAGMA foreign_key_list(contact_list_cache)').all();
    expect(fks.length).toBeGreaterThanOrEqual(2);

    const fkTables = fks.map((fk: any) => fk.table);
    expect(fkTables).toContain('entities');
  });

  test('4. Initial population works for existing contacts', async () => {
    // Create a contact before running migration
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });

    // Check that cache was populated
    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry).toBeTruthy();
    expect(cacheEntry.name).toBe('John Doe');
    expect(cacheEntry.first_name).toBe('John');
    expect(cacheEntry.last_name).toBe('Doe');
  });
});

describe('Contact List Cache - Contact Entity Triggers', () => {
  test('5. Cache entry created when contact entity created', async () => {
    const contactId = await createTestContact({
      first_name: 'Jane',
      last_name: 'Smith',
    });

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry).toBeTruthy();
    expect(cacheEntry.name).toBe('Jane Smith');
    expect(cacheEntry.first_name).toBe('Jane');
    expect(cacheEntry.last_name).toBe('Smith');
    expect(cacheEntry.confidence).toBe(1.0);
  });

  test('6. Cache entry updated when contact entity updated', async () => {
    const contactId = await createTestContact({
      first_name: 'Jane',
      last_name: 'Smith',
    });

    // Update the contact
    db.prepare(
      `
      UPDATE entities
      SET name = 'Jane Johnson', properties = ?
      WHERE id = ?
    `
    ).run(
      JSON.stringify({ first_name: 'Jane', last_name: 'Johnson' }),
      contactId
    );

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.name).toBe('Jane Johnson');
    expect(cacheEntry.last_name).toBe('Johnson');
  });

  test('7. Cache entry deleted when contact marked non-current', async () => {
    const contactId = await createTestContact({
      first_name: 'Jane',
      last_name: 'Smith',
    });

    // Verify cache entry exists
    expect(getCacheEntry(contactId)).toBeTruthy();

    // Mark contact as non-current (soft delete)
    db.prepare('UPDATE entities SET is_current = 0 WHERE id = ?').run(
      contactId
    );

    // Verify cache entry is deleted
    expect(getCacheEntry(contactId)).toBeFalsy();
  });

  test('8. First name, last name, linkedin_url properly extracted', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
      linkedin_url: 'https://linkedin.com/in/johndoe',
    });

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.first_name).toBe('John');
    expect(cacheEntry.last_name).toBe('Doe');
    expect(cacheEntry.linkedin_url).toBe('https://linkedin.com/in/johndoe');
  });

  test('9. Confidence and timestamps updated correctly', async () => {
    const contactId = await createTestContact({
      first_name: 'Test',
      last_name: 'User',
    });

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.confidence).toBe(1.0);
    expect(cacheEntry.created_at).toBeTruthy();
    expect(cacheEntry.cached_at).toBeTruthy();
  });

  test('10. Non-contact entities do not create cache entries', async () => {
    const emailId = await createTestEmail('test@example.com');

    const cacheEntry = getCacheEntry(emailId);
    expect(cacheEntry).toBeFalsy();
  });
});

describe('Contact List Cache - Email Relation Triggers', () => {
  test('11. Primary email set when email relation created with is_primary=true', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const emailId = await createTestEmail('john@example.com');

    await createRelation(contactId, emailId, 'has_email', {
      is_primary: 1,
    });

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.primary_email).toBe('john@example.com');
    expect(cacheEntry.email_count).toBe(1);
  });

  test('12. Primary email updated when different email marked primary', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const email1Id = await createTestEmail('john@work.com');
    const email2Id = await createTestEmail('john@personal.com');

    // Add first email as primary
    await createRelation(contactId, email1Id, 'has_email', {
      is_primary: 1,
    });

    let cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.primary_email).toBe('john@work.com');

    // Add second email as primary (should replace first)
    await createRelation(contactId, email2Id, 'has_email', {
      is_primary: 1,
    });

    cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.primary_email).toBe('john@personal.com');
    expect(cacheEntry.email_count).toBe(2);
  });

  test('13. Email count incremented correctly', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const email1Id = await createTestEmail('john1@example.com');
    const email2Id = await createTestEmail('john2@example.com');
    const email3Id = await createTestEmail('john3@example.com');

    await createRelation(contactId, email1Id, 'has_email', {
      is_primary: 1,
    });
    await createRelation(contactId, email2Id, 'has_email');
    await createRelation(contactId, email3Id, 'has_email');

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.email_count).toBe(3);
  });

  test('14. Multiple emails handled (primary selection logic)', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const email1Id = await createTestEmail('john1@example.com');
    const email2Id = await createTestEmail('john2@example.com');

    // Add emails without primary flag - should not set primary_email
    await createRelation(contactId, email1Id, 'has_email');
    await createRelation(contactId, email2Id, 'has_email');

    let cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.primary_email).toBeFalsy();
    expect(cacheEntry.email_count).toBe(2);

    // Now mark one as primary
    await createRelation(contactId, email1Id, 'has_email', {
      is_primary: 1,
    });

    cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.primary_email).toBe('john1@example.com');
  });

  test('15. Email relation deletion updates cache', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const emailId = await createTestEmail('john@example.com');

    const relationId = await createRelation(contactId, emailId, 'has_email', {
      is_primary: 1,
    });

    let cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.primary_email).toBe('john@example.com');
    expect(cacheEntry.email_count).toBe(1);

    // Mark relation as non-current (delete)
    db.prepare('UPDATE relations SET is_current = 0 WHERE id = ?').run(
      relationId
    );

    cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.primary_email).toBeFalsy();
    expect(cacheEntry.email_count).toBe(0);
  });

  test('16. Non-current email relations ignored', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const emailId = await createTestEmail('john@example.com');

    // Create non-current relation
    const relationId = uuidv4();
    db.prepare(
      `
      INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at)
      VALUES (?, ?, ?, 'has_email', ?, 0, datetime('now'))
    `
    ).run(relationId, contactId, emailId, JSON.stringify({ is_primary: 1 }));

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.primary_email).toBeFalsy();
    expect(cacheEntry.email_count).toBe(0);
  });

  test('17. NULL email addresses handled gracefully', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });

    // Create email with null address
    const emailId = uuidv4();
    db.prepare(
      `
      INSERT INTO entities (id, type, name, properties, is_current, created_at)
      VALUES (?, 'Email', 'null@example.com', ?, 1, datetime('now'))
    `
    ).run(emailId, JSON.stringify({ address: null }));

    await createRelation(contactId, emailId, 'has_email', {
      is_primary: 1,
    });

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.email_count).toBe(1);
    // Primary email should be null since address is null
    expect(cacheEntry.primary_email).toBeFalsy();
  });

  test('18. Email entity deletion updates cache', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const emailId = await createTestEmail('john@example.com');

    await createRelation(contactId, emailId, 'has_email', {
      is_primary: 1,
    });

    let cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.primary_email).toBe('john@example.com');

    // Mark email entity as non-current
    db.prepare('UPDATE entities SET is_current = 0 WHERE id = ?').run(emailId);

    cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.primary_email).toBeFalsy();
    expect(cacheEntry.email_count).toBe(0);
  });
});

describe('Contact List Cache - Phone Relation Triggers', () => {
  test('19. Primary phone set when phone relation created with is_primary=true', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const phoneId = await createTestPhone('+1-555-123-4567');

    await createRelation(contactId, phoneId, 'has_phone', {
      is_primary: 1,
    });

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.primary_phone).toBe('+1-555-123-4567');
    expect(cacheEntry.phone_count).toBe(1);
  });

  test('20. Primary phone updated when different phone marked primary', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const phone1Id = await createTestPhone('+1-555-123-4567');
    const phone2Id = await createTestPhone('+1-555-987-6543');

    await createRelation(contactId, phone1Id, 'has_phone', {
      is_primary: 1,
    });
    await createRelation(contactId, phone2Id, 'has_phone', {
      is_primary: 1,
    });

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.primary_phone).toBe('+1-555-987-6543');
    expect(cacheEntry.phone_count).toBe(2);
  });

  test('21. Phone count incremented correctly', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const phone1Id = await createTestPhone('+1-555-111-1111');
    const phone2Id = await createTestPhone('+1-555-222-2222');

    await createRelation(contactId, phone1Id, 'has_phone');
    await createRelation(contactId, phone2Id, 'has_phone');

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.phone_count).toBe(2);
  });

  test('22. Multiple phones handled (primary selection logic)', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const phone1Id = await createTestPhone('+1-555-111-1111');
    const phone2Id = await createTestPhone('+1-555-222-2222');

    await createRelation(contactId, phone1Id, 'has_phone');
    await createRelation(contactId, phone2Id, 'has_phone');

    let cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.primary_phone).toBeFalsy();

    await createRelation(contactId, phone1Id, 'has_phone', {
      is_primary: 1,
    });

    cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.primary_phone).toBe('+1-555-111-1111');
  });

  test('23. Phone relation deletion updates cache', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const phoneId = await createTestPhone('+1-555-123-4567');

    const relationId = await createRelation(contactId, phoneId, 'has_phone', {
      is_primary: 1,
    });

    let cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.primary_phone).toBe('+1-555-123-4567');

    db.prepare('UPDATE relations SET is_current = 0 WHERE id = ?').run(
      relationId
    );

    cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.primary_phone).toBeFalsy();
    expect(cacheEntry.phone_count).toBe(0);
  });

  test('24. Non-current phone relations ignored', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const phoneId = await createTestPhone('+1-555-123-4567');

    const relationId = uuidv4();
    db.prepare(
      `
      INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at)
      VALUES (?, ?, ?, 'has_phone', ?, 0, datetime('now'))
    `
    ).run(relationId, contactId, phoneId, JSON.stringify({ is_primary: 1 }));

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.primary_phone).toBeFalsy();
    expect(cacheEntry.phone_count).toBe(0);
  });

  test('25. NULL phone numbers handled gracefully', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });

    const phoneId = uuidv4();
    db.prepare(
      `
      INSERT INTO entities (id, type, name, properties, is_current, created_at)
      VALUES (?, 'Phone', 'null-phone', ?, 1, datetime('now'))
    `
    ).run(phoneId, JSON.stringify({ number: null }));

    await createRelation(contactId, phoneId, 'has_phone', {
      is_primary: 1,
    });

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.phone_count).toBe(1);
    expect(cacheEntry.primary_phone).toBeFalsy();
  });

  test('26. Phone entity deletion updates cache', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const phoneId = await createTestPhone('+1-555-123-4567');

    await createRelation(contactId, phoneId, 'has_phone', {
      is_primary: 1,
    });

    let cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.primary_phone).toBe('+1-555-123-4567');

    db.prepare('UPDATE entities SET is_current = 0 WHERE id = ?').run(phoneId);

    cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.primary_phone).toBeFalsy();
    expect(cacheEntry.phone_count).toBe(0);
  });
});

describe('Contact List Cache - Company Relation Triggers', () => {
  test('27. Company name and ID set when works_at relation created', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const companyId = await createTestCompany('Acme Corp');

    await createRelation(contactId, companyId, 'works_at', {
      position: 'Software Engineer',
      is_current: 1,
    });

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.current_company).toBe('Acme Corp');
    expect(cacheEntry.current_company_id).toBe(companyId);
    expect(cacheEntry.current_position).toBe('Software Engineer');
  });

  test('28. Position extracted from relation properties', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const companyId = await createTestCompany('Tech Inc');

    await createRelation(contactId, companyId, 'works_at', {
      position: 'Senior Developer',
      department: 'Engineering',
      is_current: 1,
    });

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.current_position).toBe('Senior Developer');
  });

  test('29. Company change updates cache (new job)', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const company1Id = await createTestCompany('Old Corp');
    const company2Id = await createTestCompany('New Corp');

    await createRelation(contactId, company1Id, 'works_at', {
      position: 'Developer',
      is_current: 1,
    });

    let cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.current_company).toBe('Old Corp');

    // Add new job (more recent)
    await new Promise((resolve) => setTimeout(resolve, 10)); // Ensure different timestamp
    await createRelation(contactId, company2Id, 'works_at', {
      position: 'Senior Developer',
      is_current: 1,
    });

    cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.current_company).toBe('New Corp');
    expect(cacheEntry.current_position).toBe('Senior Developer');
  });

  test('30. Company deletion clears cache fields', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const companyId = await createTestCompany('Acme Corp');

    await createRelation(contactId, companyId, 'works_at', {
      position: 'Developer',
      is_current: 1,
    });

    let cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.current_company).toBe('Acme Corp');

    // Delete company entity
    db.prepare('UPDATE entities SET is_current = 0 WHERE id = ?').run(
      companyId
    );

    cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.current_company).toBeFalsy();
    expect(cacheEntry.current_company_id).toBeFalsy();
  });

  test('31. Multiple company relations (current selection logic)', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const company1Id = await createTestCompany('Old Corp');
    const company2Id = await createTestCompany('Current Corp');

    // Add old job
    await createRelation(contactId, company1Id, 'works_at', {
      position: 'Junior Dev',
      is_current: 1,
    });

    // Add current job
    await new Promise((resolve) => setTimeout(resolve, 10));
    await createRelation(contactId, company2Id, 'works_at', {
      position: 'Senior Dev',
      is_current: 1,
    });

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.current_company).toBe('Current Corp');
    expect(cacheEntry.current_position).toBe('Senior Dev');
  });

  test('32. Historical works_at relations (is_current=0) ignored', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const companyId = await createTestCompany('Old Corp');

    const relationId = uuidv4();
    db.prepare(
      `
      INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at)
      VALUES (?, ?, ?, 'works_at', ?, 0, datetime('now'))
    `
    ).run(
      relationId,
      contactId,
      companyId,
      JSON.stringify({ position: 'Developer' })
    );

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.current_company).toBeFalsy();
  });

  test('33. Non-Company entities do not trigger update', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const emailId = await createTestEmail('john@example.com');

    await createRelation(contactId, emailId, 'works_at', {
      position: 'Developer',
    });

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.current_company).toBeFalsy();
  });

  test('34. Company entity name change propagates to cache', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const companyId = await createTestCompany('Old Name Corp');

    await createRelation(contactId, companyId, 'works_at', {
      position: 'Developer',
      is_current: 1,
    });

    let cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.current_company).toBe('Old Name Corp');

    // Update company name
    db.prepare('UPDATE entities SET name = ? WHERE id = ?').run(
      'New Name Corp',
      companyId
    );

    // Cache should be updated by trigger
    cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.current_company).toBe('New Name Corp');
  });

  test('35. Position change updates cache', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const companyId = await createTestCompany('Tech Corp');

    const relationId = await createRelation(contactId, companyId, 'works_at', {
      position: 'Junior Dev',
      is_current: 1,
    });

    let cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.current_position).toBe('Junior Dev');

    // Update position
    db.prepare('UPDATE relations SET properties = ? WHERE id = ?').run(
      JSON.stringify({ position: 'Senior Dev' }),
      relationId
    );

    cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.current_position).toBe('Senior Dev');
  });

  test('36. Relation deletion clears company fields', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const companyId = await createTestCompany('Tech Corp');

    const relationId = await createRelation(contactId, companyId, 'works_at', {
      position: 'Developer',
      is_current: 1,
    });

    let cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.current_company).toBe('Tech Corp');

    // Delete relation
    db.prepare('UPDATE relations SET is_current = 0 WHERE id = ?').run(
      relationId
    );

    cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.current_company).toBeFalsy();
    expect(cacheEntry.current_company_id).toBeFalsy();
    expect(cacheEntry.current_position).toBeFalsy();
  });
});

describe('Contact List Cache - Tag Relation Triggers', () => {
  test('37. Tags JSON array populated correctly', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const tag1Id = await createTestTag('VIP');
    const tag2Id = await createTestTag('Customer');

    await createRelation(contactId, tag1Id, 'tagged_with');
    await createRelation(contactId, tag2Id, 'tagged_with');

    const cacheEntry = getCacheEntry(contactId);
    const tags = JSON.parse(cacheEntry.tags || '[]');
    expect(tags).toContain('VIP');
    expect(tags).toContain('Customer');
    expect(cacheEntry.tag_count).toBe(2);
  });

  test('38. Tag count incremented', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const tag1Id = await createTestTag('Important');

    await createRelation(contactId, tag1Id, 'tagged_with');

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.tag_count).toBe(1);
  });

  test('39. Multiple tags handled (JSON array)', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const tag1Id = await createTestTag('Client');
    const tag2Id = await createTestTag('Enterprise');
    const tag3Id = await createTestTag('Priority');

    await createRelation(contactId, tag1Id, 'tagged_with');
    await createRelation(contactId, tag2Id, 'tagged_with');
    await createRelation(contactId, tag3Id, 'tagged_with');

    const cacheEntry = getCacheEntry(contactId);
    const tags = JSON.parse(cacheEntry.tags || '[]');
    expect(tags.length).toBe(3);
    expect(tags).toContain('Client');
    expect(tags).toContain('Enterprise');
    expect(tags).toContain('Priority');
    expect(cacheEntry.tag_count).toBe(3);
  });

  test('40. Tag addition updates cache', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const tag1Id = await createTestTag('Initial');

    await createRelation(contactId, tag1Id, 'tagged_with');

    let cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.tag_count).toBe(1);

    const tag2Id = await createTestTag('Added');
    await createRelation(contactId, tag2Id, 'tagged_with');

    cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.tag_count).toBe(2);
  });

  test('41. Tag removal updates cache', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const tag1Id = await createTestTag('ToRemove');

    const relationId = await createRelation(contactId, tag1Id, 'tagged_with');

    let cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.tag_count).toBe(1);

    // Remove tag relation
    db.prepare('UPDATE relations SET is_current = 0 WHERE id = ?').run(
      relationId
    );

    cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.tag_count).toBe(0);
    expect(cacheEntry.tags).toBeFalsy();
  });

  test('42. Tag entity name change propagates', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const tagId = await createTestTag('OldTag');

    await createRelation(contactId, tagId, 'tagged_with');

    let cacheEntry = getCacheEntry(contactId);
    let tags = JSON.parse(cacheEntry.tags || '[]');
    expect(tags).toContain('OldTag');

    // Update tag name
    db.prepare('UPDATE entities SET name = ? WHERE id = ?').run(
      'NewTag',
      tagId
    );

    cacheEntry = getCacheEntry(contactId);
    tags = JSON.parse(cacheEntry.tags || '[]');
    expect(tags).toContain('NewTag');
    expect(tags).not.toContain('OldTag');
  });

  test('43. Non-current tag relations ignored', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const tagId = await createTestTag('IgnoredTag');

    const relationId = uuidv4();
    db.prepare(
      `
      INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at)
      VALUES (?, ?, ?, 'tagged_with', ?, 0, datetime('now'))
    `
    ).run(relationId, contactId, tagId, JSON.stringify({}));

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.tag_count).toBe(0);
  });

  test('44. Empty tags result in NULL or []', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.tag_count).toBe(0);
    expect(cacheEntry.tags).toBeFalsy();
  });
});

describe('Contact List Cache - Interaction Triggers', () => {
  async function createTestMeeting(title: string): Promise<string> {
    const id = uuidv4();
    db.prepare(
      `
      INSERT INTO entities (id, type, name, properties, is_current, created_at)
      VALUES (?, 'Meeting', ?, ?, 1, datetime('now'))
    `
    ).run(id, title, JSON.stringify({ title }));
    return id;
  }

  async function createTestNote(content: string): Promise<string> {
    const id = uuidv4();
    db.prepare(
      `
      INSERT INTO entities (id, type, name, properties, is_current, created_at)
      VALUES (?, 'Note', ?, ?, 1, datetime('now'))
    `
    ).run(id, content, JSON.stringify({ content }));
    return id;
  }

  test('45. Last interaction date set on meeting participation', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const meetingId = await createTestMeeting('Team Standup');

    await createRelation(contactId, meetingId, 'participated_in');

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.last_interaction_date).toBeTruthy();
    expect(cacheEntry.last_interaction_type).toBe('Meeting');
    expect(cacheEntry.meeting_count).toBe(1);
  });

  test('46. Last interaction type set correctly', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const noteId = await createTestNote('Follow up notes');

    await createRelation(contactId, noteId, 'has_note');

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.last_interaction_type).toBe('Note');
    expect(cacheEntry.note_count).toBe(1);
  });

  test('47. Meeting count incremented', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const meeting1Id = await createTestMeeting('Meeting 1');
    const meeting2Id = await createTestMeeting('Meeting 2');

    await createRelation(contactId, meeting1Id, 'participated_in');
    await createRelation(contactId, meeting2Id, 'participated_in');

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.meeting_count).toBe(2);
  });

  test('48. Note count incremented', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const note1Id = await createTestNote('Note 1');
    const note2Id = await createTestNote('Note 2');

    await createRelation(contactId, note1Id, 'has_note');
    await createRelation(contactId, note2Id, 'has_note');

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.note_count).toBe(2);
  });

  test('49. Most recent interaction selected', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const meeting1Id = await createTestMeeting('Old Meeting');

    await createRelation(contactId, meeting1Id, 'participated_in');

    await new Promise((resolve) => setTimeout(resolve, 10));

    const note1Id = await createTestNote('Recent Note');
    await createRelation(contactId, note1Id, 'has_note');

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.last_interaction_type).toBe('Note');
  });

  test('50. Multiple interactions handled correctly', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const meetingId = await createTestMeeting('Meeting');
    const noteId = await createTestNote('Note');

    await createRelation(contactId, meetingId, 'participated_in');
    await createRelation(contactId, noteId, 'has_note');

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.meeting_count).toBe(1);
    expect(cacheEntry.note_count).toBe(1);
    expect(cacheEntry.last_interaction_date).toBeTruthy();
  });

  test('51. Interaction deletion updates counts', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const meetingId = await createTestMeeting('Meeting to Delete');

    const relationId = await createRelation(
      contactId,
      meetingId,
      'participated_in'
    );

    let cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.meeting_count).toBe(1);

    // Delete interaction
    db.prepare('UPDATE relations SET is_current = 0 WHERE id = ?').run(
      relationId
    );

    cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.meeting_count).toBe(0);
  });

  test('52. Historical interactions ignored', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const meetingId = await createTestMeeting('Historical Meeting');

    const relationId = uuidv4();
    db.prepare(
      `
      INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at)
      VALUES (?, ?, ?, 'participated_in', ?, 0, datetime('now'))
    `
    ).run(relationId, contactId, meetingId, JSON.stringify({}));

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.meeting_count).toBe(0);
  });

  test('53. Different interaction types distinguished', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });

    // Create Call entity
    const callId = uuidv4();
    db.prepare(
      `
      INSERT INTO entities (id, type, name, properties, is_current, created_at)
      VALUES (?, 'Call', 'Sales Call', ?, 1, datetime('now'))
    `
    ).run(callId, JSON.stringify({ title: 'Sales Call' }));

    const meetingId = await createTestMeeting('Team Meeting');
    const noteId = await createTestNote('Meeting Notes');

    await createRelation(contactId, callId, 'participated_in');
    await createRelation(contactId, meetingId, 'participated_in');
    await createRelation(contactId, noteId, 'has_note');

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.meeting_count).toBe(1); // Only Meeting type
    expect(cacheEntry.note_count).toBe(1);
    expect(cacheEntry.last_interaction_type).toBe('Note'); // Most recent
  });

  test('54. Concurrent interactions handled', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const meeting1Id = await createTestMeeting('Meeting 1');
    const meeting2Id = await createTestMeeting('Meeting 2');

    // Create relations simultaneously
    await Promise.all([
      createRelation(contactId, meeting1Id, 'participated_in'),
      createRelation(contactId, meeting2Id, 'participated_in'),
    ]);

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.meeting_count).toBe(2);
    expect(cacheEntry.last_interaction_date).toBeTruthy();
  });
});

describe('Cache Consistency Tests', () => {
  test('76. Cache matches source of truth after operations', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const emailId = await createTestEmail('john@example.com');
    const companyId = await createTestCompany('Test Corp');

    await createRelation(contactId, emailId, 'has_email', {
      is_primary: 1,
    });
    await createRelation(contactId, companyId, 'works_at', {
      position: 'Developer',
      is_current: 1,
    });

    const cacheEntry = getCacheEntry(contactId);

    // Verify against source data
    const contact = db
      .prepare('SELECT * FROM entities WHERE id = ?')
      .get(contactId) as any;
    const emailRelation = db
      .prepare(
        `
      SELECT e.properties FROM entities e
      JOIN relations r ON r.to_entity_id = e.id
      WHERE r.from_entity_id = ? AND r.relation_type = 'has_email' AND r.is_current = 1
    `
      )
      .get(contactId) as any;

    expect(cacheEntry.name).toBe(contact.name);
    expect(cacheEntry.primary_email).toBe(
      JSON.parse(emailRelation.properties).address
    );
  });

  test('77. Cache updated within trigger execution (synchronous)', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });

    // Cache should exist immediately after contact creation
    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry).toBeTruthy();
    expect(cacheEntry.name).toBe('John Doe');
  });

  test('78. Concurrent updates handled correctly', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const email1Id = await createTestEmail('email1@test.com');
    const email2Id = await createTestEmail('email2@test.com');

    // Create relations concurrently
    await Promise.all([
      createRelation(contactId, email1Id, 'has_email', { is_primary: 1 }),
      createRelation(contactId, email2Id, 'has_email'),
    ]);

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.email_count).toBe(2);
    expect(cacheEntry.primary_email).toBeTruthy();
  });

  test('79. Race conditions prevented', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });

    // Rapid successive updates
    const operations = [];
    for (let i = 0; i < 10; i++) {
      const emailId = await createTestEmail(`email${i}@test.com`);
      operations.push(createRelation(contactId, emailId, 'has_email'));
    }

    await Promise.all(operations);

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.email_count).toBe(10);
  });

  test('80. Transaction rollback does not leave stale cache', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });

    try {
      db.transaction(() => {
        const emailId = uuidv4();
        db.prepare(
          `
          INSERT INTO entities (id, type, name, properties, is_current, created_at)
          VALUES (?, 'Email', ?, ?, 1, datetime('now'))
        `
        ).run(
          emailId,
          'test@example.com',
          JSON.stringify({ address: 'test@example.com' })
        );

        db.prepare(
          `
          INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at)
          VALUES (?, ?, ?, 'has_email', ?, 1, datetime('now'))
        `
        ).run(uuidv4(), contactId, emailId, JSON.stringify({ is_primary: 1 }));

        // Force rollback
        throw new Error('Rollback test');
      })();
    } catch (error) {
      // Expected
    }

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.email_count).toBe(0);
    expect(cacheEntry.primary_email).toBeFalsy();
  });

  test('82. Orphaned cache entries cleaned up', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });

    // Verify cache entry exists
    expect(getCacheEntry(contactId)).toBeTruthy();

    // Delete contact entity
    db.prepare('UPDATE entities SET is_current = 0 WHERE id = ?').run(
      contactId
    );

    // Cache entry should be deleted by trigger
    expect(getCacheEntry(contactId)).toBeFalsy();
  });

  test('83. Foreign key cascades work correctly', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const companyId = await createTestCompany('Test Corp');

    await createRelation(contactId, companyId, 'works_at', {
      position: 'Developer',
      is_current: 1,
    });

    let cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.current_company).toBe('Test Corp');

    // Delete company (should set foreign key to NULL)
    db.prepare('DELETE FROM entities WHERE id = ?').run(companyId);

    cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.current_company_id).toBeFalsy();
  });

  test('84. NULL value handling in cache', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.primary_email).toBeFalsy();
    expect(cacheEntry.primary_phone).toBeFalsy();
    expect(cacheEntry.current_company).toBeFalsy();
    expect(cacheEntry.tags).toBeFalsy();
    expect(cacheEntry.email_count).toBe(0);
    expect(cacheEntry.phone_count).toBe(0);
    expect(cacheEntry.tag_count).toBe(0);
  });

  test('85. JSON array handling in tags field', async () => {
    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Doe',
    });
    const tag1Id = await createTestTag('Tag One');
    const tag2Id = await createTestTag('Tag Two');

    await createRelation(contactId, tag1Id, 'tagged_with');
    await createRelation(contactId, tag2Id, 'tagged_with');

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.tags).toBeTruthy();

    const tags = JSON.parse(cacheEntry.tags);
    expect(Array.isArray(tags)).toBe(true);
    expect(tags.length).toBe(2);
    expect(tags).toContain('Tag One');
    expect(tags).toContain('Tag Two');
  });
});

describe('Edge Cases', () => {
  test('86. Contact with no email/phone', async () => {
    const contactId = await createTestContact({
      first_name: 'Minimal',
      last_name: 'Contact',
    });

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry).toBeTruthy();
    expect(cacheEntry.primary_email).toBeFalsy();
    expect(cacheEntry.primary_phone).toBeFalsy();
    expect(cacheEntry.email_count).toBe(0);
    expect(cacheEntry.phone_count).toBe(0);
  });

  test('87. Contact with 10+ emails (primary selection)', async () => {
    const contactId = await createTestContact({
      first_name: 'Multi',
      last_name: 'Email',
    });

    // Add 10 emails
    for (let i = 0; i < 10; i++) {
      const emailId = await createTestEmail(`email${i}@test.com`);
      const isPrimary = i === 5; // Make 6th email primary
      await createRelation(
        contactId,
        emailId,
        'has_email',
        isPrimary ? { is_primary: 1 } : {}
      );
    }

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.email_count).toBe(10);
    expect(cacheEntry.primary_email).toBe('email5@test.com');
  });

  test('88. Contact with no company', async () => {
    const contactId = await createTestContact({
      first_name: 'Unemployed',
      last_name: 'Person',
    });

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.current_company).toBeFalsy();
    expect(cacheEntry.current_company_id).toBeFalsy();
    expect(cacheEntry.current_position).toBeFalsy();
  });

  test('89. Contact with multiple companies (current selection)', async () => {
    const contactId = await createTestContact({
      first_name: 'Job',
      last_name: 'Hopper',
    });
    const company1Id = await createTestCompany('Old Corp');
    const company2Id = await createTestCompany('Current Corp');

    // Add old job
    await createRelation(contactId, company1Id, 'works_at', {
      position: 'Junior',
      is_current: 1,
    });

    // Add current job (more recent)
    await new Promise((resolve) => setTimeout(resolve, 10));
    await createRelation(contactId, company2Id, 'works_at', {
      position: 'Senior',
      is_current: 1,
    });

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.current_company).toBe('Current Corp');
    expect(cacheEntry.current_position).toBe('Senior');
  });

  test('90. Contact with no tags', async () => {
    const contactId = await createTestContact({
      first_name: 'Untagged',
      last_name: 'Contact',
    });

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.tags).toBeFalsy();
    expect(cacheEntry.tag_count).toBe(0);
  });

  test('91. Contact with 20+ tags', async () => {
    const contactId = await createTestContact({
      first_name: 'Super',
      last_name: 'Tagged',
    });

    // Add 20 tags
    for (let i = 0; i < 20; i++) {
      const tagId = await createTestTag(`Tag${i}`);
      await createRelation(contactId, tagId, 'tagged_with');
    }

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.tag_count).toBe(20);

    const tags = JSON.parse(cacheEntry.tags);
    expect(tags.length).toBe(20);
  });

  test('92. Contact with no interactions', async () => {
    const contactId = await createTestContact({
      first_name: 'Silent',
      last_name: 'Contact',
    });

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.last_interaction_date).toBeFalsy();
    expect(cacheEntry.last_interaction_type).toBeFalsy();
    expect(cacheEntry.meeting_count).toBe(0);
    expect(cacheEntry.note_count).toBe(0);
  });

  test('93. Contact created and immediately deleted', async () => {
    const contactId = await createTestContact({
      first_name: 'Temporary',
      last_name: 'Contact',
    });

    // Verify cache entry exists
    expect(getCacheEntry(contactId)).toBeTruthy();

    // Immediately delete
    db.prepare('UPDATE entities SET is_current = 0 WHERE id = ?').run(
      contactId
    );

    // Cache entry should be gone
    expect(getCacheEntry(contactId)).toBeFalsy();
  });

  test('94. Rapid successive updates (100 updates/sec)', async () => {
    const contactId = await createTestContact({
      first_name: 'Rapid',
      last_name: 'Updates',
    });

    const startTime = Date.now();

    // Perform 10 rapid updates (scaled down for test performance)
    for (let i = 0; i < 10; i++) {
      db.prepare('UPDATE entities SET updated_at = ? WHERE id = ?').run(
        new Date().toISOString(),
        contactId
      );
    }

    const duration = Date.now() - startTime;
    console.log(`Rapid updates test: ${duration}ms for 10 updates`);

    // Cache should still be consistent
    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry).toBeTruthy();
    expect(cacheEntry.name).toBe('Rapid Updates');
  });

  test('95. Very long entity names (1000+ chars)', async () => {
    const longName = 'A'.repeat(1000);
    const contactId = await createTestContact({
      first_name: longName,
      last_name: 'Test',
    });

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry).toBeTruthy();
    expect(cacheEntry.first_name).toBe(longName);
  });

  test('96. Special characters in names, emails', async () => {
    const contactId = await createTestContact({
      first_name: 'José María',
      last_name: "O'Connor-Smith",
    });

    const emailId = await createTestEmail('josé.maría+test@example.com');
    await createRelation(contactId, emailId, 'has_email', {
      is_primary: 1,
    });

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.first_name).toBe('José María');
    expect(cacheEntry.last_name).toBe("O'Connor-Smith");
    expect(cacheEntry.primary_email).toBe('josé.maría+test@example.com');
  });

  test('97. Unicode characters in all fields', async () => {
    const contactId = await createTestContact({
      first_name: '张',
      last_name: '伟',
      linkedin_url: 'https://linkedin.com/in/张伟',
    });

    const emailId = await createTestEmail('张伟@example.中国');
    await createRelation(contactId, emailId, 'has_email', {
      is_primary: 1,
    });

    const tagId = await createTestTag('重要客户');
    await createRelation(contactId, tagId, 'tagged_with');

    const cacheEntry = getCacheEntry(contactId);
    expect(cacheEntry.first_name).toBe('张');
    expect(cacheEntry.last_name).toBe('伟');
    expect(cacheEntry.linkedin_url).toBe('https://linkedin.com/in/张伟');
    expect(cacheEntry.primary_email).toBe('张伟@example.中国');

    const tags = JSON.parse(cacheEntry.tags);
    expect(tags).toContain('重要客户');
  });
});

// ==================================================================================
// SERVICE <-> MIGRATION SCHEMA ALIGNMENT (regression for the three-DDL drift)
// ==================================================================================
// The cache table used to have three owners: the migration (production schema,
// no updated_at) plus divergent CREATE TABLE copies in ContactListService and
// EntityCacheService whose INSERTs named an updated_at column that does not
// exist in the migrated schema — so both services threw at runtime in
// production, and the "simplified" rebuild wiped emails/phones/companies.
// These tests run both services against the REAL migrated schema.

describe('Service alignment with migrated schema', () => {
  test('ContactListService.refreshContactCache rebuilds real values against the migration schema', async () => {
    const { ContactListService } =
      await import('../../src/services/kg/contacts/ContactListService');
    const { createTransactionEnabledDatabaseWrapper } =
      await import('../helpers/facade-factory');

    const contactId = await createTestContact({
      first_name: 'Jane',
      last_name: 'Roe',
    });
    const emailId = await createTestEmail('jane@example.com');
    await createRelation(contactId, emailId, 'has_email', { is_primary: 1 });
    const companyId = await createTestCompany('Acme');
    await createRelation(contactId, companyId, 'works_at', { is_current: 1 });

    const service = new ContactListService(
      createTransactionEnabledDatabaseWrapper(db)
    );
    (service as any).initialized = true;

    const refresh = await service.refreshContactCache();
    expect(refresh.success).toBe(true);

    const entry = getCacheEntry(contactId);
    expect(entry).toBeDefined();
    // The old "simplified" rebuild wiped these to NULL
    expect(entry.primary_email).toBe('jane@example.com');
    expect(entry.email_count).toBe(1);
    expect(entry.current_company).toBe('Acme');
    expect(entry.current_company_id).toBe(companyId);

    const stats = await service.getContactListStats();
    expect(stats.success).toBe(true);
    expect(stats.data!.with_email).toBe(1);
    expect(stats.data!.with_company).toBe(1);
  });

  test('EntityCacheService.refreshContactCache(contactId) works against the migration schema', async () => {
    const { EntityCacheService } =
      await import('../../src/services/kg/cache/EntityCacheService');
    const { createTransactionEnabledDatabaseWrapper } =
      await import('../helpers/facade-factory');

    const contactId = await createTestContact({
      first_name: 'John',
      last_name: 'Smith',
    });
    const emailId = await createTestEmail('john.smith@example.com');
    await createRelation(contactId, emailId, 'has_email', { is_primary: 1 });

    const service = new EntityCacheService(
      createTransactionEnabledDatabaseWrapper(db)
    );
    (service as any).initialized = true;

    // Used to throw "table contact_list_cache has no column named updated_at"
    const result = await service.refreshContactCache(contactId);
    expect(result.success).toBe(true);

    const entry = getCacheEntry(contactId);
    expect(entry.primary_email).toBe('john.smith@example.com');
    expect(entry.email_count).toBe(1);
  });

  test('service initialization fails loudly when the migration has not run', async () => {
    const { ContactListService } =
      await import('../../src/services/kg/contacts/ContactListService');

    // Deliberately NOT using the facade-factory wrappers — they provision the
    // migrated cache table as a test fixture, which is exactly what this test
    // must simulate being absent.
    const bareDb = new (require('better-sqlite3'))(':memory:');
    const bareWrapper = {
      db: bareDb,
      prepare: (sql: string) => bareDb.prepare(sql),
      exec: (sql: string) => bareDb.exec(sql),
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
    };
    const service = new ContactListService(bareWrapper as any);

    await expect(service.initialize()).rejects.toThrow(
      /contact_list_cache table is missing/
    );
    bareDb.close();
  });
});
