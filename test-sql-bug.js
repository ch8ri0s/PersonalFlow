#!/usr/bin/env node

const Database = require('better-sqlite3-multiple-ciphers');

// Create in-memory database for testing
const db = new Database(':memory:');

// Create the entities table
db.exec(`
  CREATE TABLE entities (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    name TEXT,
    properties JSON,
    is_current INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE INDEX idx_entities_type ON entities(type);
  CREATE INDEX idx_entities_email_value
    ON entities(json_extract(properties, '$.address'))
    WHERE type = 'Email';
`);

// Insert test data
// 1. Contact entity with emails array in properties
db.prepare(`
  INSERT INTO entities (id, type, name, properties) VALUES (?, ?, ?, ?)
`).run(
  'contact-1',
  'Contact',
  'Alice Johnson',
  JSON.stringify({
    first_name: 'Alice',
    last_name: 'Johnson',
    emails: [
      { address: 'alice.work@example.com', is_primary: true },
      { address: 'alice.personal@gmail.com', is_primary: false }
    ]
  })
);

// 2. Email entities (separate entities in KG architecture)
db.prepare(`
  INSERT INTO entities (id, type, name, properties) VALUES (?, ?, ?, ?)
`).run(
  'email-1',
  'Email',
  'alice.work@example.com',
  JSON.stringify({ address: 'alice.work@example.com', type: 'work' })
);

db.prepare(`
  INSERT INTO entities (id, type, name, properties) VALUES (?, ?, ?, ?)
`).run(
  'email-2',
  'Email',
  'alice.personal@gmail.com',
  JSON.stringify({ address: 'alice.personal@gmail.com', type: 'personal' })
);

// 3. Another contact for testing
db.prepare(`
  INSERT INTO entities (id, type, name, properties) VALUES (?, ?, ?, ?)
`).run(
  'contact-2',
  'Contact',
  'Bob Smith',
  JSON.stringify({
    first_name: 'Bob',
    last_name: 'Smith',
    emails: []
  })
);

console.log('\n=== TEST DATA CREATED ===');
console.log('Entities in database:');
const allEntities = db.prepare('SELECT id, type, name FROM entities').all();
allEntities.forEach(e => console.log(`  - ${e.type}: ${e.name} (${e.id})`));

// Test 1: The problematic query from SearchService.findByProperty()
console.log('\n=== TEST 1: Original Query (with bug) ===');
console.log('Query: WHERE type = ? AND json_extract(properties, "$." || ?) = ?');
console.log('Params: ["Email", "address", "alice.work@example.com"]');

const buggySQL = `
  SELECT * FROM entities
  WHERE type = ?
    AND json_extract(properties, '$.' || ?) = ?
    AND is_current = 1
  ORDER BY created_at DESC
`;

const buggyStmt = db.prepare(buggySQL);
const buggyResult = buggyStmt.all('Email', 'address', 'alice.work@example.com');
console.log(`Result count: ${buggyResult.length}`);
buggyResult.forEach(r => {
  console.log(`  Found: type=${r.type}, name=${r.name}, id=${r.id}`);
  if (r.type === 'Contact') {
    console.log('  ❌ BUG: Contact entity returned when filtering for Email!');
  }
});

// Test 2: Analyze why the bug happens - json_extract on nested arrays
console.log('\n=== TEST 2: Analyzing json_extract behavior ===');

// Test 2a: What does json_extract return for Contact properties?
const extractTest = db.prepare(`
  SELECT
    type,
    name,
    json_extract(properties, '$.address') as extracted_address,
    json_extract(properties, '$.emails') as emails_array,
    json_extract(properties, '$.emails[0].address') as first_email_address,
    json_extract(properties, '$.emails[1].address') as second_email_address
  FROM entities
`).all();

console.log('json_extract results:');
extractTest.forEach(r => {
  console.log(`  ${r.type} "${r.name}":`);
  console.log(`    $.address = ${r.extracted_address}`);
  console.log(`    $.emails = ${r.emails_array ? JSON.stringify(r.emails_array).substring(0, 50) + '...' : null}`);
  console.log(`    $.emails[0].address = ${r.first_email_address}`);
  console.log(`    $.emails[1].address = ${r.second_email_address}`);
});

// Test 3: The correct query - ensure type check is applied correctly
console.log('\n=== TEST 3: Fixed Query (Solution 1 - Explicit type check) ===');
const fixedSQL1 = `
  SELECT * FROM entities
  WHERE type = ?
    AND json_extract(properties, '$.' || ?) = ?
    AND is_current = 1
  ORDER BY created_at DESC
`;

