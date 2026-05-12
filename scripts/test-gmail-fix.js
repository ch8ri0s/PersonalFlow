#!/usr/bin/env node

/**
 * Test script to verify Gmail OAuth fix
 * This mimics exactly what the app does
 */

import dotenv from 'dotenv';
import { google } from 'googleapis';
import http from 'http';
import url from 'url';
import { shell } from 'electron';

dotenv.config();

const clientId = process.env.GOOGLE_CLIENT_ID;
const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
const redirectUri = process.env.GOOGLE_REDIRECT_URI;

console.log('🧪 Testing Gmail OAuth Fix\n');

console.log('📋 Configuration:');
console.log(`Client ID: ${clientId?.substring(0, 20)}...`);
console.log(`Redirect URI: ${redirectUri}`);
console.log(`Client Secret: ${clientSecret?.substring(0, 10)}...\n`);

// Create OAuth2 client exactly like the app does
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

console.log('🔗 Generated OAuth URL:');
console.log(authUrl);
console.log('');

// Create server exactly like the app does (with the fix)
let oauthServer = null;

console.log('🚀 Starting OAuth flow...\n');

const oauthPromise = new Promise((resolve, reject) => {
  oauthServer = http.createServer(async (req, res) => {
    const parsedUrl = url.parse(req.url || '', true);
    
    console.log(`📥 Received callback: ${req.method} ${req.url}`);
    
    if (parsedUrl.pathname === '/auth/google/callback') {
      const code = parsedUrl.query.code;
      const error = parsedUrl.query.error;
      
      if (code) {
        console.log('✅ Authorization code received');
        console.log(`📝 Code prefix: ${code.substring(0, 20)}...`);
        
        try {
          console.log('🔄 Exchanging code for tokens...');
          const { tokens } = await oauth2Client.getToken(code);
          
          console.log('✅ Token exchange successful!');
          console.log(`📊 Tokens received:`);
          console.log(`   - Access token: ${tokens.access_token ? 'Yes' : 'No'}`);
          console.log(`   - Refresh token: ${tokens.refresh_token ? 'Yes' : 'No'}`);
          console.log(`   - Expires: ${new Date(tokens.expiry_date || 0).toISOString()}`);
          console.log(`   - Scopes: ${tokens.scope}`);
          
          res.writeHead(200, { 'Content-Type': 'text/html' });
          res.end(`
            <html>
              <body>
                <h1>✅ OAuth Test Successful!</h1>
                <p>Gmail integration is working correctly.</p>
                <p>You can close this window.</p>
              </body>
            </html>
          `);
          
          oauthServer?.close();
          resolve('OAuth test successful');
          
        } catch (tokenError) {
          console.log('❌ Token exchange failed:');
          console.log(`   Error: ${tokenError.message}`);
          
          res.writeHead(500, { 'Content-Type': 'text/html' });
          res.end(`
            <html>
              <body>
                <h1>❌ Token Exchange Failed</h1>
                <p>Error: ${tokenError.message}</p>
                <p>Check the terminal for details.</p>
              </body>
            </html>
          `);
          
          oauthServer?.close();
          reject(tokenError);
        }
      } else if (error) {
        console.log(`❌ Authorization error: ${error}`);
        
        res.writeHead(400, { 'Content-Type': 'text/html' });
        res.end(`
          <html>
            <body>
              <h1>❌ Authorization Failed</h1>
              <p>Error: ${error}</p>
            </body>
          </html>
        `);
        
        oauthServer?.close();
        reject(new Error(`OAuth error: ${error}`));
      }
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
    }
  });

  // Start server on localhost (the fix!)
  oauthServer.listen(8080, 'localhost', () => {
    console.log('✅ OAuth callback server started on http://localhost:8080');
    console.log('🌐 Opening browser...\n');
    
    // Try to open browser (will fail in headless environment)
    try {
      if (typeof shell !== 'undefined') {
        shell.openExternal(authUrl);
      } else {
        console.log('⚠️  Cannot open browser automatically');
        console.log('📋 Please copy this URL to your browser:');
        console.log(authUrl);
      }
    } catch (browserError) {
      console.log('⚠️  Cannot open browser automatically');
      console.log('📋 Please copy this URL to your browser:');
      console.log(authUrl);
    }
  });

  oauthServer.on('error', (error) => {
    console.log(`❌ Server error: ${error.message}`);
    reject(error);
  });

  // Timeout after 2 minutes
  setTimeout(() => {
    if (oauthServer) {
      oauthServer.close();
      reject(new Error('OAuth flow timed out'));
    }
  }, 120000);
});

// Wait for OAuth to complete
try {
  const result = await oauthPromise;
  console.log(`\n🎉 ${result}`);
  console.log('✅ Gmail integration should now work in your app!');
  process.exit(0);
} catch (error) {
  console.log(`\n❌ OAuth test failed: ${error.message}`);
  console.log('\n🔧 If you see "invalid_grant", the issue may be:');
  console.log('   1. System clock is wrong (check Date & Time preferences)');
  console.log('   2. Google Cloud Console redirect URI mismatch');
  console.log('   3. Authorization code expired (try again quickly)');
  process.exit(1);
}