#!/usr/bin/env node

// Enable Analytics and Opik Services
// This script manually sets the configuration to enable both services

const fs = require('fs');
const path = require('path');
const os = require('os');

// Get the userData path (same as Electron's app.getPath('userData'))
const userDataPath = path.join(os.homedir(), 'Library/Application Support/personalflow');
const settingsPath = path.join(userDataPath, 'settings.json');

async function enableServices() {
  console.log('🔧 Enabling PostHog Analytics and Opik LLM Observability...\n');

  try {
    // Ensure userData directory exists
    if (!fs.existsSync(userDataPath)) {
      fs.mkdirSync(userDataPath, { recursive: true });
      console.log('✅ Created userData directory:', userDataPath);
    }

    // Load existing settings or create default
    let settings = {};
    if (fs.existsSync(settingsPath)) {
      try {
        const settingsContent = fs.readFileSync(settingsPath, 'utf8');
        settings = JSON.parse(settingsContent);
        console.log('📖 Loaded existing settings');
      } catch (error) {
        console.log('⚠️ Could not parse existing settings, creating new ones');
        settings = {};
      }
    }

    // Enable analytics with BOTH variable names for compatibility
    // PostHogAnalyticsService checks: analyticsSettings.enabled  
    // AnalyticsService checks: analyticsEnabled
    settings.analyticsEnabled = true;
    settings.analyticsSettings = {
      enabled: true,  // This is what PostHogAnalyticsService looks for
      posthogApiKey: process.env.POSTHOG_API_KEY || 'phc_rth6yLhvCib02XANJwD0AF26u6HTGSmI0l6XdRwampz',
      posthogHost: 'https://app.posthog.com',
      shareErrorData: true,
      shareUsageData: true
    };

    // Enable Opik LLM Observability
    settings.opikEnabled = true;
    settings.opikApiKey = process.env.OPIK_API_KEY || 'FohMp5eYv9gGjs5gWlFZgRyEZ';
    settings.opikEndpoint = 'https://www.comet.com/opik/api';
    settings.opikProjectName = process.env.OPIK_PROJECT_NAME || 'PersonalFlow_CRM';
    settings.opikWorkspace = process.env.OPIK_WORKSPACE || 'olivier-schaer';

    // Write settings back
    fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2));
    
    console.log('✅ PostHog Analytics enabled:');
    console.log('   - Legacy analyticsEnabled:', settings.analyticsEnabled);
    console.log('   - New analyticsSettings.enabled:', settings.analyticsSettings.enabled);
    console.log('   - API Key:', settings.analyticsSettings.posthogApiKey.substring(0, 10) + '...');
    console.log('   - Host:', settings.analyticsSettings.posthogHost);
    
    console.log('\n✅ Opik LLM Observability enabled:');
    console.log('   - API Key:', settings.opikApiKey.substring(0, 10) + '...');
    console.log('   - Project:', settings.opikProjectName);
    console.log('   - Workspace:', settings.opikWorkspace);

    console.log('\n🎉 Analytics and Opik services are now enabled!');
    console.log('📝 Settings saved to:', settingsPath);
    
    // Verify the settings were saved correctly
    const verifySettings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    console.log('\n🔍 Verification:');
    console.log('   - analyticsEnabled saved:', verifySettings.analyticsEnabled === true ? '✅' : '❌');
    console.log('   - analyticsSettings.enabled saved:', verifySettings.analyticsSettings?.enabled === true ? '✅' : '❌');
    
    console.log('\n🔄 Restart the application to apply changes.');

  } catch (error) {
    console.error('❌ Failed to enable services:', error.message);
    process.exit(1);
  }
}

enableServices(); 