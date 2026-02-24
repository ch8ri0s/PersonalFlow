#!/usr/bin/env node

const Database = require('better-sqlite3');
const path = require('path');
const os = require('os');

const PRODUCTION_DB_PATH = path.join(
  os.homedir(),
  'Library/Application Support/personalflow/database.db'
);

console.log('🔍 CHECKING DATABASE SCHEMA');
console.log('============================\n');

async function checkSchema() {
  let database;

  try {
    database = new Database(PRODUCTION_DB_PATH, { readonly: true });
    console.log('✅ Connected to production database\n');

    // Check what tables exist
    console.log('📋 Existing tables:');
    const tables = database.prepare(`
      SELECT name FROM sqlite_master WHERE type='table'
    `).all();

    tables.forEach(table => {
      console.log(`   - ${table.name}`);
    });

    // Check contacts table schema specifically
    if (tables.find(t => t.name === 'contacts')) {
      console.log('\n📋 Contacts table schema:');
      const schema = database.prepare(`PRAGMA table_info(contacts)`).all();

      schema.forEach(column => {
        console.log(`   - ${column.name} (${column.type}) ${column.notnull ? 'NOT NULL' : ''} ${column.pk ? 'PRIMARY KEY' : ''}`);
      });

      // Show first few contacts to understand data structure
      console.log('\n📄 Sample contacts (first 3):');
      const sampleContacts = database.prepare('SELECT * FROM contacts LIMIT 3').all();

      sampleContacts.forEach((contact, index) => {
        console.log(`   Contact ${index + 1}:`);
        Object.entries(contact).forEach(([key, value]) => {
          console.log(`     ${key}: ${value}`);
        });
        console.log('');
      });
    }

  } catch (error) {
    console.error('❌ Error:', error.message);
  } finally {
    if (database) {
      database.close();
    }
  }
}

checkSchema();