// Same query but let's check if parameter binding is the issue
console.log('Testing with explicit type check...');
const fixedStmt1 = db.prepare(fixedSQL1);
const fixedResult1 = fixedStmt1.all('Email', 'address', 'alice.work@example.com');
console.log(`Result count: ${fixedResult1.length}`);
fixedResult1.forEach(r => {
  console.log(`  Found: type=${r.type}, name=${r.name}`);
});

// Test 4: Alternative solution - use json path directly
console.log('\n=== TEST 4: Fixed Query (Solution 2 - Direct json path) ===');
const fixedSQL2 = `
  SELECT * FROM entities
  WHERE type = ?
    AND json_extract(properties, ?) = ?
    AND is_current = 1
  ORDER BY created_at DESC
`;

const fixedStmt2 = db.prepare(fixedSQL2);
const fixedResult2 = fixedStmt2.all('Email', '$.address', 'alice.work@example.com');
console.log(`Result count: ${fixedResult2.length}`);
fixedResult2.forEach(r => {
  console.log(`  Found: type=${r.type}, name=${r.name}`);
});

// Test 5: Check if the issue is with parameter substitution order
console.log('\n=== TEST 5: Parameter Order Test ===');
console.log('Testing if parameters are bound in correct order...');

// Create a debug version that shows what's being matched
const debugSQL = `
  SELECT
    *,
    ? as param1_type,
    ? as param2_path,
    ? as param3_value,
    json_extract(properties, '$.' || ?) as extracted_value
  FROM entities
  WHERE type = ?
    AND json_extract(properties, '$.' || ?) = ?
    AND is_current = 1
`;

const debugStmt = db.prepare(debugSQL);
const debugResult = debugStmt.all(
  'Email', 'address', 'alice.work@example.com', // For SELECT clause
  'address', // For json_extract in SELECT
  'Email', 'address', 'alice.work@example.com' // For WHERE clause
);

console.log('Debug results:');
debugResult.forEach(r => {
  console.log(`  Entity: type=${r.type}, name=${r.name}`);
  console.log(`  Params: param1=${r.param1_type}, param2=${r.param2_path}, param3=${r.param3_value}`);
  console.log(`  Extracted: ${r.extracted_value}`);
});

// Test 6: Most robust solution - parameterized path with type safety
console.log('\n=== TEST 6: Recommended Solution ===');
const recommendedSQL = `
  SELECT * FROM entities
  WHERE type = ?
    AND json_extract(properties, ?) = ?
    AND is_current = 1
  ORDER BY created_at DESC
`;

// Build the path safely
const propertyPath = '$.address';
const recommendedStmt = db.prepare(recommendedSQL);
const recommendedResult = recommendedStmt.all('Email', propertyPath, 'alice.work@example.com');
console.log(`Query: WHERE type = ? AND json_extract(properties, ?) = ?`);
console.log(`Params: ["Email", "${propertyPath}", "alice.work@example.com"]`);
console.log(`Result count: ${recommendedResult.length}`);
recommendedResult.forEach(r => {
  console.log(`  ✅ Found: type=${r.type}, name=${r.name}`);
});

// Test 7: Additional test - check if the json index is causing issues
console.log('\n=== TEST 7: Index Usage Analysis ===');
const explainSQL = `
  EXPLAIN QUERY PLAN
  SELECT * FROM entities
  WHERE type = ?
    AND json_extract(properties, '$.' || ?) = ?
    AND is_current = 1
`;

const explainStmt = db.prepare(explainSQL);
const explainResult = explainStmt.all('Email', 'address', 'alice.work@example.com');
console.log('Query plan:');
explainResult.forEach(r => {
  console.log(`  ${r.detail}`);
});

// Close database
db.close();

console.log('\n=== ANALYSIS COMPLETE ===');
console.log('\nKey Findings:');
console.log('1. The query with string concatenation "$." || ? might have parameter binding issues');
console.log('2. json_extract on Contact.properties.emails array does NOT match $.address path');
console.log('3. The type filter should work correctly if parameters are bound properly');
console.log('\nRecommended Fix:');
console.log('- Use direct path parameter: json_extract(properties, ?) with "$.address" as parameter');
console.log('- This avoids string concatenation in SQL and ensures proper parameter binding');