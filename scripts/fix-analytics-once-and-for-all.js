#!/usr/bin/env node

// Fix Analytics Once and For All
// This script comprehensively fixes all analytics inconsistencies

const fs = require('fs');
const path = require('path');
const os = require('os');

const userDataPath = path.join(os.homedir(), 'Library/Application Support/personalflow');
const settingsPath = path.join(userDataPath, 'settings.json');

async function fixAnalytics() {
  console.log('🔧 Fixing Analytics Inconsistencies Once and For All...\n');

  try {
    // 1. Identify the problem
    console.log('📋 Problem Analysis:');
    console.log('   - Frontend uses: usePostHogAnalytics → posthog:getStatus → PostHogAnalyticsService');
    console.log('   - PostHogAnalyticsService looks for: analyticsSettings.enabled');
    console.log('   - Legacy AnalyticsService looks for: analyticsEnabled');
    console.log('   - Scripts set both but inconsistently\n');

    // 2. Load settings
    let settings = {};
    if (fs.existsSync(settingsPath)) {
      const settingsContent = fs.readFileSync(settingsPath, 'utf8');
      settings = JSON.parse(settingsContent);
      console.log('📖 Current settings loaded');
    } else {
      console.log('📄 Creating new settings file');
    }

    // 3. STANDARDIZE ON PostHogAnalyticsService (what frontend uses)
    console.log('🎯 Standardizing on PostHogAnalyticsService pattern...');
    
    // Remove legacy analytics settings to avoid confusion
    delete settings.analyticsEnabled;
    delete settings.posthogApiKey;
    delete settings.posthogHost;
    
    // Set the ONE TRUE analytics configuration
    settings.analyticsSettings = {
      enabled: true,  // PostHogAnalyticsService looks for this
      posthogApiKey: 'phc_rth6yLhvCib02XANJwD0AF26u6HTGSmI0l6XdRwampz',
      posthogHost: 'https://app.posthog.com',
      shareErrorData: true,
      shareUsageData: true
    };

    // Keep Opik settings separate
    settings.opikEnabled = true;
    settings.opikApiKey = 'FohMp5eYv9gGjs5gWlFZgRyEZ';
    settings.opikEndpoint = 'https://www.comet.com/opik/api';
    settings.opikProjectName = 'PersonalFlow_CRM';
    settings.opikWorkspace = 'olivier-schaer';

    // 4. Write settings
    fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2));
    
    console.log('✅ Analytics configuration standardized:');
    console.log('   - Removed legacy analyticsEnabled');
    console.log('   - Set analyticsSettings.enabled:', settings.analyticsSettings.enabled);
    console.log('   - PostHog API Key:', settings.analyticsSettings.posthogApiKey.substring(0, 10) + '...');
    console.log('   - PostHog Host:', settings.analyticsSettings.posthogHost);

    // 5. Verification
    const verifySettings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    console.log('\n🔍 Final Verification:');
    console.log('   - analyticsSettings exists:', !!verifySettings.analyticsSettings ? '✅' : '❌');
    console.log('   - analyticsSettings.enabled:', verifySettings.analyticsSettings?.enabled === true ? '✅' : '❌');
    console.log('   - No legacy analyticsEnabled:', !verifySettings.analyticsEnabled ? '✅' : '❌');

    // 6. Expected behavior
    console.log('\n🎉 Expected Behavior After Restart:');
    console.log('   1. PostHogAnalyticsService.initializeService() will read analyticsSettings.enabled = true');
    console.log('   2. PostHog client will initialize with API key');
    console.log('   3. posthog:getStatus will return { available: true, initialized: true, enabled: true }');
    console.log('   4. Frontend usePostHogAnalytics will show isReady: true, isEnabled: true');
    console.log('   5. Events will be sent to PostHog dashboard');

    console.log('\n🔄 Please restart the application to apply changes.');
    return true;

  } catch (error) {
    console.error('❌ Failed to fix analytics:', error.message);
    return false;
  }
}

if (require.main === module) {
  fixAnalytics();
}

module.exports = fixAnalytics; 