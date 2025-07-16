#!/usr/bin/env node

/**
 * Diagnostic script to test Gmail credential storage and retrieval
 * This helps debug why successful OAuth shows as disconnected
 */

import dotenv from 'dotenv';
dotenv.config({ path: '.env' });
dotenv.config({ path: '.env.local', override: true });

import { SecureStorage } from '../src/services/secureStorage.js';
import { GmailService } from '../src/main/services/gmailService.js';

console.log('🔍 Gmail Credentials Diagnostic Tool\n');

async function diagnoseGmailCredentials() {
  try {
    console.log('1️⃣ Testing SecureStorage directly...');
    
    // Test SecureStorage instance
    const storage = new SecureStorage({
      service: 'PersonalFlow-Gmail'
    });
    
    // Check storage status
    const storageStatus = await storage.getStorageStatus();
    console.log('📊 Storage Status:', storageStatus);
    
    console.log('\n2️⃣ Checking for existing Gmail credentials...');
    
    // Check if credentials exist
    const existingCredentials = await storage.getCredentials('oauth-tokens');
    if (existingCredentials) {
      console.log('✅ Found existing credentials in storage');
      
      try {
        const parsedCredentials = JSON.parse(existingCredentials);
        console.log('📊 Credential structure:', {
          hasAccessToken: !!parsedCredentials.access_token,
          hasRefreshToken: !!parsedCredentials.refresh_token,
          scope: parsedCredentials.scope,
          tokenType: parsedCredentials.token_type,
          expiryDate: parsedCredentials.expiry_date ? new Date(parsedCredentials.expiry_date).toISOString() : 'none',
          isExpired: parsedCredentials.expiry_date ? parsedCredentials.expiry_date <= Date.now() : 'unknown',
          savedAt: parsedCredentials.saved_at ? new Date(parsedCredentials.saved_at).toISOString() : 'none',
          version: parsedCredentials.version
        });
      } catch (parseError) {
        console.error('❌ Failed to parse stored credentials:', parseError);
      }
    } else {
      console.log('ℹ️ No existing credentials found in storage');
    }
    
    console.log('\n3️⃣ Testing GmailService initialization...');
    
    // Test GmailService
    const gmailService = new GmailService();
    
    // Wait for initialization
    console.log('⏳ Waiting for GmailService initialization...');
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    console.log('\n4️⃣ Testing connection status...');
    
    // Check connection status
    const connectionStatus = await gmailService.getConnectionStatus();
    console.log('📊 Connection Status:', connectionStatus);
    
    if (!connectionStatus.connected && existingCredentials) {
      console.log('\n❌ ISSUE DETECTED: Credentials exist but connection shows as disconnected');
      console.log('🔍 This suggests an issue with credential loading or validation in GmailService');
      
      // Try to diagnose further
      console.log('\n5️⃣ Advanced diagnostics...');
      
      try {
        console.log('🔄 Attempting to recreate the credential loading process...');
        
        // Manually test the credential loading process
        const credentialsJson = await storage.getCredentials('oauth-tokens');
        if (credentialsJson) {
          const storedData = JSON.parse(credentialsJson);
          
          // Test validation logic
          const requiredFields = ['access_token', 'refresh_token', 'token_type', 'expiry_date'];
          const missingFields = requiredFields.filter(field => !storedData[field]);
          
          if (missingFields.length > 0) {
            console.log('❌ Missing required fields:', missingFields);
          } else {
            console.log('✅ All required fields present');
          }
          
          // Test token formats
          if (typeof storedData.access_token !== 'string' || storedData.access_token.length < 10) {
            console.log('❌ Invalid access token format');
          } else {
            console.log('✅ Access token format valid');
          }
          
          if (typeof storedData.refresh_token !== 'string' || storedData.refresh_token.length < 10) {
            console.log('❌ Invalid refresh token format');
          } else {
            console.log('✅ Refresh token format valid');
          }
          
          // Check expiry
          if (storedData.expiry_date && storedData.expiry_date <= Date.now()) {
            console.log('⚠️ Tokens are expired');
            console.log('🔄 This might require token refresh');
          } else {
            console.log('✅ Tokens are not expired');
          }
        }
      } catch (diagError) {
        console.error('❌ Advanced diagnostics failed:', diagError);
      }
    } else if (connectionStatus.connected) {
      console.log('✅ Connection status is working correctly');
    } else {
      console.log('ℹ️ No credentials found, connection correctly shows as disconnected');
    }
    
    console.log('\n6️⃣ Environment Configuration Check...');
    
    // Check environment variables
    const requiredEnvVars = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI'];
    for (const envVar of requiredEnvVars) {
      if (process.env[envVar]) {
        console.log(`✅ ${envVar}: Set`);
      } else {
        console.log(`❌ ${envVar}: Missing`);
      }
    }
    
    console.log('\n🎯 DIAGNOSIS COMPLETE\n');
    
    if (!connectionStatus.connected && existingCredentials) {
      console.log('🚨 LIKELY ISSUE: Timing or credential validation problem in GmailService');
      console.log('💡 SUGGESTED SOLUTIONS:');
      console.log('   1. Check if GmailService properly loads credentials on initialization');
      console.log('   2. Verify credential validation logic isn\'t too strict');
      console.log('   3. Ensure OAuth2Client is properly initialized before credential checks');
      console.log('   4. Add retry logic for credential loading');
    } else {
      console.log('✅ Gmail credentials and connection status appear to be working correctly');
    }
    
  } catch (error) {
    console.error('❌ Diagnostic failed:', error);
    process.exit(1);
  }
}

// Run the diagnostic
diagnoseGmailCredentials().catch(console.error); 