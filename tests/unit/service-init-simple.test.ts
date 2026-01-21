import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import Database from 'better-sqlite3';
import { SearchServiceFacade as SearchService } from '../../src/services/kg/SearchServiceFacade';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import type { DatabaseService } from '../../src/types/services';

describe('Service Initialization Test', () => {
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
    };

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
});
