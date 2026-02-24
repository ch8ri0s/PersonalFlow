#!/usr/bin/env node

/**
 * Verify Native Modules - Pre-startup validation
 * Checks that all native modules are compiled for the correct Electron ABI
 * Run this before starting the app to catch ABI mismatches early
 */

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

// Native modules required for Electron runtime
// Note: better-sqlite3 is only used in tests (devDependency), not runtime
const NATIVE_MODULES = [
  'better-sqlite3-multiple-ciphers',
  'bcrypt'
];

const ELECTRON_ABI_MAP = {
  '40': '143',
  '39': '140',
  '38': '139',
  '37': '137',
  '36': '135',
  '35': '133',
  '34': '131',
  '33': '129',
  '32': '127',
};

function log(message) {
  console.log(`[verify-native] ${message}`);
}

function logError(message) {
  console.error(`[verify-native] ❌ ${message}`);
}

function getElectronVersion() {
  try {
    const packageJson = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
    const electronVersion = packageJson.devDependencies?.electron || packageJson.dependencies?.electron;
    return electronVersion ? electronVersion.replace(/^[\^~]/, '') : null;
  } catch (error) {
    return null;
  }
}

function getExpectedABI() {
  const electronVersion = getElectronVersion();
  if (!electronVersion) return null;

  const majorVersion = electronVersion.split('.')[0];
  return ELECTRON_ABI_MAP[majorVersion];
}

function checkModuleExists(moduleName) {
  const modulePath = path.join(__dirname, '..', 'node_modules', moduleName);
  return fs.existsSync(modulePath);
}

function checkModuleBuilt(moduleName) {
  const buildPath = path.join(__dirname, '..', 'node_modules', moduleName, 'build', 'Release');
  if (!fs.existsSync(buildPath)) return false;

  const files = fs.readdirSync(buildPath);
  return files.some(f => f.endsWith('.node'));
}

function main() {
  log('Verifying native modules before startup...');

  const electronVersion = getElectronVersion();
  const expectedABI = getExpectedABI();
  const nodeABI = process.versions.modules;

  if (!electronVersion || !expectedABI) {
    logError('Could not determine Electron version or ABI');
    process.exit(1);
  }

  log(`Electron ${electronVersion} requires ABI ${expectedABI}`);
  log(`Node.js ${process.version} has ABI ${nodeABI}`);

  if (nodeABI === expectedABI) {
    log('✅ Node.js ABI matches Electron ABI - native modules should work');
  } else {
    log(`⚠️  ABI mismatch detected! Node ABI ${nodeABI} ≠ Electron ABI ${expectedABI}`);
    log('   This is expected - modules must be rebuilt for Electron');
  }

  log('');
  log('Checking native modules:');

  let hasErrors = false;
  const missingModules = [];
  const unbuildModules = [];

  for (const module of NATIVE_MODULES) {
    const exists = checkModuleExists(module);
    const built = exists && checkModuleBuilt(module);

    if (!exists) {
      log(`  ❌ ${module}: Not installed`);
      missingModules.push(module);
      hasErrors = true;
    } else if (!built) {
      log(`  ❌ ${module}: Installed but not built for Electron`);
      unbuildModules.push(module);
      hasErrors = true;
    } else {
      log(`  ✅ ${module}: OK`);
    }
  }

  if (hasErrors) {
    log('');
    logError('Native module validation failed!');

    if (missingModules.length > 0) {
      log('');
      log('Missing modules:');
      missingModules.forEach(m => log(`  - ${m}`));
      log('');
      log('Run: npm install');
    }

    if (unbuildModules.length > 0) {
      log('');
      log('Modules need rebuilding for Electron:');
      unbuildModules.forEach(m => log(`  - ${m}`));
      log('');
      log('Run: node scripts/rebuild-native.cjs electron');
      log(' Or: npm run postinstall');
    }

    log('');
    logError('Cannot start application - native modules not ready');
    logError(`Expected: Electron ${electronVersion} (ABI ${expectedABI})`);
    logError(`Current:  Node.js ${process.version} (ABI ${nodeABI})`);

    process.exit(1);
  }

  log('');
  log('✅ All native modules verified successfully!');
  log(`   Ready for Electron ${electronVersion} (ABI ${expectedABI})`);
  process.exit(0);
}

if (require.main === module) {
  main();
}

module.exports = { checkModuleExists, checkModuleBuilt, getExpectedABI };
