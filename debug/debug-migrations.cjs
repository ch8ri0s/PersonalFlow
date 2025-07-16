const { app } = require('electron');
const path = require('path');

// Simple script to check migrations and database state
async function checkMigrations() {
  try {
    // Import DatabaseService
    const DatabaseService = require('./src/services/DatabaseService').default;
    
    // Get database instance
    const db = await DatabaseService.getInstance();
    await db.initialize();
    
    console.log('Database connected successfully');
    
    // Check if linkedin_credentials table exists
    const tables = await db.getTableNames();
    console.log('Available tables:', tables);
    
    const hasLinkedInTable = tables.includes('linkedin_credentials');
    console.log('LinkedIn credentials table exists:', hasLinkedInTable);
    
    if (!hasLinkedInTable) {
      console.log('Running migrations...');
      await db.runMigrations();
      console.log('Migrations completed');
      
      // Check again
      const tablesAfter = await db.getTableNames();
      console.log('Tables after migration:', tablesAfter);
    }
    
    // Check pending migrations
    const pending = await db.getPendingMigrations();
    console.log('Pending migrations:', pending);
    
    // Check executed migrations
    const executed = await db.getExecutedMigrations();
    console.log('Executed migrations:', executed);
    
  } catch (error) {
    console.error('Error:', error);
  }
}

// Export for use in Electron main process
module.exports = { checkMigrations };

// Run the function if this script is executed directly
if (require.main === module) {
  checkMigrations().then(() => {
    console.log('Migration check completed');
    process.exit(0);
  }).catch(error => {
    console.error('Migration check failed:', error);
    process.exit(1);
  });
} 