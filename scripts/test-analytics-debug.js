#!/usr/bin/env node

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

async function testAnalyticsDebug() {
  console.log('🔍 Testing PostHog and Opik with Debug Logging\n');

  // Check configuration
  const userDataPath = path.join(require('os').homedir(), 'Library/Application Support/personalflow');
  const settingsPath = path.join(userDataPath, 'settings.json');

  console.log('1. Checking settings configuration...');
  if (fs.existsSync(settingsPath)) {
    const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    console.log('✅ Settings loaded:');
    console.log('   PostHog enabled:', settings.analyticsEnabled || settings.analyticsSettings?.enabled || false);
    console.log('   PostHog API key:', settings.analyticsSettings?.posthogApiKey ? settings.analyticsSettings.posthogApiKey.substring(0, 10) + '...' : '[NOT SET]');
    console.log('   Opik enabled:', settings.opikEnabled || false);
    console.log('   Opik API key:', settings.opikApiKey ? settings.opikApiKey.substring(0, 10) + '...' : '[NOT SET]');
  } else {
    console.log('❌ Settings file not found:', settingsPath);
    return;
  }

  console.log('\n2. Debug Logging Added to:');
  console.log('   ✅ PostHogAnalyticsService.ts - Service level logging');
  console.log('   ✅ OpikService.ts - Trace creation logging');
  console.log('   ✅ postHogHandlers.ts - IPC handler logging');
  console.log('   ✅ usePostHogAnalytics.ts - React hook logging');
  console.log('   ✅ ContactTable.analytics.tsx - Component event logging');

  console.log('\n3. What to look for in logs:');
  console.log('   Service Initialization:');
  console.log('   - [PostHog] Initializing PostHog Analytics Service');
  console.log('   - [PostHog] Analytics settings loaded');
  console.log('   - [PostHog] Creating PostHog client');
  console.log('   - [Opik] Initializing Opik Service');
  console.log('   - [Opik] Configuration loaded');
  
  console.log('\n   Frontend Analytics Calls:');
  console.log('   - [ContactTable Analytics] Tracking page view');
  console.log('   - [PostHog Hook] trackEvent called');
  console.log('   - [PostHog Hook] Sending event to main process');
  
  console.log('\n   Backend Processing:');
  console.log('   - [PostHog Handler] Track event request received');
  console.log('   - [PostHog] trackEvent called');
  console.log('   - [PostHog] Capturing event');

  console.log('\n   AI/LLM Tracing:');
  console.log('   - [Opik] createTrace called');
  console.log('   - [Opik] Creating trace');
  console.log('   - [Opik] logLLMCall called');

  console.log('\n4. Running application with verbose logging...');
  console.log('   Open browser dev tools to see frontend logs');
  console.log('   Watch terminal for backend logs');
  console.log('   Try these actions to trigger events:');
  console.log('   - Navigate to contacts page (should trigger page view)');
  console.log('   - Search for contacts (should trigger search event)');
  console.log('   - Click on a contact name (should trigger contact viewed)');
  console.log('   - Edit a contact field (should trigger field edit)');
  console.log('   - Use any AI feature (should trigger Opik traces)');

  console.log('\n🚀 Starting application...\n');

  // Start development server with debug output
  const devProcess = spawn('npm', ['run', 'dev'], {
    stdio: 'inherit',
    cwd: process.cwd(),
    env: {
      ...process.env,
      DEBUG: '*',
      NODE_ENV: 'development'
    }
  });

  // Handle cleanup
  process.on('SIGINT', () => {
    console.log('\n\n📊 Debugging session complete');
    console.log('\nIf you saw:');
    console.log('✅ Service initialization logs → Services are configured correctly');
    console.log('✅ Frontend hook logs → React components are calling analytics');
    console.log('✅ IPC handler logs → Events are reaching the backend');
    console.log('✅ Service capture logs → Events are being sent to PostHog/Opik');
    console.log('\nIf you didn\'t see expected logs, check:');
    console.log('❓ Are services enabled in settings?');
    console.log('❓ Are API keys configured correctly?');
    console.log('❓ Is the ContactTable component using analytics hooks?');
    console.log('❓ Are you interacting with the UI to trigger events?');
    
    devProcess.kill('SIGINT');
    process.exit(0);
  });

  devProcess.on('close', (code) => {
    console.log(`\nApplication closed with code ${code}`);
  });
}

console.log('Analytics Debug Test');
console.log('===================\n');
console.log('This script will start the app with comprehensive debug logging');
console.log('to help identify why analytics events aren\'t being sent.\n');

testAnalyticsDebug().catch(console.error); 