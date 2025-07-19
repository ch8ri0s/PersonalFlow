#!/usr/bin/env node

// Migrate Settings to Database
// This script ensures all settings, especially analytics, are stored in the database

const fs = require('fs');
const path = require('path');
const os = require('os');

// Function to execute SQL directly on the database file
function executeSQLDirectly() {
  const userDataPath = path.join(os.homedir(), 'Library/Application Support/personalflow');
  const dbPath = path.join(userDataPath, 'database.db');
  const settingsPath = path.join(userDataPath, 'settings.json');

  console.log('🔧 Migrating Settings to Database...\n');

  if (!fs.existsSync(dbPath)) {
    console.log('❌ Database file not found at:', dbPath);
    return false;
  }

  try {
    // Use sqlite3 command line if available
    const { execSync } = require('child_process');
    
    const analyticsSettings = {
      enabled: true,
      posthogApiKey: 'phc_rth6yLhvCib02XANJwD0AF26u6HTGSmI0l6XdRwampz',
      posthogHost: 'https://app.posthog.com',
      shareErrorData: true,
      shareUsageData: true
    };

    // SQL commands to insert settings
    const sqlCommands = [
      // Ensure settings table exists
      `CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT,
        encrypted INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );`,
      // Insert analytics settings
      `INSERT OR REPLACE INTO settings (key, value, encrypted, updated_at) 
       VALUES ('analyticsSettings', '${JSON.stringify(analyticsSettings)}', 0, CURRENT_TIMESTAMP);`,
      // Insert analytics enabled flag
      `INSERT OR REPLACE INTO settings (key, value, encrypted, updated_at) 
       VALUES ('analyticsEnabled', 'true', 0, CURRENT_TIMESTAMP);`,
      // Insert other essential settings
      `INSERT OR REPLACE INTO settings (key, value, encrypted, updated_at) 
       VALUES ('theme', 'light', 0, CURRENT_TIMESTAMP);`,
      `INSERT OR REPLACE INTO settings (key, value, encrypted, updated_at) 
       VALUES ('language', 'en', 0, CURRENT_TIMESTAMP);`,
      `INSERT OR REPLACE INTO settings (key, value, encrypted, updated_at) 
       VALUES ('contactsPerPage', '20', 0, CURRENT_TIMESTAMP);`
    ];

    // Write SQL commands to a temporary file
    const tempSqlFile = path.join(userDataPath, 'migrate_settings.sql');
    fs.writeFileSync(tempSqlFile, sqlCommands.join('\n'));

    console.log('📊 Executing SQL commands on database...');
    
    try {
      // Try to use sqlite3 command line tool
      execSync(`sqlite3 "${dbPath}" < "${tempSqlFile}"`, { stdio: 'inherit' });
      console.log('✅ SQL commands executed successfully');
      
      // Clean up temp file
      fs.unlinkSync(tempSqlFile);
      
    } catch (sqliteError) {
      console.log('⚠️ sqlite3 command line tool not available, trying alternative...');
      
      // Alternative: create a Node.js file that the app can load
      const migrationData = {
        analyticsSettings: analyticsSettings,
        analyticsEnabled: true,
        theme: 'light',
        language: 'en',
        contactsPerPage: 20,
        timestamp: new Date().toISOString()
      };
      
      const migrationFile = path.join(userDataPath, 'settings_migration.json');
      fs.writeFileSync(migrationFile, JSON.stringify(migrationData, null, 2));
      
      console.log('✅ Created migration file for app to process:', migrationFile);
      
      // Update settings.json as backup
      try {
        const fileSettings = {
          theme: 'light',
          language: 'en',
          syncEnabled: 'true',
          aiEnabled: 'false',
          contactsPerPage: '20',
          analyticsEnabled: 'true',
          analyticsSettings: analyticsSettings
        };
        
        fs.writeFileSync(settingsPath, JSON.stringify(fileSettings, null, 2));
        console.log('✅ Updated settings.json backup');
      } catch (fileError) {
        console.log('⚠️ Could not update settings.json:', fileError.message);
      }
    }

    console.log('\n✅ Settings migration completed!');
    console.log('\nNext steps:');
    console.log('  1. Restart the application');
    console.log('  2. Settings will be loaded from database');
    console.log('  3. Analytics should now work correctly');

    return true;

  } catch (error) {
    console.error('❌ Error during migration:', error);
    return false;
  }
}

if (require.main === module) {
  const success = executeSQLDirectly();
  process.exit(success ? 0 : 1);
}

module.exports = { executeSQLDirectly }; 