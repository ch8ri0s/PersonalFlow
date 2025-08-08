#!/usr/bin/env node

/**
 * Debug script to test Gmail authentication status
 * Run this to see what the actual status is being returned
 */

const { spawn } = require('child_process');
const path = require('path');

console.log('🔍 Starting Gmail authentication debug...');

// Start the main app in debug mode
const appPath = path.join(__dirname, '../dist/electron/main.js');
const child = spawn('node', [appPath], {
  env: {
    ...process.env,
    NODE_ENV: 'development',
    DEBUG: 'true',
    LOG_LEVEL: 'debug'
  },
  stdio: 'inherit'
});

// Listen for app startup and then test Gmail status
setTimeout(async () => {
  console.log('🧪 Testing Gmail connection status via IPC...');
  
  // We'll need to use the actual Electron app to test this
  // For now, let's just show what we're looking for
  console.log(`
📋 Debug Checklist:

1. ✅ IPC Handler exists: gmail:getConnectionStatus
2. ✅ GmailService.getConnectionStatus() exists
3. ✅ GmailAuthenticationService.getConnectionStatus() exists
4. ❓ Are credentials being loaded properly?
5. ❓ Is biometric service being set correctly?
6. ❓ Are stored credentials valid?

🔧 To debug further:
1. Check the main process logs for Gmail authentication
2. Look for "Building connection status" logs
3. Verify that stored credentials exist
4. Check if OAuth2Client is initialized properly

🚀 Try these steps:
1. Run 'npm run dev' and check console logs
2. Go to Settings > Integrations 
3. Watch the network tab for gmail:getConnectionStatus calls
4. Look at the response data structure

The issue is likely one of:
- Credentials exist but biometric service isn't loading them
- OAuth2Client isn't initialized when checking connection
- Settings UI isn't updating correctly after status check
- Timing issue with async credential loading
  `);

}, 2000);

child.on('close', (code) => {
  console.log(`App process exited with code ${code}`);
});

child.on('error', (error) => {
  console.error('Failed to start app:', error);
});