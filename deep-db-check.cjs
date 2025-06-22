/**
 * Deep database check - look for contacts anywhere
 */
const Database = require('better-sqlite3');
const path = require('path');

const APP_DB = "/Users/olivier/Library/Application Support/personalflow/database.sqlite";

console.log('🔍 Deep database investigation...\n');

try {
  const db = new Database(APP_DB);
  
  console.log('📋 Checking ALL tables in main database:');
  
  const allTables = db.prepare(`
    SELECT name FROM sqlite_master 
    WHERE type='table'
    ORDER BY name
  `).all();
  
  console.log(`Total tables: ${allTables.length}`);
  console.log(`Tables: ${allTables.map(t => t.name).join(', ')}\n`);
  
  // Check every table for data
  const tablesWithData = [];
  
  for (const table of allTables) {
    try {
      const count = db.prepare(`SELECT COUNT(*) as count FROM ${table.name}`).get();
      console.log(`${table.name}: ${count.count} records`);
      
      if (count.count > 0) {
        tablesWithData.push({ name: table.name, count: count.count });
        
        // Show sample data structure
        const columns = db.prepare(`SELECT name, type FROM pragma_table_info('${table.name}')`).all();
        console.log(`  Columns: ${columns.map(c => `${c.name}(${c.type})`).join(', ')}`);
        
        // Show sample data
        const sample = db.prepare(`SELECT * FROM ${table.name} LIMIT 2`).all();
        if (sample.length > 0) {
          console.log(`  Sample data:`, sample[0]);
        }
        console.log('');
      }
    } catch (error) {
      console.log(`  ❌ Error querying ${table.name}: ${error.message}`);
    }
  }
  
  console.log(`\n📊 Summary - Tables with data:`);
  tablesWithData.forEach(t => {
    console.log(`  - ${t.name}: ${t.count} records`);
  });
  
  // Check if there are any migrations recorded
  console.log(`\n🗃️ Checking migration history:`);
  try {
    const migrations = db.prepare('SELECT * FROM migrations ORDER BY executed_at DESC').all();
    migrations.forEach(m => {
      console.log(`  - ${m.name} (${m.executed_at})`);
    });
  } catch (error) {
    console.log(`  No migrations table or error: ${error.message}`);
  }
  
  // Check for any attachments table (might have contact references)
  console.log(`\n📎 Checking attachments table:`);
  try {
    const attachments = db.prepare('SELECT * FROM attachments LIMIT 5').all();
    if (attachments.length > 0) {
      console.log(`  Found ${attachments.length} attachments:`);
      attachments.forEach(a => {
        console.log(`    - ${a.filename} (contact_id: ${a.contact_id})`);
      });
    }
  } catch (error) {
    console.log(`  No attachments or error: ${error.message}`);
  }
  
  // Check for reminders table (might have contact references)
  console.log(`\n⏰ Checking reminders table:`);
  try {
    const reminders = db.prepare('SELECT * FROM reminders LIMIT 5').all();
    if (reminders.length > 0) {
      console.log(`  Found ${reminders.length} reminders:`);
      reminders.forEach(r => {
        console.log(`    - "${r.title}" (contact_id: ${r.contact_id})`);
      });
    }
  } catch (error) {
    console.log(`  No reminders or error: ${error.message}`);
  }
  
  // Check for notes table
  console.log(`\n📝 Checking notes table:`);
  try {
    const notes = db.prepare('SELECT * FROM notes LIMIT 5').all();
    if (notes.length > 0) {
      console.log(`  Found ${notes.length} notes:`);
      notes.forEach(n => {
        console.log(`    - "${n.content?.substring(0, 50)}..." (contact_id: ${n.contact_id || n.entity_id})`);
      });
    }
  } catch (error) {
    console.log(`  No notes or error: ${error.message}`);
  }
  
  db.close();
  
} catch (error) {
  console.log(`❌ Error accessing database: ${error.message}`);
}

console.log('\n🔍 Deep investigation complete!');