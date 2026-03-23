#!/usr/bin/env node

/**
 * Database Seeding Script
 *
 * Seeds the PersonalFlow database with development data
 *
 * Usage:
 *   npm run seed              # Run all seeders
 *   npm run seed:contacts     # Seed contacts only
 *   npm run seed:companies    # Seed companies only
 *   npm run seed:clean        # Clean and reseed
 */

const path = require('path');
const Database = require('better-sqlite3');

// Seeders
const { seedContacts } = require('./seeders/contacts-seeder.cjs');
const { seedCompanies } = require('./seeders/companies-seeder.cjs');
const { seedRelations } = require('./seeders/relations-seeder.cjs');
const { seedInteractions } = require('./seeders/interactions-seeder.cjs');

// Get database path from args or use default
const DEFAULT_DB_PATH = path.join(process.cwd(), 'electron-data-dev', 'personalflow.db');
const dbPathArg = process.argv.find(arg => arg.startsWith('--db='));
const DB_PATH = dbPathArg ? dbPathArg.split('=')[1] : DEFAULT_DB_PATH;

/**
 * Main seeding function
 */
async function main() {
  const args = process.argv.slice(2);
  const command = args[0] || 'all';

  console.log('🌱 PersonalFlow Database Seeder\n');
  console.log(`📁 Database: ${DB_PATH}\n`);

  // Connect to database
  const db = new Database(DB_PATH);
  db.pragma('foreign_keys = ON');

  try {
    switch (command) {
      case 'all':
        await seedAll(db);
        break;
      case 'contacts':
        await seedContacts(db);
        break;
      case 'companies':
        await seedCompanies(db);
        break;
      case 'relations':
        await seedRelations(db);
        break;
      case 'interactions':
        await seedInteractions(db);
        break;
      case 'clean':
        await cleanAndSeed(db);
        break;
      default:
        console.error(`❌ Unknown command: ${command}`);
        showHelp();
        process.exit(1);
    }

    console.log('\n✅ Seeding completed successfully!');
  } catch (error) {
    console.error('\n❌ Seeding failed:', error.message);
    console.error(error.stack);
    process.exit(1);
  } finally {
    db.close();
  }
}

/**
 * Seed all data
 */
async function seedAll(db) {
  console.log('📦 Seeding all data...\n');

  const startTime = Date.now();

  // Seed in order (respecting dependencies)
  const contacts = await seedContacts(db);
  const companies = await seedCompanies(db);
  await seedRelations(db, contacts, companies);
  await seedInteractions(db, contacts);

  const duration = Date.now() - startTime;
  console.log(`\n⏱️  Total time: ${duration}ms`);
}

/**
 * Clean database and reseed
 */
async function cleanAndSeed(db) {
  console.log('🧹 Cleaning existing data...\n');

  // Delete in reverse order (respecting foreign keys)
  db.prepare('DELETE FROM observations').run();
  db.prepare('DELETE FROM relations').run();
  db.prepare('DELETE FROM entities').run();

  console.log('✓ Database cleaned\n');

  await seedAll(db);
}

/**
 * Show help message
 */
function showHelp() {
  console.log(`
Database Seeding Commands:

  npm run seed              Seed all data
  npm run seed:contacts     Seed contacts only
  npm run seed:companies    Seed companies only
  npm run seed:relations    Seed relations only
  npm run seed:interactions Seed interactions only
  npm run seed:clean        Clean database and reseed all

Options:
  --help, -h               Show this help message
  --db=<path>              Specify custom database path (default: electron-data-dev/personalflow.db)

Examples:
  npm run seed                    # Seed everything
  npm run seed:clean              # Clean and reseed
  npm run seed contacts           # Seed contacts only
  node scripts/seed-database.cjs all --db=./custom.db    # Use custom database

Prerequisites:
  - Database must exist with KG schema (entities, relations, observations tables)
  - Run migrations first: npm run migration:up
  - Or initialize database: npm run db:init
`);
}

// Handle --help
if (process.argv.includes('--help') || process.argv.includes('-h')) {
  showHelp();
  process.exit(0);
}

main();
