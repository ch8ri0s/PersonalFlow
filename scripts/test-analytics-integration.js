#!/usr/bin/env node

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

async function testAnalyticsIntegration() {
  console.log('🧪 Testing PostHog and Opik Integration\n');

  // Check if services are enabled
  console.log('1. Checking service configuration...');
  const userDataPath = path.join(require('os').homedir(), 'Library/Application Support/personalflow');
  const settingsPath = path.join(userDataPath, 'settings.json');

  if (fs.existsSync(settingsPath)) {
    const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    console.log('✅ Settings found');
    console.log('   - PostHog enabled:', settings.analyticsEnabled || settings.analyticsSettings?.enabled || false);
    console.log('   - Opik enabled:', settings.opikEnabled || false);
  } else {
    console.log('❌ Settings file not found. Run enable-analytics.js first.');
    return;
  }

  console.log('\n2. Starting application for testing...');
  console.log('   Please interact with the application to generate events:');
  console.log('   - Navigate to contacts page');
  console.log('   - Search for contacts');
  console.log('   - Edit contact fields');
  console.log('   - Click on contact names');
  console.log('   - Use AI features to generate Opik traces\n');

  console.log('3. Monitor for analytics events...');
  console.log('   Check these locations for confirmation:');
  console.log('   - PostHog dashboard: https://app.posthog.com/project/72946');
  console.log('   - Opik dashboard: https://www.comet.com/olivier-schaer/PersonalFlow_CRM');
  console.log('   - Browser console for debug messages');
  console.log('   - Application logs for service status\n');

  console.log('4. Expected events:');
  console.log('   PostHog Analytics:');
  console.log('   - app_started (on application launch)');
  console.log('   - contact_viewed (when clicking contact links)');
  console.log('   - contact_field_edited (when editing contact fields)');
  console.log('   - contact_search_performed (when searching)');
  console.log('   - contact_filtered (when applying filters)');
  console.log('   - contact_sorted (when sorting columns)');
  console.log('   - contact_paginated (when changing pages)');
  console.log('   - contact_enhancement_started (when enhancing contacts)\n');

  console.log('   Opik LLM Observability:');
  console.log('   - AI generation traces (when using AI features)');
  console.log('   - Relationship analysis traces');
  console.log('   - Contact enhancement traces');
  console.log('   - Email analysis traces\n');

  console.log('5. Running application...');
  
  // Start the development server
  const devProcess = spawn('npm', ['run', 'dev'], {
    stdio: 'inherit',
    cwd: process.cwd()
  });

  // Handle process termination
  process.on('SIGINT', () => {
    console.log('\n🛑 Stopping test...');
    devProcess.kill('SIGINT');
    process.exit(0);
  });

  devProcess.on('close', (code) => {
    console.log(`\n📊 Testing complete. Exit code: ${code}`);
    console.log('\nNext steps:');
    console.log('1. Check PostHog dashboard for events');
    console.log('2. Check Opik dashboard for LLM traces');
    console.log('3. Verify browser console shows successful API calls');
  });
}

// Show usage info
console.log('PersonalFlow Analytics Integration Test');
console.log('=====================================\n');
console.log('This script will:');
console.log('1. Verify analytics services are enabled');
console.log('2. Start the development server');
console.log('3. Guide you through testing analytics events\n');
console.log('Press Ctrl+C to stop the test at any time.\n');

testAnalyticsIntegration().catch(console.error); 