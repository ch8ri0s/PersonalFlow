import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import Database from 'better-sqlite3';
import { SearchServiceFacade as SearchService } from '../../../src/services/kg/SearchServiceFacade';
import { EntityService } from '../../../src/services/kg/EntityServiceFacade';
import type { DatabaseService } from '../../../src/types/services';

// Mock logger
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  },
}));

describe('Service Initialization - Minimal Test', () => {
  let db: DatabaseService;
  let sqliteDb: Database.Database;
  let entityService: EntityService;
  let searchService: SearchService;

  beforeAll(async () => {
    // Create in-memory database
    sqliteDb = new Database(':memory:');

    // Create minimal schema
    sqliteDb.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT,
        properties JSON,
        is_current INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    db = {
      db: sqliteDb,
      isConnected: () => true,
      initialize: async () => Promise.resolve(),
      dbGet: async (sql: string) => sqliteDb.prepare(sql).get(),
    } as DatabaseService;

    // Test service initialization
    entityService = new EntityService(db);
    searchService = new SearchService(db);

    console.log('Initializing EntityService...');
    await entityService.initialize();
    console.log('✅ EntityService initialized');

    console.log('Initializing SearchService...');
    await searchService.initialize();
    console.log('✅ SearchService initialized');
  });

  afterAll(() => {
    if (sqliteDb) {
      sqliteDb.close();
    }
  });

  it('should initialize services without errors', () => {
    expect(entityService.isInitialized()).toBe(true);
    expect(searchService.isInitialized()).toBe(true);
  });

  it('should not have race conditions on multiple initialize calls', async () => {
    // Reset services
    (entityService as any).initialized = false;
    (searchService as any).initialized = false;

    // Call initialize multiple times concurrently
    const promises = [
      entityService.initialize(),
      entityService.initialize(),
      entityService.initialize(),
      searchService.initialize(),
      searchService.initialize(),
      searchService.initialize(),
    ];

    await Promise.all(promises);

    // All should complete successfully
    expect(entityService.isInitialized()).toBe(true);
    expect(searchService.isInitialized()).toBe(true);
  });
});
