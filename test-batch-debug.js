const Database = require('better-sqlite3');
const { EntityService } = require('./dist/services/kg/EntityService.js');
const { ValidationService } = require('./dist/services/kg/ValidationService.js');

async function test() {
  const db = new Database(':memory:');
  
  db.exec(`
    CREATE TABLE IF NOT EXISTS entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT NOT NULL,
      properties TEXT,
      embedding BLOB,
      confidence REAL DEFAULT 1.0,
      source TEXT DEFAULT 'manual',
      is_current INTEGER DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      created_by TEXT,
      updated_by TEXT
    );
  `);
  
  const dbService = {
    db,
    isConnected: () => true,
    initialize: async () => {},
    close: async () => {},
    shutdown: async () => {},
  };
  
  const entityService = new EntityService(dbService);
  await entityService.initialize();
  
  const entities = [
    { type: 'Contact', data: { first_name: 'Test1', last_name: 'User1' } },
    { type: 'Contact', data: { first_name: 'Test2', last_name: 'User2' } },
  ];
  
  console.log('Calling batchCreate...');
  const result = await entityService.batchCreate(entities);
  
  console.log('Result:', JSON.stringify(result, null, 2));
  console.log('Result.success:', result.success);
  console.log('Result.data:', result.data);
  console.log('Result.data length:', result.data?.length);
  
  db.close();
}

test().catch(console.error);
