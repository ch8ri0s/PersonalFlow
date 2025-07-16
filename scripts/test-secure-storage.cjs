#!/usr/bin/env node

/**
 * Test script for our custom SecureStorage class
 */

// Since this is a CommonJS script and our project uses ES modules,
// we'll use dynamic import to test our SecureStorage class
async function testSecureStorage() {
  try {
    console.log('🔒 Testing PersonalFlow SecureStorage Class\n');

    // Import our SecureStorage class
    const { SecureStorage } = await import('../src/services/secureStorage.js');
    
    console.log('1️⃣ Creating SecureStorage instance...');
    const storage = new SecureStorage({
      service: 'PersonalFlow-Gmail-Test'
    });
    console.log('✅ SecureStorage instance created');

    console.log('\n2️⃣ Testing storage status check...');
    const status = await storage.getStorageStatus();
    console.log('📊 Storage status:', status);

    console.log('\n3️⃣ Testing credential storage...');
    const testCredentials = JSON.stringify({
      access_token: 'test-access-token-1234567890',
      refresh_token: 'test-refresh-token-0987654321',
      scope: 'https://www.googleapis.com/auth/gmail.readonly',
      token_type: 'Bearer',
      expiry_date: Date.now() + 3600000,
      saved_at: Date.now(),
      version: '1.0'
    });

    await storage.setCredentials('test-account', testCredentials);
    console.log('✅ Test credentials stored successfully');

    console.log('\n4️⃣ Testing credential retrieval...');
    const retrievedCredentials = await storage.getCredentials('test-account');
    
    if (!retrievedCredentials) {
      throw new Error('No credentials retrieved');
    }

    const parsedCredentials = JSON.parse(retrievedCredentials);
    console.log('✅ Test credentials retrieved successfully');
    console.log('📊 Retrieved data:', {
      hasAccessToken: !!parsedCredentials.access_token,
      hasRefreshToken: !!parsedCredentials.refresh_token,
      scope: parsedCredentials.scope
    });

    console.log('\n5️⃣ Testing credential deletion...');
    await storage.deleteCredentials('test-account');
    console.log('✅ Test credentials deleted successfully');

    // Verify deletion
    const deletedCheck = await storage.getCredentials('test-account');
    if (deletedCheck) {
      throw new Error('Credentials still exist after deletion');
    }
    console.log('✅ Deletion verified');

    console.log('\n🎉 All SecureStorage tests passed!');
    console.log('🔒 Our SecureStorage implementation is working correctly.');

  } catch (error) {
    console.error('\n❌ SecureStorage test failed:');
    console.error('Error:', error.message);
    console.error('Stack:', error.stack);
    process.exit(1);
  }
}

// Run the test
console.log('🚀 Starting SecureStorage diagnostic...\n');

testSecureStorage()
  .then(() => {
    console.log('\n✅ All tests completed successfully');
    process.exit(0);
  })
  .catch((error) => {
    console.error('\n💥 Test suite failed:', error.message);
    process.exit(1);
  }); 