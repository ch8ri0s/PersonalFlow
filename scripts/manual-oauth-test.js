#!/usr/bin/env node

/**
 * Advanced Gmail OAuth Debugger
 * Manually tests the OAuth flow step by step to identify the exact failure point
 */

import dotenv from 'dotenv';
import https from 'https';
import http from 'http';
import { URLSearchParams } from 'url';
import url from 'url';

dotenv.config();

const clientId = process.env.GOOGLE_CLIENT_ID;
const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
const redirectUri = process.env.GOOGLE_REDIRECT_URI;

console.log('🔬 Advanced Gmail OAuth Debugger\n');

// Step 1: Generate OAuth URL
console.log('📍 Step 1: Generating OAuth URL');
const params = new URLSearchParams({
  client_id: clientId,
  redirect_uri: redirectUri,
  response_type: 'code',
  scope: 'https://www.googleapis.com/auth/gmail.metadata https://www.googleapis.com/auth/calendar.events.readonly',
  access_type: 'offline',
  prompt: 'consent'
});

const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
console.log('✅ OAuth URL generated');
console.log(`🔗 URL: ${authUrl}\n`);

// Step 2: Start local server to capture the callback
console.log('📍 Step 2: Starting callback server');
let authCode = null;
let authError = null;

const server = http.createServer((req, res) => {
  const parsedUrl = url.parse(req.url, true);
  
  console.log(`📥 Received request: ${req.method} ${req.url}`);
  console.log(`📍 Pathname: ${parsedUrl.pathname}`);
  console.log(`📝 Query params:`, parsedUrl.query);
  
  if (parsedUrl.pathname === '/auth/google/callback') {
    authCode = parsedUrl.query.code;
    authError = parsedUrl.query.error;
    
    if (authCode) {
      console.log(`✅ Authorization code received: ${authCode.substring(0, 20)}...`);
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`
        <html><body>
          <h1>✅ Code Received!</h1>
          <p>Authorization code: ${authCode.substring(0, 20)}...</p>
          <p>Close this window and check the terminal.</p>
        </body></html>
      `);
    } else if (authError) {
      console.log(`❌ Authorization error: ${authError}`);
      res.writeHead(400, { 'Content-Type': 'text/html' });
      res.end(`
        <html><body>
          <h1>❌ Authorization Error</h1>
          <p>Error: ${authError}</p>
          <p>Close this window and check the terminal.</p>
        </body></html>
      `);
    } else {
      console.log('❌ No code or error received');
      res.writeHead(400, { 'Content-Type': 'text/html' });
      res.end(`
        <html><body>
          <h1>❌ No Authorization Code</h1>
          <p>No code or error received in callback.</p>
        </body></html>
      `);
    }
    
    // Close server after receiving callback
    setTimeout(() => {
      server.close();
      if (authCode && !authError) {
        console.log('\n📍 Step 3: Testing token exchange');
        testTokenExchange(authCode);
      } else {
        console.log('\n❌ Cannot proceed to token exchange due to authorization error');
        process.exit(1);
      }
    }, 1000);
  } else {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not Found');
  }
});

server.listen(8080, '127.0.0.1', () => {
  console.log('✅ Server started on http://127.0.0.1:8080');
  console.log('\n🌐 Next Steps:');
  console.log('1. Copy this URL to your browser:');
  console.log(`   ${authUrl}`);
  console.log('2. Complete the Google authorization');
  console.log('3. You should be redirected back here');
  console.log('4. Check this terminal for results\n');
  console.log('⏱️  Waiting for authorization (timeout in 5 minutes)...\n');
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.log('❌ Port 8080 is already in use!');
    console.log('Kill any existing processes: lsof -ti:8080 | xargs kill');
  } else {
    console.log('❌ Server error:', err);
  }
  process.exit(1);
});

// Timeout after 5 minutes
setTimeout(() => {
  console.log('\n⏰ Timeout - no authorization received');
  server.close();
  process.exit(1);
}, 300000);

// Step 3: Test token exchange
async function testTokenExchange(code) {
  console.log('🔄 Exchanging authorization code for tokens...');
  
  const tokenData = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code: code,
    grant_type: 'authorization_code',
    redirect_uri: redirectUri
  });

  const postData = tokenData.toString();
  
  console.log('📤 Token exchange request:');
  console.log(`   URL: https://oauth2.googleapis.com/token`);
  console.log(`   Method: POST`);
  console.log(`   Client ID: ${clientId}`);
  console.log(`   Redirect URI: ${redirectUri}`);
  console.log(`   Code length: ${code.length}`);
  console.log(`   Grant type: authorization_code\n`);

  const options = {
    hostname: 'oauth2.googleapis.com',
    path: '/token',
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(postData)
    }
  };

  const req = https.request(options, (res) => {
    let data = '';
    
    console.log(`📥 Response status: ${res.statusCode}`);
    console.log(`📥 Response headers:`, res.headers);
    
    res.on('data', (chunk) => {
      data += chunk;
    });
    
    res.on('end', () => {
      console.log('\n📄 Response body:');
      try {
        const response = JSON.parse(data);
        console.log(JSON.stringify(response, null, 2));
        
        if (response.error) {
          console.log('\n❌ Token exchange failed!');
          console.log(`Error: ${response.error}`);
          if (response.error_description) {
            console.log(`Description: ${response.error_description}`);
          }
          
          // Provide specific help for common errors
          if (response.error === 'invalid_grant') {
            console.log('\n🔧 Specific help for invalid_grant:');
            console.log('1. Check if redirect URI in Google Cloud Console matches exactly:');
            console.log(`   ${redirectUri}`);
            console.log('2. Ensure system clock is synchronized');
            console.log('3. Make sure you completed authorization quickly (codes expire)');
            console.log('4. Verify you\'re using Web Application credentials, not Desktop');
          }
        } else {
          console.log('\n✅ Token exchange successful!');
          console.log('OAuth flow is working correctly.');
        }
      } catch (err) {
        console.log('Raw response:', data);
        console.log('❌ Failed to parse JSON response');
      }
    });
  });

  req.on('error', (err) => {
    console.log('❌ Request error:', err);
  });

  req.write(postData);
  req.end();
}
