#!/usr/bin/env node

/**
 * Run pending migrations on the dev database
 */

const path = require('path');
const { homedir } = require('os');
const Database = require('better-sqlite3');

const dbPath = path.join(
  homedir(),
  'Library',
  'Application Support',
  'personalflow',
  'database-dev.db'
);

console.log(`📂 Using database: ${dbPath}`);

async function runMigrations() {
  try {
    // Use require to load the TypeScript migration config
    const { register } = require('ts-node');
    register({
      transpileOnly: true,
      compilerOptions: {
        module: 'commonjs'
      }
    });

    const { createMigrator } = require('../src/database/migrationConfig.ts');

    const db = new Database(dbPath);
    const migrator = createMigrator(db);

    // Get pending migrations
    console.log('\n📋 Checking for pending migrations...\n');
    const pending = await migrator.pending();

    if (pending.length === 0) {
      console.log('✅ No pending migrations');
      process.exit(0);
    }

    console.log(`Found ${pending.length} pending migrations:`);
    pending.forEach(m => console.log(`  - ${m.name}`));

    console.log('\n🔄 Running migrations...\n');
    const results = await migrator.up();

    console.log(`\n✅ Successfully ran ${results.length} migrations:`);
    results.forEach(m => console.log(`  ✓ ${m.name}`));

    db.close();
    process.exit(0);

  } catch (error) {
    console.error('\n❌ Migration failed:', error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

runMigrations();
