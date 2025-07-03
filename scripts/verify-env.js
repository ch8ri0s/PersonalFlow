#!/usr/bin/env node

/**
 * Verification script to check if Google OAuth environment variables are properly set
 */

import dotenv from 'dotenv';
dotenv.config({ path: '.env' });
dotenv.config({ path: '.env.local', override: true });

console.log('🔍 Checking Google OAuth Environment Variables...\n');

const requiredVars = [
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GOOGLE_REDIRECT_URI'
];

let allGood = true;

requiredVars.forEach(varName => {
  const value = process.env[varName];
  if (value) {
    console.log(`✅ ${varName}: ${value.substring(0, 20)}...`);
  } else {
    console.log(`❌ ${varName}: NOT SET`);
    allGood = false;
  }
});

console.log('\n📋 Summary:');
if (allGood) {
  console.log('✅ All Google OAuth environment variables are properly configured!');
  console.log('🚀 Your Gmail integration should work correctly.');
} else {
  console.log('❌ Some environment variables are missing.');
  console.log('📝 Please check your .env file and ensure all variables are set.');
}

console.log('\n📍 Expected .env file format:');
console.log(`GOOGLE_CLIENT_ID="your-client-id-here"
GOOGLE_CLIENT_SECRET="your-client-secret-here"  
GOOGLE_REDIRECT_URI="http://localhost:8080/auth/google/callback"`);
