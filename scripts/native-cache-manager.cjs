#!/usr/bin/env node

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

// Import the cache module
const NativeModuleCache = require('./native-module-cache.cjs');

function log(message) {
  console.log(`[native-cache-manager] ${message}`);
}

function logError(message, error) {
  console.error(`[native-cache-manager] ERROR: ${message}`);
  if (error) {
    console.error(error);
  }
}

/**
 * better-sqlite3(-multiple-ciphers) v13+ ship one prebuilt Node-API binary per
 * platform that loads under Node and Electron alike, so there is no ABI to
 * switch. Returns true (and logs one line) when every installed module is one.
 */
function nothingToSwitch(cache, target) {
  const prebuilt = cache.allInstalledPrebuilt();
  if (!prebuilt) return false;
  log(
    `Nothing to switch to ${target}: ${prebuilt.join(', ')} ship(s) prebuilt Node-API binaries ` +
      `(${cache.prebuiltBinding(prebuilt[0])}) that load under both Node and Electron`
  );
  return true;
}

async function switchEnvironment(target) {
  const cache = new NativeModuleCache();
  if (nothingToSwitch(cache, target)) {
    return true;
  }

  // Check if we need to switch at all
  const currentTarget = cache.detectCurrentTarget();

  if (currentTarget === target) {
    log(`Already on ${target} target, no switch needed`);
    return true;
  }

  log(`Switching from ${currentTarget || 'unknown'} to ${target}...`);

  // Try to restore from cache first
  const result = await cache.switchTarget(target);

  if (result.rebuilt.length > 0) {
    log(`Need to rebuild modules: ${result.rebuilt.join(', ')}`);

    // Save current builds to cache before switching
    if (currentTarget) {
      log(`Saving current ${currentTarget} builds to cache...`);
      await cache.cacheAll(currentTarget);
    }

    // Rebuild modules that weren't in cache
    log(`Rebuilding ${result.rebuilt.length} modules for ${target}...`);
    try {
      execSync(`node scripts/rebuild-native.cjs ${target}`, {
        stdio: 'inherit',
        cwd: path.join(__dirname, '..')
      });

      // Cache the newly built modules
      log(`Caching newly built modules...`);
      await cache.cacheAll(target);

      log(`✅ Successfully switched to ${target} with rebuilds`);
      return true;
    } catch (error) {
      logError(`Failed to rebuild for ${target}`, error.message);
      return false;
    }
  } else if (result.switched) {
    log(`✅ Successfully switched to ${target} (all from cache)`);
    return true;
  } else {
    log(`✅ No switch needed, already on ${target}`);
    return true;
  }
}

async function ensureEnvironment(target) {
  // Quick function to ensure we're on the right environment
  const cache = new NativeModuleCache();
  if (nothingToSwitch(cache, target)) {
    return true;
  }
  const currentTarget = cache.detectCurrentTarget();

  if (currentTarget !== target) {
    return await switchEnvironment(target);
  }

  log(`✅ Already on ${target} environment`);
  return true;
}

async function main() {
  const command = process.argv[2];
  const target = process.argv[3];

  switch (command) {
    case 'switch':
      if (!target || !['electron', 'node'].includes(target)) {
        console.error('Usage: native-cache-manager.cjs switch <electron|node>');
        process.exit(1);
      }
      const success = await switchEnvironment(target);
      process.exit(success ? 0 : 1);
      break;

    case 'ensure':
      if (!target || !['electron', 'node'].includes(target)) {
        console.error('Usage: native-cache-manager.cjs ensure <electron|node>');
        process.exit(1);
      }
      const ensured = await ensureEnvironment(target);
      process.exit(ensured ? 0 : 1);
      break;

    case 'auto':
      // Auto-detect based on environment
      let autoTarget;
      if (process.env.NODE_ENV === 'test' || process.env.VITEST) {
        autoTarget = 'node';
      } else if (process.env.ELECTRON_RUN_AS_NODE === '1') {
        autoTarget = 'node';
      } else {
        autoTarget = 'electron';
      }
      log(`Auto-detected target: ${autoTarget}`);
      const autoSuccess = await ensureEnvironment(autoTarget);
      process.exit(autoSuccess ? 0 : 1);
      break;

    default:
      console.log('Usage: native-cache-manager.cjs <command> [target]');
      console.log('Commands:');
      console.log('  switch <electron|node>  - Switch to target environment');
      console.log('  ensure <electron|node>  - Ensure target environment (no-op if already there)');
      console.log('  auto                    - Auto-detect and switch to appropriate environment');
      process.exit(1);
  }
}

if (require.main === module) {
  main().catch(error => {
    logError('Unhandled error', error);
    process.exit(1);
  });
}

module.exports = { switchEnvironment, ensureEnvironment };