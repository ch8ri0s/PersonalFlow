const Database = require('better-sqlite3');

// Create in-memory database
const db = new Database(':memory:');

// Create entities table
db.exec(`
  CREATE TABLE entities (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    name TEXT,
    properties JSON,
    is_current INTEGER DEFAULT 1
  )
`);

// Insert test data
const insertStmt = db.prepare(`
  INSERT INTO entities (id, type, name, properties) VALUES (?, ?, ?, ?)
`);

// Contact with emails array
insertStmt.run(
  'contact-1',
  'Contact',
  'Alice Johnson',
  JSON.stringify({
    emails: [{ address: 'alice@example.com' }]
  })
);

// Email entity
insertStmt.run(
  'email-1',
  'Email',
  'alice@example.com',
  JSON.stringify({ address: 'alice@example.com' })
);

// Test the problematic query
console.log('\n=== Testing SearchService.findByProperty query ===');

// Original query with concatenation (potentially buggy)
const buggyQuery = db.prepare(`
  SELECT * FROM entities
  WHERE type = ?
    AND json_extract(properties, '$.' || ?) = ?
    AND is_current = 1
`);

console.log('Testing with concatenation: WHERE type = ? AND json_extract(properties, "$." || ?) = ?');
const buggyResult = buggyQuery.all('Email', 'address', 'alice@example.com');
console.log(`Result count: ${buggyResult.length}`);
buggyResult.forEach(r => {
  console.log(`  Found: type=${r.type}, name=${r.name}`);
});

// Fixed query with full path
const fixedQuery = db.prepare(`
  SELECT * FROM entities
  WHERE type = ?
    AND json_extract(properties, ?) = ?
    AND is_current = 1
`);

console.log('\nTesting with full path: WHERE type = ? AND json_extract(properties, ?) = ?');
const fixedResult = fixedQuery.all('Email', '$.address', 'alice@example.com');
console.log(`Result count: ${fixedResult.length}`);
fixedResult.forEach(r => {
  console.log(`  Found: type=${r.type}, name=${r.name}`);
});

db.close();
console.log('\n✅ Test complete');