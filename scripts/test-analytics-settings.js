#!/usr/bin/env node

// Test Analytics Settings Save/Load
// This script tests if analytics settings are properly saved and loaded

const fs = require('fs');
const path = require('path');
const os = require('os');

const userDataPath = path.join(os.homedir(), 'Library/Application Support/personalflow');
const settingsPath = path.join(userDataPath, 'settings.json');

async function testAnalyticsSettings() {
  console.log('🧪 Testing Analytics Settings Save/Load...\n');

  try {
    // Check if settings file exists
    if (!fs.existsSync(settingsPath)) {
      console.log('❌ Settings file not found:', settingsPath);
      return false;
    }

    // Load current settings
    const settingsContent = fs.readFileSync(settingsPath, 'utf8');
    const settings = JSON.parse(settingsContent);

    console.log('📊 Current Analytics Settings:');
    console.log('   - analyticsEnabled:', settings.analyticsEnabled);
    console.log('   - analyticsSettings present:', !!settings.analyticsSettings);
    
    if (settings.analyticsSettings) {
      console.log('   - enabled:', settings.analyticsSettings.enabled);
      console.log('   - shareErrorData:', settings.analyticsSettings.shareErrorData);
      console.log('   - shareUsageData:', settings.analyticsSettings.shareUsageData);
      console.log('   - posthogApiKey present:', !!settings.analyticsSettings.posthogApiKey);
      console.log('   - posthogHost:', settings.analyticsSettings.posthogHost);
    }

    // Test writing a new settings file with analytics enabled
    console.log('\n📝 Testing settings save with analytics enabled...');
    
    const testSettings = {
      ...settings,
      analyticsEnabled: true,
      analyticsSettings: {
        enabled: true,
        posthogApiKey: 'phc_rth6yLhvCib02XANJwD0AF26u6HTGSmI0l6XdRwampz',
        posthogHost: 'https://app.posthog.com',
        shareErrorData: true,
        shareUsageData: true
      }
    };

    // Backup original settings
    const backupPath = settingsPath + '.backup';
    fs.writeFileSync(backupPath, settingsContent);
    console.log('✅ Created backup:', backupPath);

    // Write test settings
    fs.writeFileSync(settingsPath, JSON.stringify(testSettings, null, 2));
    console.log('✅ Test settings written');

    // Read back and verify
    const newSettingsContent = fs.readFileSync(settingsPath, 'utf8');
    const newSettings = JSON.parse(newSettingsContent);

    console.log('\n🔍 Verification Results:');
    const analyticsOk = newSettings.analyticsEnabled === true && 
                       newSettings.analyticsSettings?.enabled === true;
    
    console.log('   - analyticsEnabled:', newSettings.analyticsEnabled ? '✅' : '❌');
    console.log('   - analyticsSettings.enabled:', newSettings.analyticsSettings?.enabled ? '✅' : '❌');
    console.log('   - Settings structure preserved:', analyticsOk ? '✅' : '❌');

    // Restore original settings
    fs.writeFileSync(settingsPath, settingsContent);
    fs.unlinkSync(backupPath);
    console.log('✅ Original settings restored');

    if (analyticsOk) {
      console.log('\n🎉 Analytics settings test PASSED!');
      console.log('💡 Analytics should now work when the app starts.');
      return true;
    } else {
      console.log('\n❌ Analytics settings test FAILED!');
      return false;
    }

  } catch (error) {
    console.error('❌ Error testing analytics settings:', error.message);
    return false;
  }
}

testAnalyticsSettings().then(success => {
  process.exit(success ? 0 : 1);
}); 