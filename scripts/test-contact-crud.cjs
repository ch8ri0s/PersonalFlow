#!/usr/bin/env node

const { execSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

function log(message, type = 'info') {
  const colors = {
    info: '\x1b[36m',    // cyan
    success: '\x1b[32m', // green
    warning: '\x1b[33m', // yellow
    error: '\x1b[31m',   // red
    reset: '\x1b[0m'     // reset
  };
  console.log(`${colors[type]}[contact-test] ${message}${colors.reset}`);
}

function getCurrentNodeVersion() {
  try {
    return execSync('node --version', { encoding: 'utf8' }).trim();
  } catch (error) {
    return null;
  }
}

function runCommand(command, options = {}) {
  log(`Running: ${command}`, 'info');
  try {
    const result = execSync(command, { 
      encoding: 'utf8', 
      stdio: 'inherit',
      ...options 
    });
    return result;
  } catch (error) {
    log(`Command failed: ${error.message}`, 'error');
    throw error;
  }
}

function rebuildForElectron() {
  log('Rebuilding native modules for Electron...', 'info');
  try {
    // First, clean any existing builds
    runCommand('npm run build:clean || true');
    
    // Use the rebuild script that properly handles Electron
    runCommand('npm run rebuild-electron');
    log('✅ Successfully rebuilt native modules for Electron', 'success');
  } catch (error) {
    log('❌ Failed to rebuild for Electron, trying alternative method...', 'warning');
    try {
      // Alternative rebuild method
      runCommand('npx electron-rebuild');
      log('✅ Successfully rebuilt with electron-rebuild', 'success');
    } catch (altError) {
      log('❌ All rebuild methods failed', 'error');
      throw altError;
    }
  }
}

function buildApp() {
  log('Building application...', 'info');
  try {
    runCommand('npm run build');
    log('✅ Application built successfully', 'success');
  } catch (error) {
    log('❌ Build failed', 'error');
    throw error;
  }
}

function runUnitTests() {
  log('Running unit tests for contact functionality...', 'info');
  try {
    runCommand('npm run test:unit -- --testPathPattern="ContactTable.test.tsx" --verbose');
  } catch (error) {
    log('❌ Unit tests failed', 'error');
    throw error;
  }
}

function runE2ETests() {
  log('Running e2e tests for contact functionality...', 'info');
  try {
    // Make sure we rebuild for Electron first
    rebuildForElectron();
    
    // Build the app
    buildApp();
    
    // Run the e2e tests with proper timeout
    runCommand('npx playwright test --project=electron --grep="contact" --reporter=line', {
      timeout: 120000 // 2 minutes timeout
    });
  } catch (error) {
    log('❌ E2E tests failed', 'error');
    throw error;
  }
}

function runDiagnosticTest() {
  log('Running diagnostic test to check UI state...', 'info');
  try {
    // Create a simple diagnostic test
    const diagnosticTest = `
const { test, expect, _electron as electron } = require('@playwright/test');
const path = require('path');

test('diagnostic - check UI state', async () => {
  const electronApp = await electron.launch({
    args: [path.join(__dirname, '../dist-electron/main/index.cjs')],
    env: {
      ...process.env,
      NODE_ENV: 'test',
      TESTING: 'true',
    },
    timeout: 60000,
  });

  const window = await electronApp.firstWindow();
  await window.waitForLoadState('domcontentloaded');
  
  // Wait a bit for React to mount
  await window.waitForTimeout(5000);
  
  // Check what's actually in the body
  const bodyContent = await window.evaluate(() => {
    return {
      innerHTML: document.body.innerHTML,
      hasChildren: document.body.children.length > 0,
      title: document.title,
      url: window.location.href
    };
  });
  
  console.log('=== DIAGNOSTIC INFO ===');
  console.log('Title:', bodyContent.title);
  console.log('URL:', bodyContent.url);
  console.log('Body has children:', bodyContent.hasChildren);
  console.log('Body innerHTML length:', bodyContent.innerHTML.length);
  console.log('Body content preview:', bodyContent.innerHTML.substring(0, 500));
  
  // Take a screenshot
  await window.screenshot({ path: 'diagnostic-screenshot.png' });
  
  await electronApp.close();
});
`;
    
    fs.writeFileSync('diagnostic-test.js', diagnosticTest);
    runCommand('npx playwright test diagnostic-test.js --reporter=line');
    
    // Clean up
    fs.unlinkSync('diagnostic-test.js');
    
  } catch (error) {
    log('❌ Diagnostic test failed', 'error');
    throw error;
  }
}

function runDatabaseTest() {
  log('Running database connectivity test...', 'info');
  
  try {
    // Create a simple database test that uses the same Node version as the app
    const testScript = `
const path = require('path');
const Database = require('better-sqlite3');

const dbPath = path.join(__dirname, 'userData', 'database.db');
console.log('Testing database at:', dbPath);

try {
  const db = new Database(dbPath, { readonly: true });
  
  // Test contact queries
  const contactsCount = db.prepare('SELECT COUNT(*) as count FROM contacts').get();
  console.log('✅ Contacts count:', contactsCount.count);
  
  const sampleContacts = db.prepare('SELECT id, first_name, last_name FROM contacts LIMIT 3').all();
  console.log('✅ Sample contacts:', JSON.stringify(sampleContacts, null, 2));
  
  db.close();
  console.log('✅ Database test completed successfully');
} catch (error) {
  console.error('❌ Database test failed:', error.message);
  process.exit(1);
}
`;
    
    fs.writeFileSync('temp-db-test.js', testScript);
    
    // Run the test with the Electron's Node.js version
    runCommand('node temp-db-test.js');
    
    // Clean up
    fs.unlinkSync('temp-db-test.js');
    
    log('✅ Database test completed successfully', 'success');
  } catch (error) {
    // Clean up on error
    try { fs.unlinkSync('temp-db-test.js'); } catch {}
    log(`❌ Database test failed: ${error.message}`, 'error');
    throw error;
  }
}

// Main execution
async function main() {
  const testType = process.argv[2] || 'unit';
  
  log(`Starting contact CRUD tests (${testType})...`, 'info');
  log(`Node.js version: ${getCurrentNodeVersion()}`, 'info');
  
  try {
    switch (testType) {
      case 'unit':
        await runUnitTests();
        break;
        
      case 'e2e':
        await runE2ETests();
        break;
        
      case 'diagnostic':
        await runDiagnosticTest();
        break;
        
      case 'db':
        await runDatabaseTest();
        break;
        
      case 'all':
        log('Running all contact tests...', 'info');
        await runDatabaseTest();
        await runUnitTests();
        await runE2ETests();
        break;
        
      default:
        log(`Unknown test type: ${testType}`, 'error');
        log('Available options: unit, e2e, db, all', 'info');
        process.exit(1);
    }
    
    log('🎉 All contact tests completed successfully!', 'success');
  } catch (error) {
    log(`❌ Contact tests failed: ${error.message}`, 'error');
    process.exit(1);
  }
}

// Handle process cleanup
process.on('SIGINT', () => {
  log('Received SIGINT, cleaning up...', 'warning');
  try { fs.unlinkSync('temp-db-test.js'); } catch {}
  process.exit(0);
});

process.on('SIGTERM', () => {
  log('Received SIGTERM, cleaning up...', 'warning');
  try { fs.unlinkSync('temp-db-test.js'); } catch {}
  process.exit(0);
});

main().catch(error => {
  log(`Unhandled error: ${error.message}`, 'error');
  process.exit(1);
}); 