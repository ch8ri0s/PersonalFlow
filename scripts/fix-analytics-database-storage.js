#!/usr/bin/env node

// Fix Analytics Database Storage
// This script ensures analytics settings are permanently stored in the database

const fs = require('fs');
const path = require('path');
const os = require('os');
const Database = require('better-sqlite3');

const userDataPath = path.join(os.homedir(), 'Library/Application Support/personalflow');
const dbPath = path.join(userDataPath, 'database.db');

async function fixAnalyticsStorage() {
  console.log('🔧 Fixing Analytics Database Storage...\n');

  try {
    // 1. Check if database exists
    if (!fs.existsSync(dbPath)) {
      console.log('❌ Database file not found at:', dbPath);
      return false;
    }

    // 2. Open database connection
    console.log('📊 Opening database connection...');
    const db = new Database(dbPath);

    // 3. Ensure settings table exists with correct schema
    console.log('🏗️ Ensuring settings table exists...');
    db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT,
        encrypted INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 4. Check current settings in database
    console.log('🔍 Checking current database settings...');
    const currentSettings = db.prepare('SELECT key, value FROM settings').all();
    console.log('Current database settings:', currentSettings.map(s => ({ key: s.key, hasValue: !!s.value })));

    // 5. Define the correct analytics settings
    const analyticsSettings = {
      enabled: true,
      posthogApiKey: 'phc_rth6yLhvCib02XANJwD0AF26u6HTGSmI0l6XdRwampz',
      posthogHost: 'https://app.posthog.com',
      shareErrorData: true,
      shareUsageData: true
    };

    // 6. Insert/update analytics settings in database
    console.log('💾 Saving analytics settings to database...');
    
    // Use INSERT OR REPLACE to ensure the setting is saved
    const insertOrReplace = db.prepare(`
      INSERT OR REPLACE INTO settings (key, value, encrypted, updated_at) 
      VALUES (?, ?, 0, CURRENT_TIMESTAMP)
    `);

    // Save analyticsSettings as JSON
    insertOrReplace.run('analyticsSettings', JSON.stringify(analyticsSettings));
    
    // Also save individual flags for backward compatibility
    insertOrReplace.run('analyticsEnabled', 'true');
    
    console.log('✅ Analytics settings saved to database');

    // 7. Also save other essential settings
    const essentialSettings = {
      theme: 'light',
      language: 'en',
      syncEnabled: 'true',
      aiEnabled: 'false',
      contactsPerPage: '20'
    };

    console.log('💾 Saving essential settings to database...');
    for (const [key, value] of Object.entries(essentialSettings)) {
      insertOrReplace.run(key, value);
    }

    // 8. Verify settings were saved
    console.log('🔍 Verifying database storage...');
    const analyticsFromDb = db.prepare('SELECT value FROM settings WHERE key = ?').get('analyticsSettings');
    const analyticsEnabledFromDb = db.prepare('SELECT value FROM settings WHERE key = ?').get('analyticsEnabled');

    if (analyticsFromDb && analyticsEnabledFromDb) {
      console.log('✅ Analytics settings verified in database:');
      console.log('  - analyticsSettings:', JSON.parse(analyticsFromDb.value));
      console.log('  - analyticsEnabled:', analyticsEnabledFromDb.value);
    } else {
      console.log('❌ Failed to verify analytics settings in database');
      return false;
    }

    // 9. Update file backup (but database is primary)
    const settingsPath = path.join(userDataPath, 'settings.json');
    console.log('📝 Updating settings file backup...');
    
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
      console.log('✅ Settings file backup updated');
    } catch (fileError) {
      console.log('⚠️ Could not update settings file backup:', fileError.message);
      console.log('   Database storage is primary, so this is not critical');
    }

    // 10. Close database
    db.close();

    console.log('\n✅ Analytics database storage fixed successfully!');
    console.log('\nKey changes:');
    console.log('  1. ✅ Analytics settings saved permanently to database');
    console.log('  2. ✅ Database is now the primary storage (not JSON file)');
    console.log('  3. ✅ Settings will persist across app restarts');
    console.log('  4. ✅ Backward compatibility maintained');

    return true;

  } catch (error) {
    console.error('❌ Error fixing analytics storage:', error);
    return false;
  }
}

if (require.main === module) {
  fixAnalyticsStorage().then(success => {
    process.exit(success ? 0 : 1);
  });
}

module.exports = { fixAnalyticsStorage }; 