const { app } = require('electron');
const path = require('path');

// Simple script to test LinkedIn credentials functionality
async function testLinkedInMigration() {
  try {
    console.log('Testing LinkedIn migration and credentials...');
    
    // Import DatabaseService
    const DatabaseService = require('./dist-electron/main/index.cjs').DatabaseService;
    
    if (!DatabaseService) {
      console.error('DatabaseService not found in built files');
      return;
    }
    
    // Get database instance
    const db = await DatabaseService.getInstance();
    await db.initialize();
    
    console.log('✓ Database connected successfully');
    
    // Check if linkedin_credentials table exists
    const tables = await db.getTableNames();
    console.log('Available tables:', tables);
    
    const hasLinkedInTable = tables.includes('linkedin_credentials');
    console.log('✓ LinkedIn credentials table exists:', hasLinkedInTable);
    
    if (!hasLinkedInTable) {
      console.log('Running migrations...');
      await db.runMigrations();
      console.log('✓ Migrations completed');
      
      // Check again
      const tablesAfter = await db.getTableNames();
      console.log('Tables after migration:', tablesAfter);
    }
    
    // Test table structure
    const tableInfo = await db.getTableInfo('linkedin_credentials');
    console.log('✓ LinkedIn credentials table structure:', tableInfo);
    
    console.log('✓ LinkedIn migration test completed successfully');
    
  } catch (error) {
    console.error('❌ LinkedIn migration test failed:', error);
  }
}

// Export for use in Electron main process
module.exports = { testLinkedInMigration };

// Run the function if this script is executed directly
if (require.main === module) {
  testLinkedInMigration().then(() => {
    console.log('Test completed');
    process.exit(0);
  }).catch(error => {
    console.error('Test failed:', error);
    process.exit(1);
  });
} 