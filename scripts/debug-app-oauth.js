#!/usr/bin/env node

/**
 * Debug script to test Gmail OAuth exactly like the app does
 * Run this instead of the app to see detailed logs
 */

import { GmailService } from '../src/main/services/gmailService.js';

console.log('🔍 Debug App OAuth Flow\n');

async function testAppOAuth() {
  try {
    console.log('📍 Step 1: Creating Gmail service...');
    const gmailService = new GmailService();
    
    console.log('📍 Step 2: Waiting for service initialization...');
    await new Promise(resolve => setTimeout(resolve, 2000)); // Wait for async init
    
    console.log('📍 Step 3: Starting OAuth flow...');
    console.log('🌐 Browser should open automatically...\n');
    
    const result = await gmailService.startOAuthFlow();
    
    console.log('✅ OAuth flow completed successfully!');
    console.log(`📊 Result: ${result}`);
    
    console.log('\n📍 Step 4: Testing connection status...');
    const status = await gmailService.getConnectionStatus();
    console.log('📊 Connection status:', status);
    
    console.log('\n✅ All tests passed! Gmail integration is working.');
    
    await gmailService.shutdown();
    process.exit(0);
    
  } catch (error) {
    console.log('\n❌ OAuth flow failed:');
    console.log(`   Error: ${error.message}`);
    console.log(`   Code: ${error.code || 'unknown'}`);
    
    if (error.message.includes('invalid_grant')) {
      console.log('\n🔧 Troubleshooting "invalid_grant":');
      console.log('   1. Check system clock (most common cause)');
      console.log('   2. Verify Google Cloud Console redirect URI');
      console.log('   3. Clear browser OAuth cache');
      console.log('   4. Try again immediately (codes expire quickly)');
    }
    
    process.exit(1);
  }
}

// Handle graceful shutdown
process.on('SIGINT', () => {
  console.log('\n⏹️  Test interrupted by user');
  process.exit(0);
});

console.log('⏱️  Starting test in 2 seconds...');
console.log('   (Press Ctrl+C to cancel)\n');

setTimeout(testAppOAuth, 2000);