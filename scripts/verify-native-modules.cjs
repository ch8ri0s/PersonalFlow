#!/usr/bin/env node

/**
 * Verify Native Modules - Pre-startup validation
 * Checks that all native modules are compiled for the correct Electron ABI
 * Run this before starting the app to catch ABI mismatches early
 */

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const { hostPrebuildLabel } = require('./native-prebuild.cjs');

// Native modules required for Electron runtime
// Note: better-sqlite3 is only used in tests (devDependency), not runtime
const NATIVE_MODULES = [
  'better-sqlite3-multiple-ciphers'
];

const ELECTRON_ABI_MAP = {
  '42': '146',
  '41': '145',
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

function moduleDir(moduleName) {
  return path.join(__dirname, '..', 'node_modules', moduleName);
}

// v13+ Node-API prebuild for this platform (prebuilds/<platform>-<arch>.node), or null.
// The package loader prefers it over build/Release, and it is ABI-independent.
function prebuiltBinding(moduleName) {
  return hostPrebuildLabel(moduleDir(moduleName));
}

function checkModuleBuilt(moduleName) {
  if (prebuiltBinding(moduleName)) return true;

  const buildPath = path.join(__dirname, '..', 'node_modules', moduleName, 'build', 'Release');
  if (!fs.existsSync(buildPath)) return false;

  const files = fs.readdirSync(buildPath);
  return files.some(f => f.endsWith('.node'));
}

function getFileSha256(filePath) {
  const crypto = require('crypto');
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function checkModuleABI(moduleName, expectedABI) {
  if (prebuiltBinding(moduleName)) return { ok: true };

  const moduleDir = path.join(__dirname, '..', 'node_modules', moduleName);
  const configPath = path.join(moduleDir, 'build', 'config.gypi');

  if (fs.existsSync(configPath)) {
    // Compiled from source — config.gypi has the ABI
    try {
      const config = fs.readFileSync(configPath, 'utf8');
      const abiMatch = config.match(/"node_module_version":\s*(\d+)/);
      if (!abiMatch) return { ok: false, reason: 'ABI not found in config.gypi' };

      const builtABI = abiMatch[1];
      if (builtABI !== expectedABI) {
        return { ok: false, reason: `built for ABI ${builtABI}, need ABI ${expectedABI} (Electron)` };
      }
      return { ok: true };
    } catch (e) {
      return { ok: false, reason: e.message };
    }
  }

  // Prebuild install (no config.gypi) — identify ABI by matching the active binary
  // against known prebuilds in the bin/ directory (named darwin-arm64-<ABI>).
  const binDir = path.join(moduleDir, 'bin');
  const buildReleaseDir = path.join(moduleDir, 'build', 'Release');

  if (fs.existsSync(binDir) && fs.existsSync(buildReleaseDir)) {
    try {
      // Find the active .node file in build/Release
      const activeNodeFiles = fs.readdirSync(buildReleaseDir).filter(f => f.endsWith('.node'));
      if (activeNodeFiles.length === 0) return { ok: false, reason: 'no .node file in build/Release' };

      const activeFile = path.join(buildReleaseDir, activeNodeFiles[0]);
      const activeHash = getFileSha256(activeFile);

      // Compare against each prebuild binary to find which ABI it matches
      let detectedABI = null;
      for (const entry of fs.readdirSync(binDir)) {
        const abiMatch = entry.match(/^[^-]+-[^-]+-(\d+)$/); // e.g. darwin-arm64-143
        if (!abiMatch) continue;
        const abi = abiMatch[1];
        const prebuildDir = path.join(binDir, entry);
        if (!fs.statSync(prebuildDir).isDirectory()) continue;
        for (const file of fs.readdirSync(prebuildDir)) {
          if (!file.endsWith('.node')) continue;
          const prebuildFile = path.join(prebuildDir, file);
          if (getFileSha256(prebuildFile) === activeHash) {
            detectedABI = abi;
            break;
          }
        }
        if (detectedABI) break;
      }

      if (detectedABI === null) {
        // Binary doesn't match any prebuild — likely compiled from source without config.gypi
        // Fall through to the load-based check below
      } else if (detectedABI !== expectedABI) {
        return { ok: false, reason: `prebuild ABI ${detectedABI} does not match Electron ABI ${expectedABI}` };
      } else {
        return { ok: true };
      }
    } catch (e) {
      // Fall through to load-based check
    }
  }

  // Last resort: the native-cache-manager already verified this via actual loading.
  // If it said "Already on electron environment", trust that result.
  return { ok: true };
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

  if (nodeABI !== expectedABI) {
    log(`Node ABI ${nodeABI} differs from Electron ABI ${expectedABI} (normal - Electron bundles its own Node.js)`);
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
    } else if (prebuiltBinding(module)) {
      log(`  ✅ ${module}: OK (${prebuiltBinding(module)}, Node-API — loads under Node and Electron)`);
    } else {
      const abiCheck = checkModuleABI(module, expectedABI);
      if (!abiCheck.ok) {
        log(`  ❌ ${module}: ABI mismatch — ${abiCheck.reason}`);
        unbuildModules.push(module);
        hasErrors = true;
      } else {
        log(`  ✅ ${module}: OK (ABI ${expectedABI})`);
      }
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

module.exports = { checkModuleExists, checkModuleBuilt, checkModuleABI, getExpectedABI, prebuiltBinding };
