#!/usr/bin/env node

/**
 * Google Cloud Console Configuration Verifier
 * Helps verify that Google Cloud Console is properly configured
 */

import dotenv from 'dotenv';
import https from 'https';

dotenv.config({ path: '.env' });
dotenv.config({ path: '.env.local', override: true });

const clientId = process.env.GOOGLE_CLIENT_ID;
const redirectUri = process.env.GOOGLE_REDIRECT_URI;

console.log('☁️  Google Cloud Console Configuration Verifier\n');

console.log('📋 Current Configuration:');
console.log(`Client ID: ${clientId}`);
console.log(`Redirect URI: ${redirectUri}`);
console.log(`Project: personalflow-462313\n`);

console.log('🔍 Verification Checklist:\n');

// 1. Check credential type
console.log('1. ✅ Credential Type Verification:');
if (clientId.includes('j21v2jjbba5pbja1hnsrphilg8tagqau')) {
  console.log('   ✅ Using Web Application credential (correct)');
} else {
  console.log('   ❌ Not using the Web Application credential');
  console.log('   🔧 Switch to: 711433589690-j21v2jjbba5pbja1hnsrphilg8tagqau.apps.googleusercontent.com');
}

// 2. Redirect URI format
console.log('\n2. 🔗 Redirect URI Format:');
if (redirectUri.startsWith('http://127.0.0.1:8080/')) {
  console.log('   ✅ URI format is correct');
} else {
  console.log('   ⚠️  URI format may need adjustment');
}

// 3. Manual verification steps
console.log('\n3. 📝 Manual Verification Required:');
console.log('   Please verify in Google Cloud Console:');
console.log('   👉 https://console.cloud.google.com/apis/credentials');
console.log('');
console.log('   Find OAuth 2.0 Client ID ending in: ...j21v2jjbba5pbja1hnsrphilg8tagqau');
console.log('   Click "Edit" and verify:');
console.log('');
console.log('   ✅ Application type: Web application');
console.log('   ✅ Authorized redirect URIs includes:');
console.log(`      ${redirectUri}`);
console.log('   ✅ No extra spaces or characters in URI');
console.log('   ✅ Exact match (case-sensitive)');

// 4. API enablement
console.log('\n4. 🔌 API Enablement:');
console.log('   Verify these APIs are enabled:');
console.log('   👉 https://console.cloud.google.com/apis/library');
console.log('');
console.log('   ✅ Gmail API');
console.log('   ✅ Google Calendar API');

// 5. Test API availability
console.log('\n5. 🧪 Testing API Endpoints:');

function testEndpoint(url, name) {
  return new Promise((resolve) => {
    const req = https.get(url, (res) => {
      console.log(`   ${name}: ${res.statusCode} (${res.statusCode < 500 ? '✅' : '❌'})`);
      resolve(res.statusCode);
    });
    
    req.on('error', (err) => {
      console.log(`   ${name}: ❌ Error - ${err.message}`);
      resolve(-1);
    });
    
    req.setTimeout(5000, () => {
      console.log(`   ${name}: ❌ Timeout`);
      req.destroy();
      resolve(-1);
    });
  });
}

async function runTests() {
  await testEndpoint('https://oauth2.googleapis.com/token', 'OAuth Token Endpoint');
  await testEndpoint('https://www.googleapis.com/oauth2/v1/userinfo', 'OAuth UserInfo Endpoint');
  await testEndpoint('https://gmail.googleapis.com/gmail/v1/users/me/profile', 'Gmail API Endpoint');
  await testEndpoint('https://www.googleapis.com/calendar/v3/users/me/calendarList', 'Calendar API Endpoint');
  
  console.log('\n6. 🎯 Common Issues & Solutions:');
  console.log('');
  console.log('   📍 Redirect URI Mismatch:');
  console.log('      - Must be EXACTLY: http://127.0.0.1:8080/auth/google/callback');
  console.log('      - No trailing slashes');
  console.log('      - Case sensitive');
  console.log('      - No extra parameters');
  console.log('');
  console.log('   📍 Wrong Credential Type:');
  console.log('      - Must be "Web application"');
  console.log('      - NOT "Desktop application"');
  console.log('      - NOT "Mobile application"');
  console.log('');
  console.log('   📍 API Not Enabled:');
  console.log('      - Gmail API must be enabled');
  console.log('      - Google Calendar API must be enabled');
  console.log('      - Check project: personalflow-462313');
  console.log('');
  console.log('   📍 Quota/Billing Issues:');
  console.log('      - Check if APIs have quota limits');
  console.log('      - Verify billing is set up if required');
  
  console.log('\n🔄 Next Steps:');
  console.log('1. Verify all items above in Google Cloud Console');
  console.log('2. If everything looks correct, run manual OAuth test:');
  console.log('   node scripts/manual-oauth-test.js');
  console.log('3. Check PersonalFlow app logs during OAuth attempt');
}

runTests();
