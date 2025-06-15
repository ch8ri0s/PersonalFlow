#!/usr/bin/env node

/**
 * Test keytar functionality to debug the setPassword issue
 */

console.log('🔍 Testing keytar functionality...\n');

async function testKeytar() {
  try {
    // Test ES module import
    console.log('📍 Testing ES module import...');
    const keytarModule = await import('keytar');
    console.log('✅ ES module import successful');
    console.log('📊 Available methods:', Object.keys(keytarModule));
    
    // Get the actual keytar object
    const keytar = keytarModule.default || keytarModule;
    console.log('📊 Keytar object methods:', Object.keys(keytar));
    
    // Test setPassword function exists
    console.log('\n📍 Testing setPassword function...');
    if (typeof keytar.setPassword === 'function') {
      console.log('✅ setPassword function exists');
    } else {
      console.log('❌ setPassword function missing');
      console.log('📊 Type:', typeof keytar.setPassword);
    }
    
    // Test actual functionality
    console.log('\n📍 Testing keytar operations...');
    const testService = 'PersonalFlow-Test';
    const testAccount = 'test-account';
    const testPassword = 'test-password-123';
    
    // Set password
    await keytar.setPassword(testService, testAccount, testPassword);
    console.log('✅ setPassword successful');
    
    // Get password
    const retrieved = await keytar.getPassword(testService, testAccount);
    if (retrieved === testPassword) {
      console.log('✅ getPassword successful');
    } else {
      console.log('❌ getPassword failed');
      console.log(`   Expected: ${testPassword}`);
      console.log(`   Got: ${retrieved}`);
    }
    
    // Delete password
    await keytar.deletePassword(testService, testAccount);
    console.log('✅ deletePassword successful');
    
    console.log('\n🎉 All keytar tests passed!');
    
  } catch (error) {
    console.log('\n❌ Keytar test failed:');
    console.log(`   Error: ${error.message}`);
    console.log(`   Stack: ${error.stack}`);
    
    if (error.message.includes('setPassword is not a function')) {
      console.log('\n🔧 Troubleshooting suggestions:');
      console.log('   1. Keytar native module may need rebuilding');
      console.log('   2. Try: npm run rebuild-electron');
      console.log('   3. Check if running in correct Node.js context');
    }
  }
}

testKeytar();