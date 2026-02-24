#!/usr/bin/env node

// Verify Analytics Working
// This script checks if PostHog and Opik analytics are properly configured and working

const fs = require('fs');
const path = require('path');
const os = require('os');

const userDataPath = path.join(os.homedir(), 'Library/Application Support/personalflow');
const settingsPath = path.join(userDataPath, 'settings.json');

async function verifyAnalytics() {
  console.log('🔍 Verifying Analytics Configuration...\n');

  try {
    // Check settings file
    if (!fs.existsSync(settingsPath)) {
      console.log('❌ Settings file not found:', settingsPath);
      return false;
    }

    const settingsContent = fs.readFileSync(settingsPath, 'utf8');
    const settings = JSON.parse(settingsContent);

    // Verify PostHog Configuration
    console.log('📊 PostHog Configuration:');
    console.log('   - Analytics Enabled:', settings.analyticsEnabled === true ? '✅' : '❌');
    console.log('   - Settings Enabled:', settings.analyticsSettings?.enabled === true ? '✅' : '❌');
    console.log('   - API Key Present:', settings.analyticsSettings?.posthogApiKey ? '✅' : '❌');
    console.log('   - Host Configured:', settings.analyticsSettings?.posthogHost ? '✅' : '❌');

    // Verify Opik Configuration  
    console.log('\n🤖 Opik Configuration:');
    console.log('   - Opik Enabled:', settings.opikEnabled === true ? '✅' : '❌');
    console.log('   - API Key Present:', settings.opikApiKey ? '✅' : '❌');
    console.log('   - Endpoint Configured:', settings.opikEndpoint ? '✅' : '❌');
    console.log('   - Project Name:', settings.opikProjectName || 'Not Set');

    // Overall status
    const postHogReady = settings.analyticsEnabled === true && 
                        settings.analyticsSettings?.enabled === true && 
                        settings.analyticsSettings?.posthogApiKey;
    
    const opikReady = settings.opikEnabled === true && 
                     settings.opikApiKey && 
                     settings.opikEndpoint;

    console.log('\n🎯 Overall Status:');
    console.log('   - PostHog Ready:', postHogReady ? '✅' : '❌');
    console.log('   - Opik Ready:', opikReady ? '✅' : '❌');

    if (postHogReady && opikReady) {
      console.log('\n🎉 All analytics services are properly configured!');
      console.log('📍 Expected log messages when app starts:');
      console.log('   - [PostHog] Initializing PostHog Analytics Service');
      console.log('   - [PostHog] Analytics settings loaded {enabled: true}');
      console.log('   - [PostHog] Configuration loaded');
      console.log('   - [PostHog Hook] Analytics status set {isReady: true, isEnabled: true}');
      console.log('   - [PostHog] Capturing event');
      console.log('\n🔍 Watch the browser console for event tracking logs!');
      
      return true;
    } else {
      console.log('\n⚠️ Some analytics services are not properly configured.');
      return false;
    }

  } catch (error) {
    console.error('❌ Error verifying analytics:', error.message);
    return false;
  }
}

verifyAnalytics().then(success => {
  process.exit(success ? 0 : 1);
}); 