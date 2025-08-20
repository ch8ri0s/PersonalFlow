#!/usr/bin/env node

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

// Determine database path - check common locations
const possiblePaths = [
  // Correct production location: Application Support
  path.join(
    require('os').homedir(),
    'Library',
    'Application Support',
    'personalflow',
    'database.db'
  ),
  // Development/testing locations
  path.join(process.cwd(), 'userData', 'database.db'),
  path.join(process.cwd(), 'personal-flow.db'),
  path.join(process.cwd(), 'database', 'personal-flow.db'),
  path.join(process.cwd(), 'src', 'database', 'personal-flow.db'),
  path.join(require('os').homedir(), '.personal-flow', 'personal-flow.db'),
];

let dbPath = null;
for (const testPath of possiblePaths) {
  if (fs.existsSync(testPath)) {
    dbPath = testPath;
    break;
  }
}

if (!dbPath) {
  console.log('❌ Database file not found in expected locations:');
  possiblePaths.forEach((p) => console.log(`  - ${p}`));
  process.exit(1);
}

console.log(`📂 Using database: ${dbPath}`);
console.log('');

try {
  // Open database
  const db = new Database(dbPath, { readonly: true });

  // Get all tables
  const tables = db
    .prepare(
      `
    SELECT name, type 
    FROM sqlite_master 
    WHERE type='table' AND name NOT LIKE 'sqlite_%'
    ORDER BY name
  `
    )
    .all();

  console.log('📋 Database Tables Found:');
  console.log('========================');

  if (tables.length === 0) {
    console.log('❌ No tables found in database!');
    db.close();
    process.exit(1);
  }

  // Display each table with row count
  for (const table of tables) {
    try {
      const count = db
        .prepare(`SELECT COUNT(*) as count FROM "${table.name}"`)
        .get();
      console.log(`✅ ${table.name.padEnd(25)} (${count.count} rows)`);
    } catch (error) {
      console.log(
        `⚠️  ${table.name.padEnd(25)} (error counting rows: ${error.message})`
      );
    }
  }

  console.log('');
  console.log(`📊 Total Tables: ${tables.length}`);

  // Check for expected core tables
  const expectedTables = [
    'users',
    'contacts',
    'companies',
    'contact_methods',
    'contact_tags',
    'employment_history',
    'reminders',
    'notes',
    'entities',
    'entity_relations',
    'SequelizeMeta', // migrations table
  ];

  console.log('');
  console.log('🔍 Expected Table Verification:');
  console.log('===============================');

  const tableNames = tables.map((t) => t.name);
  let allExpectedPresent = true;

  for (const expected of expectedTables) {
    if (tableNames.includes(expected)) {
      console.log(`✅ ${expected}`);
    } else {
      console.log(`❌ ${expected} - MISSING`);
      allExpectedPresent = false;
    }
  }

  console.log('');
  if (allExpectedPresent) {
    console.log('🎉 All expected tables are present!');
  } else {
    console.log(
      '⚠️  Some expected tables are missing. You may need to run migrations.'
    );
  }

  // Check migrations table specifically
  console.log('');
  console.log('🔄 Migration Status:');
  console.log('===================');

  try {
    const migrations = db
      .prepare('SELECT name FROM SequelizeMeta ORDER BY name')
      .all();
    console.log(`📝 Applied migrations: ${migrations.length}`);
    migrations.forEach((m) => console.log(`   - ${m.name}`));
  } catch (error) {
    console.log('❌ Could not read migration status:', error.message);
  }

  db.close();
} catch (error) {
  console.error('❌ Error accessing database:', error.message);
  process.exit(1);
}
