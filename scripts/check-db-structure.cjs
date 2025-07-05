const Database = require('better-sqlite3');
const path = require('path');

// Database path - Point to production database
const dbPath = path.join(__dirname, '..', 'userData', 'database.db');

console.log('Database path:', dbPath);

try {
  // Initialize database
  const db = new Database(dbPath);
  
  // Check if database exists and has content
  console.log('\n=== Database Info ===');
  const tableCount = db.prepare("SELECT COUNT(*) as count FROM sqlite_master WHERE type='table'").get();
  console.log('Number of tables:', tableCount.count);
  
  // List all tables
  console.log('\n=== Tables ===');
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all();
  tables.forEach(table => {
    console.log(`- ${table.name}`);
  });
  
  // Check if knowledge graph tables exist
  const knowledgeGraphTables = ['entities', 'observations', 'entity_relations', 'contact_entities'];
  console.log('\n=== Knowledge Graph Tables ===');
  knowledgeGraphTables.forEach(tableName => {
    const exists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(tableName);
    console.log(`${tableName}: ${exists ? 'EXISTS' : 'MISSING'}`);
  });
  
  // Check if legacy tables exist  
  const legacyTables = ['people', 'companies', 'contacts'];
  console.log('\n=== Legacy Tables ===');
  legacyTables.forEach(tableName => {
    const exists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(tableName);
    console.log(`${tableName}: ${exists ? 'EXISTS' : 'MISSING'}`);
  });
  
  // If entities table exists, check its content
  if (tables.some(t => t.name === 'entities')) {
    console.log('\n=== Entities Table Content ===');
    const entityCount = db.prepare("SELECT COUNT(*) as count FROM entities").get();
    console.log(`Total entities: ${entityCount.count}`);
    
    if (entityCount.count > 0) {
      const sampleEntities = db.prepare("SELECT id, name, type, subtype FROM entities LIMIT 10").all();
      console.log('Sample entities:');
      sampleEntities.forEach(entity => {
        console.log(`  - ${entity.name} (${entity.type}${entity.subtype ? ':' + entity.subtype : ''})`);
      });
      
      // Check person entities specifically
      const personEntities = db.prepare("SELECT COUNT(*) as count FROM entities WHERE type='person'").get();
      console.log(`Person entities: ${personEntities.count}`);
    }
  }
  
  // If people table exists, check its content  
  if (tables.some(t => t.name === 'people')) {
    console.log('\n=== People Table Content ===');
    const peopleCount = db.prepare("SELECT COUNT(*) as count FROM people").get();
    console.log(`Total people: ${peopleCount.count}`);
    
    if (peopleCount.count > 0) {
      const samplePeople = db.prepare("SELECT id, first_name, last_name, email FROM people LIMIT 10").all();
      console.log('Sample people:');
      samplePeople.forEach(person => {
        console.log(`  - ${person.first_name} ${person.last_name} (${person.email})`);
      });
    }
  }
  
  // If contact_entities bridge table exists, check its content
  if (tables.some(t => t.name === 'contact_entities')) {
    console.log('\n=== Contact Entities Bridge ===');
    const bridgeCount = db.prepare("SELECT COUNT(*) as count FROM contact_entities").get();
    console.log(`Total contact-entity links: ${bridgeCount.count}`);
    
    if (bridgeCount.count > 0) {
      const sampleBridge = db.prepare("SELECT contact_id, entity_id, is_primary FROM contact_entities LIMIT 10").all();
      console.log('Sample bridges:');
      sampleBridge.forEach(bridge => {
        console.log(`  - Contact ${bridge.contact_id} -> Entity ${bridge.entity_id} (primary: ${bridge.is_primary})`);
      });
    }
  }
  
  db.close();
  console.log('\n=== Database check completed ===');
  
} catch (error) {
  console.error('Error checking database:', error);
  console.error('This likely means the database needs to be initialized first');
}