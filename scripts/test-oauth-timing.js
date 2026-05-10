#!/usr/bin/env node

/**
 * Test OAuth timing to see if there's a timing issue causing invalid_grant
 */

import dotenv from 'dotenv';
import { google } from 'googleapis';
import http from 'http';
import url from 'url';

dotenv.config();

const clientId = process.env.GOOGLE_CLIENT_ID;
const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
const redirectUri = process.env.GOOGLE_REDIRECT_URI;

console.log('⏱️  Testing OAuth Timing Issues\n');

// Test with different delays
const delays = [0, 500, 1000, 2000]; // milliseconds

async function testWithDelay(delayMs) {
  console.log(`🧪 Testing with ${delayMs}ms delay...`);
  
  const oauth2Client = new google.auth.OAuth2(
    clientId,
    clientSecret,
    redirectUri
  );

  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: ['https://www.googleapis.com/auth/gmail.metadata', 'https://www.googleapis.com/auth/calendar.events.readonly'],
    redirect_uri: redirectUri,
    prompt: 'consent'
  });

  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      const parsedUrl = url.parse(req.url || '', true);
      
      if (parsedUrl.pathname === '/auth/google/callback') {
        const code = parsedUrl.query.code;
        const error = parsedUrl.query.error;
        
        if (code) {
          console.log(`   📝 Code received, waiting ${delayMs}ms before exchange...`);
          
          // Add delay before token exchange
          setTimeout(async () => {
            try {
              console.log(`   🔄 Exchanging token (after ${delayMs}ms delay)...`);
              const startTime = Date.now();
              
              const { tokens } = await oauth2Client.getToken(code);
              
              const exchangeTime = Date.now() - startTime;
              console.log(`   ✅ Success! Exchange took ${exchangeTime}ms`);
              
              res.writeHead(200, { 'Content-Type': 'text/html' });
              res.end(`<html><body><h1>Success with ${delayMs}ms delay</h1></body></html>`);
              
              server.close();
              resolve({ delayMs, success: true, exchangeTime });
              
            } catch (tokenError) {
              console.log(`   ❌ Failed: ${tokenError.message}`);
              
              res.writeHead(500, { 'Content-Type': 'text/html' });
              res.end(`<html><body><h1>Failed with ${delayMs}ms delay</h1><p>${tokenError.message}</p></body></html>`);
              
              server.close();
              resolve({ delayMs, success: false, error: tokenError.message });
            }
          }, delayMs);
          
        } else if (error) {
          console.log(`   ❌ OAuth error: ${error}`);
          server.close();
          resolve({ delayMs, success: false, error: `OAuth error: ${error}` });
        }
      }
    });

    server.listen(8080, 'localhost', () => {
      console.log(`   🌐 Server started, opening: ${authUrl}`);
      console.log(`   📋 Manual URL: ${authUrl}`);
    });

    // Timeout after 30 seconds
    setTimeout(() => {
      server.close();
      resolve({ delayMs, success: false, error: 'Timeout' });
    }, 30000);
  });
}

console.log('⚠️  This test requires manual interaction for each delay test.');
console.log('📝 You\'ll need to authorize in browser for each test.\n');

// Run tests sequentially (requires manual intervention)
console.log('🚨 Press Ctrl+C after first test completes, then modify delays array to test others\n');

const result = await testWithDelay(delays[0]);
console.log('\n📊 Result:', result);

if (result.success) {
  console.log('\n✅ This delay worked! Try using similar timing in the app.');
} else {
  console.log('\n❌ This delay failed. The issue may not be timing-related.');
  console.log('💡 Consider testing different delays or checking other factors.');
}

process.exit(0);