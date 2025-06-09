#!/usr/bin/env node

/**
 * Debug script for Google OAuth "invalid_grant" error
 * This script helps identify and resolve common OAuth issues
 */

import dotenv from 'dotenv';
import https from 'https';
import { spawn } from 'child_process';
import os from 'os';

dotenv.config();

console.log('🔍 Google OAuth Debug Tool - Investigating "invalid_grant" error\n');

// 1. Check environment variables
console.log('📋 Step 1: Verifying Environment Variables');
const clientId = process.env.GOOGLE_CLIENT_ID;
const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
const redirectUri = process.env.GOOGLE_REDIRECT_URI;

if (!clientId || !clientSecret) {
  console.log('❌ Missing environment variables!');
  process.exit(1);
}

console.log(`✅ GOOGLE_CLIENT_ID: ${clientId.substring(0, 20)}...`);
console.log(`✅ GOOGLE_CLIENT_SECRET: ${clientSecret.substring(0, 15)}...`);
console.log(`✅ GOOGLE_REDIRECT_URI: ${redirectUri}\n`);

// 2. Check system clock
console.log('🕐 Step 2: Checking System Clock');
const now = new Date();
console.log(`Local time: ${now.toISOString()}`);

// Check if clock is synchronized
try {
  const ntpCheck = spawn('sntp', ['-s'], { stdio: 'pipe' });
  ntpCheck.on('close', (code) => {
    if (code === 0) {
      console.log('✅ System clock appears synchronized');
    } else {
      console.log('⚠️  System clock may be out of sync - this is the #1 cause of invalid_grant!');
      console.log('💡 Try: sudo sntp -sS time.apple.com');
    }
  });
} catch (error) {
  console.log('⚠️  Could not check clock sync');
}

// 3. Validate redirect URI format
console.log('\n🔗 Step 3: Validating Redirect URI');
if (redirectUri === 'http://localhost:8080/auth/google/callback') {
  console.log('✅ Redirect URI format is correct');
} else {
  console.log('❌ Redirect URI may be incorrect');
  console.log('Expected: http://localhost:8080/auth/google/callback');
  console.log(`Actual: ${redirectUri}`);
}

// 4. Check Google Cloud Console configuration
console.log('\n☁️  Step 4: Google Cloud Console Checklist');
console.log('Please verify in Google Cloud Console:');
console.log(`   📍 Project: personalflow-462313`);
console.log(`   🆔 Client ID: ${clientId}`);
console.log(`   🔄 Authorized redirect URIs includes: ${redirectUri}`);
console.log(`   ✅ Gmail API is enabled`);
console.log(`   ✅ Calendar API is enabled`);

// 5. Test OAuth endpoint connectivity
console.log('\n🌐 Step 5: Testing Google OAuth Endpoint');
const testOAuthEndpoint = () => {
  return new Promise((resolve, reject) => {
    const req = https.get('https://oauth2.googleapis.com/token', (res) => {
      if (res.statusCode === 405) { // Method not allowed is expected for GET
        console.log('✅ Google OAuth endpoint is reachable');
        resolve(true);
      } else {
        console.log(`⚠️  Unexpected response: ${res.statusCode}`);
        resolve(false);
      }
    });
    
    req.on('error', (error) => {
      console.log('❌ Cannot reach Google OAuth endpoint:', error.message);
      reject(error);
    });
    
    req.setTimeout(5000, () => {
      req.destroy();
      console.log('❌ Timeout connecting to Google OAuth endpoint');
      reject(new Error('Timeout'));
    });
  });
};

testOAuthEndpoint().catch(() => {});

// 6. Common solutions
setTimeout(() => {
  console.log('\n🛠️  Common Solutions for "invalid_grant":');
  console.log('');
  console.log('1. 🕐 SYSTEM CLOCK (Most Common)');
  console.log('   • Run: sudo sntp -sS time.apple.com');
  console.log('   • Or go to System Preferences > Date & Time > Set automatically');
  console.log('');
  console.log('2. 🔄 CODE EXPIRATION');
  console.log('   • Authorization codes expire in ~10 minutes');
  console.log('   • Try the OAuth flow again immediately');
  console.log('');
  console.log('3. 🔗 REDIRECT URI MISMATCH');
  console.log('   • Ensure Google Cloud Console has exact URI: http://localhost:8080/auth/google/callback');
  console.log('   • No trailing slashes, exact match required');
  console.log('');
  console.log('4. 🆔 CREDENTIAL ISSUES');
  console.log('   • Verify Client ID and Secret match Google Cloud Console');
  console.log('   • Make sure you\'re using Web Application credentials, not Desktop');
  console.log('');
  console.log('5. 🔐 ALREADY AUTHORIZED');
  console.log('   • Revoke existing authorization at https://myaccount.google.com/permissions');
  console.log('   • Clear app keychain: security delete-generic-password -s "PersonalFlow-Gmail"');
  console.log('');
  console.log('6. 🌐 NETWORK/FIREWALL');
  console.log('   • Check if corporate firewall blocks OAuth');
  console.log('   • Try different network if possible');
  console.log('');
  console.log('🎯 Next Steps:');
  console.log('1. Fix system clock if needed');
  console.log('2. Clear existing authorization');
  console.log('3. Restart your app');
  console.log('4. Try OAuth flow again');
}, 1000);
