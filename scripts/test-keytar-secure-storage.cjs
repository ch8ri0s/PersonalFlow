#!/usr/bin/env node

/**
 * Test script to debug keytar secure storage issues with Gmail tokens
 */

const keytar = require('keytar');

console.log('🔒 Testing Keytar Secure Storage for Gmail Tokens\n');

const KEYCHAIN_SERVICE = 'PersonalFlow-Gmail';
const KEYCHAIN_ACCOUNT = 'oauth-tokens';

// Test credentials (mock data)
const testCredentials = {
  access_token: 'test-access-token-1234567890',
  refresh_token: 'test-refresh-token-0987654321',
  scope: 'https://www.googleapis.com/auth/gmail.readonly',
  token_type: 'Bearer',
  expiry_date: Date.now() + 3600000,
  saved_at: Date.now(),
  version: '1.0'
};

async function testKeytarOperations() {
  try {
    console.log('1️⃣ Testing keytar availability...');
    
    // Test if keytar is available and working
    const services = await keytar.findCredentials('test-service');
    console.log('✅ Keytar is accessible and working');

    console.log('\n2️⃣ Testing credential storage...');
    
    // Try to save test credentials
    await keytar.setPassword(
      KEYCHAIN_SERVICE,
      KEYCHAIN_ACCOUNT,
      JSON.stringify(testCredentials)
    );
    console.log('✅ Test credentials saved successfully');

    console.log('\n3️⃣ Testing credential retrieval...');
    
    // Try to retrieve the saved credentials
    const retrievedJson = await keytar.getPassword(KEYCHAIN_SERVICE, KEYCHAIN_ACCOUNT);
    
    if (!retrievedJson) {
      throw new Error('No credentials found after saving');
    }
    
    const retrievedCredentials = JSON.parse(retrievedJson);
    console.log('✅ Test credentials retrieved successfully');
    console.log('📊 Retrieved data structure:', {
      hasAccessToken: !!retrievedCredentials.access_token,
      hasRefreshToken: !!retrievedCredentials.refresh_token,
      scope: retrievedCredentials.scope,
      savedAt: new Date(retrievedCredentials.saved_at).toISOString()
    });

    console.log('\n4️⃣ Testing credential validation...');
    
    // Validate the retrieved credentials
    const requiredFields = ['access_token', 'refresh_token', 'token_type', 'expiry_date'];
    for (const field of requiredFields) {
      if (!retrievedCredentials[field]) {
        throw new Error(`Missing required field: ${field}`);
      }
    }
    console.log('✅ Credential validation passed');

    console.log('\n5️⃣ Testing credential deletion...');
    
    // Clean up test credentials
    await keytar.deletePassword(KEYCHAIN_SERVICE, KEYCHAIN_ACCOUNT);
    console.log('✅ Test credentials deleted successfully');

    // Verify deletion
    const deletedCheck = await keytar.getPassword(KEYCHAIN_SERVICE, KEYCHAIN_ACCOUNT);
    if (deletedCheck) {
      throw new Error('Credentials still exist after deletion');
    }
    console.log('✅ Deletion verified');

    console.log('\n🎉 All keytar secure storage tests passed!');
    console.log('🔒 Gmail token secure storage should work correctly.');
    
  } catch (error) {
    console.error('\n❌ Keytar secure storage test failed:');
    console.error('Error:', error.message);
    console.error('Stack:', error.stack);
    
    if (error.message.includes('Keychain cannot be found')) {
      console.error('\n🔧 Possible fixes:');
      console.error('- Run this from the main application process, not a standalone script');
      console.error('- Ensure macOS Keychain Access is enabled');
      console.error('- Try running: security unlock-keychain ~/Library/Keychains/login.keychain');
    } else if (error.message.includes('User interaction is not allowed')) {
      console.error('\n🔧 Possible fixes:');
      console.error('- This script needs to run in an interactive environment');
      console.error('- Try running the app normally where keychain access is allowed');
    } else if (error.message.includes('access denied') || error.message.includes('permission')) {
      console.error('\n🔧 Possible fixes:');
      console.error('- Grant keychain access permission to the PersonalFlow app');
      console.error('- Check System Preferences > Security & Privacy > Privacy > Accessibility');
      console.error('- Reset keychain permissions: security delete-generic-password -s PersonalFlow-Gmail');
    }
    
    process.exit(1);
  }
}

async function testAlternativeStorage() {
  console.log('\n🔄 Testing alternative secure storage methods...');
  
  try {
    // Test using a different service name
    const altService = 'PersonalFlow-Gmail-Test';
    const altAccount = 'test-tokens';
    
    await keytar.setPassword(altService, altAccount, 'test-value');
    const retrievedValue = await keytar.getPassword(altService, altAccount);
    
    if (retrievedValue === 'test-value') {
      console.log('✅ Alternative service name works');
      await keytar.deletePassword(altService, altAccount);
    } else {
      console.log('❌ Alternative service name failed');
    }
    
  } catch (error) {
    console.log('❌ Alternative storage test failed:', error.message);
  }
}

// Run the tests
console.log('🚀 Starting keytar secure storage diagnostic...\n');

testKeytarOperations()
  .then(() => testAlternativeStorage())
  .then(() => {
    console.log('\n✅ All tests completed successfully');
    process.exit(0);
  })
  .catch((error) => {
    console.error('\n💥 Test suite failed:', error.message);
    process.exit(1);
  }); 