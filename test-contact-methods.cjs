const Database = require('better-sqlite3');
const path = require('path');
const os = require('os');

// Test the exact database connection and query that ContactService uses
async function testContactMethods() {
  const dbPath = path.join(os.homedir(), 'Library/Application Support/personalflow/database.db');
  console.log('Database path:', dbPath);
  
  try {
    const db = new Database(dbPath);
    console.log('Database connected successfully');
    
    // Test the exact query from ContactService.#mapRowToContact
    const contactId = '4c98f734-9ea1-42c7-a9c6-3b68004c1ba7';
    console.log('Testing contact ID:', contactId);
    
    const query = 'SELECT * FROM contact_methods WHERE contact_id = ? ORDER BY method_type, is_primary DESC, created_at ASC';
    console.log('Query:', query);
    
    const stmt = db.prepare(query);
    const results = stmt.all(contactId);
    
    console.log('Query results:', results);
    console.log('Number of results:', results.length);
    
    // Test other contact IDs from the logs
    const testContactIds = [
      '5ee22366-a419-4c2b-84d7-bac4a11a7bc5',
      '920e8512-9e63-4e81-969b-1e836740cb15',
      'c523dd7f-f1fd-46bd-a2f2-981bfd4a413a',
      '74d574d8-0c28-44cf-8362-64bbddd37466'
    ];
    
    for (const id of testContactIds) {
      try {
        const results = stmt.all(id);
        console.log(`Contact ${id}: ${results.length} methods found`);
      } catch (error) {
        console.error(`Error querying contact ${id}:`, error.message);
      }
    }
    
    db.close();
    console.log('Test completed successfully');
    
  } catch (error) {
    console.error('Error:', error.message);
    console.error('Stack:', error.stack);
  }
}

testContactMethods(); 