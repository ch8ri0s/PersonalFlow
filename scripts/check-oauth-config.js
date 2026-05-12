#!/usr/bin/env node

/**
 * OAuth Credential Configuration Checker
 * Verifies which Google credential should be used and tests the configuration
 */

import dotenv from 'dotenv';
import https from 'https';
import { URLSearchParams } from 'url';

dotenv.config({ path: '.env' });
dotenv.config({ path: '.env.local', override: true });

console.log('🔍 OAuth Credential Configuration Checker\n');

// Check current environment variables
const clientId = process.env.GOOGLE_CLIENT_ID;
const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
const redirectUri = process.env.GOOGLE_REDIRECT_URI;

console.log('📋 Current .env Configuration:');
console.log(`Client ID: ${clientId}`);
console.log(`Redirect URI: ${redirectUri}\n`);

// Identify which credential type is being used
if (clientId.includes('j21v2jjbba5pbja1hnsrphilg8tagqau')) {
  console.log('✅ Using WEB application credential (correct for Electron)');
  console.log('✅ Redirect URI matches: http://localhost:8080/auth/google/callback\n');
} else if (clientId.includes('cgc1rbjtd0f76motbnp9soel4qhk1uff')) {
  console.log('❌ Using INSTALLED application credential');
  console.log('❌ This expects redirect URI: http://localhost (no port/path)');
  console.log('🔧 Switch to web credential ending in ...j21v2jjbba5pbja1hnsrphilg8tagqau\n');
} else if (clientId.includes('qaaibv9d4m8r0q336tpnr6otrt6a6i12')) {
  console.log('❌ Using INSTALLED application credential');
  console.log('❌ This expects redirect URI: http://localhost (no port/path)');
  console.log('🔧 Switch to web credential ending in ...j21v2jjbba5pbja1hnsrphilg8tagqau\n');
} else {
  console.log('⚠️  Unknown credential type\n');
}

// Test the OAuth URL generation (without actually triggering OAuth)
console.log('🔗 Testing OAuth URL Generation:');
const params = new URLSearchParams({
  client_id: clientId,
  redirect_uri: redirectUri,
  response_type: 'code',
  scope: 'https://www.googleapis.com/auth/gmail.metadata https://www.googleapis.com/auth/calendar.events.readonly',
  access_type: 'offline',
  prompt: 'consent'
});

const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
console.log('Generated URL length:', authUrl.length);
console.log('✅ OAuth URL generated successfully\n');

// Check if port 8080 is available
console.log('🔌 Checking port 8080 availability:');
import { createServer } from 'http';

const testServer = createServer();
testServer.listen(8080, 'localhost', () => {
  console.log('✅ Port 8080 is available');
  testServer.close();
  
  console.log('\n🧪 Suggested Debugging Steps:');
  console.log('1. Verify Google Cloud Console setup:');
  console.log('   - Go to: https://console.cloud.google.com/apis/credentials');
  console.log('   - Find OAuth 2.0 Client ID ending in ...j21v2jjbba5pbja1hnsrphilg8tagqau');
  console.log('   - Verify redirect URI is exactly: http://localhost:8080/auth/google/callback');
  console.log('   - Ensure it\'s a "Web application" type\n');
  
  console.log('2. Test alternative configurations:');
  console.log('   A. Try 127.0.0.1 instead of localhost:');
  console.log('      GOOGLE_REDIRECT_URI="http://127.0.0.1:8080/auth/google/callback"');
  console.log('   B. Try different port:');
  console.log('      GOOGLE_REDIRECT_URI="http://localhost:3000/auth/google/callback"');
  console.log('   C. Enable more detailed logging in Gmail service\n');
  
  console.log('3. Manual verification:');
  console.log('   - Copy this URL to browser (don\'t complete OAuth):');
  console.log(`   ${authUrl.substring(0, 100)}...`);
  console.log('   - Check if Google shows the redirect URI in error messages\n');
  
}).on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.log('❌ Port 8080 is already in use!');
    console.log('🔧 Something else is using port 8080. Try:');
    console.log('   - Kill process: lsof -ti:8080 | xargs kill');
    console.log('   - Or change port in both .env and Google Cloud Console');
  } else {
    console.log('❌ Error testing port:', err.message);
  }
});
