#!/usr/bin/env node

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

function log(message) {
  console.log(`[rebuild-native] ${message}`);
}

function logError(message, error) {
  console.error(`[rebuild-native] ERROR: ${message}`);
  if (error) {
    console.error(error);
  }
}

function checkElectronVersion() {
  try {
    const packageJson = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
    return packageJson.devDependencies?.electron || packageJson.dependencies?.electron;
  } catch (error) {
    return null;
  }
}

function rebuildForElectron() {
  log('Rebuilding native modules for Electron...');
  try {
    execSync('npx electron-rebuild -f -w better-sqlite3 --verbose', { 
      stdio: 'inherit',
      cwd: path.join(__dirname, '..')
    });
    log('✓ Successfully rebuilt for Electron');
    return true;
  } catch (error) {
    logError('Failed to rebuild for Electron', error.message);
    return false;
  }
}

function rebuildForNode() {
  log('Rebuilding native modules for Node.js...');
  try {
    execSync('npm rebuild better-sqlite3', { 
      stdio: 'inherit',
      cwd: path.join(__dirname, '..')
    });
    log('✓ Successfully rebuilt for Node.js');
    return true;
  } catch (error) {
    logError('Failed to rebuild for Node.js', error.message);
    return false;
  }
}

function checkNativeModule() {
  const modulePath = path.join(__dirname, '..', 'node_modules', 'better-sqlite3', 'build', 'Release', 'better_sqlite3.node');
  return fs.existsSync(modulePath);
}

function main() {
  const args = process.argv.slice(2);
  const target = args[0]; // 'electron', 'node', or 'auto'
  
  log(`Starting rebuild process (target: ${target || 'auto'})`);
  
  // Check if native module exists
  if (!checkNativeModule()) {
    log('⚠ Native module not found, will attempt to rebuild');
  }
  
  let success = false;
  
  switch (target) {
    case 'electron':
      success = rebuildForElectron();
      break;
    case 'node':
      success = rebuildForNode();
      break;
    case 'both':
      log('Rebuilding for both environments...');
      rebuildForNode();
      success = rebuildForElectron();
      break;
    default:
      // Auto-detect based on environment variables or context
      if (process.env.NODE_ENV === 'test' || args.includes('--test')) {
        success = rebuildForNode();
      } else {
        success = rebuildForElectron();
      }
      break;
  }
  
  if (success) {
    log('✨ Rebuild completed successfully');
    process.exit(0);
  } else {
    logError('Rebuild failed');
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { rebuildForElectron, rebuildForNode, checkNativeModule }; 