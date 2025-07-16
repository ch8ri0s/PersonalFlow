#!/usr/bin/env node

const Database = require('better-sqlite3');
const { up, down } = require('../src/database/migrations/20250101000000-add-relationship-analyses.ts');

console.log('Testing Relationship Intelligence Migration...');

async function testMigration() {
  const db = new Database(':memory:');
  
  try {
    // Enable foreign keys
    db.pragma('foreign_keys = ON');
    
    // Create contacts table
    db.exec(`
      CREATE TABLE contacts (
        id TEXT PRIMARY KEY,
        first_name TEXT,
        last_name TEXT,
        email TEXT,
        organization TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )
    `);
    
    // Test migration up
    console.log('Running migration up...');
    up(db);
    console.log('✓ Migration up successful');
    
    // Test table creation
    const tables = db.prepare(`
      SELECT name FROM sqlite_master 
      WHERE type='table' AND name='relationship_analyses'
    `).all();
    
    if (tables.length === 1) {
      console.log('✓ Table created successfully');
    } else {
      console.log('✗ Table creation failed');
      return false;
    }
    
    // Test foreign key constraints
    const foreignKeys = db.pragma('foreign_key_list(relationship_analyses)');
    if (foreignKeys.length === 1) {
      console.log('✓ Foreign key constraint created');
    } else {
      console.log('✗ Foreign key constraint failed');
      return false;
    }
    
    // Test indexes
    const indexes = db.prepare(`
      SELECT name FROM sqlite_master 
      WHERE type='index' AND tbl_name='relationship_analyses'
    `).all();
    
    if (indexes.length >= 4) {
      console.log('✓ Indexes created successfully');
    } else {
      console.log('✗ Index creation failed');
      return false;
    }
    
    // Test data insertion
    db.prepare(`
      INSERT INTO contacts (id, first_name, last_name, email, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run('contact-1', 'John', 'Doe', 'john@test.com', 
           Math.floor(Date.now() / 1000), Math.floor(Date.now() / 1000));
    
    db.prepare(`
      INSERT INTO relationship_analyses (
        id, contact_id, relationship_score, relationship_label, 
        analysis_date, communication_stats, insights
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      'analysis-1',
      'contact-1',
      0.85,
      'Strong',
      Math.floor(Date.now() / 1000),
      JSON.stringify({ email_threads: 5, replies_sent: 8 }),
      JSON.stringify({ strongest_indicator: 'High engagement' })
    );
    
    console.log('✓ Data insertion successful');
    
    // Test migration down
    console.log('Running migration down...');
    down(db);
    console.log('✓ Migration down successful');
    
    db.close();
    console.log('\n🎉 All migration tests passed!');
    return true;
    
  } catch (error) {
    console.error('✗ Migration test failed:', error.message);
    db.close();
    return false;
  }
}

testMigration().then(success => {
  process.exit(success ? 0 : 1);
}); 