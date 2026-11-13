#!/usr/bin/env node

/**
 * Ensure Native Modules Script
 *
 * This script ensures all native modules are properly built for the target environment.
 * It's designed to be run before starting the application or during CI/CD builds.
 */

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { hostPrebuildLabel } = require('./native-prebuild.cjs');

// Configuration
const CONFIG_FILE = path.join(__dirname, '..', '.electron-rebuild.config.js');
const CACHE_FILE = path.join(__dirname, '..', 'node_modules', '.native-modules-cache.json');

function log(message, level = 'info') {
  const timestamp = new Date().toISOString();
  const prefix = {
    info: '📦',
    success: '✅',
    warning: '⚠️',
    error: '❌'
  }[level] || '📝';

  console.log(`[${timestamp}] ${prefix} ${message}`);
}

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      return require(CONFIG_FILE);
    }
  } catch (error) {
    log(`Could not load config file: ${error.message}`, 'warning');
  }

  // Default configuration
  // Note: sharp is excluded as it's a nested dependency of @huggingface/transformers
  // and not directly used by PersonalFlow
  return {
    modules: [
      'better-sqlite3-multiple-ciphers',
      'better-sqlite3'
    ],
    force: false
  };
}

function getModuleHash(modulePath) {
  // Create a hash of the module to detect changes
  try {
    const packageJsonPath = path.join(modulePath, 'package.json');
    if (fs.existsSync(packageJsonPath)) {
      const content = fs.readFileSync(packageJsonPath, 'utf8');
      return crypto.createHash('md5').update(content).digest('hex');
    }
  } catch (error) {
    log(`Could not hash module: ${error.message}`, 'warning');
  }
  return null;
}

function loadCache() {
  try {
    if (fs.existsSync(CACHE_FILE)) {
      return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
    }
  } catch (error) {
    log(`Could not load cache: ${error.message}`, 'warning');
  }
  return {};
}

function saveCache(cache) {
  try {
    fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2));
  } catch (error) {
    log(`Could not save cache: ${error.message}`, 'warning');
  }
}

function getElectronVersion() {
  try {
    const packageJson = JSON.parse(
      fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')
    );
    const electronVersion = packageJson.devDependencies?.electron || packageJson.dependencies?.electron;
    return electronVersion?.replace(/^[\^~]/, '');
  } catch (error) {
    log(`Could not determine Electron version: ${error.message}`, 'error');
    return null;
  }
}

function getNodeABI() {
  try {
    const output = execSync('node -p "process.versions.modules"', { encoding: 'utf8' });
    return output.trim();
  } catch (error) {
    log(`Could not get Node ABI: ${error.message}`, 'warning');
    return null;
  }
}

function getElectronABI() {
  try {
    const electronVersion = getElectronVersion();
    if (!electronVersion) return null;

    // Electron ABI mapping (simplified - you may need to update this)
    const majorVersion = parseInt(electronVersion.split('.')[0]);
    const abiMap = {
      40: 143, // Electron 40.x uses ABI 143
      39: 140, // Electron 39.x uses ABI 140
      38: 139, // Electron 38.x uses ABI 139
      37: 137, // Electron 37.x uses ABI 137
      36: 135, // Electron 36.x uses ABI 135
    };

    return abiMap[majorVersion] || null;
  } catch (error) {
    log(`Could not get Electron ABI: ${error.message}`, 'warning');
    return null;
  }
}

function needsRebuild(module, cache, config) {
  const modulePath = path.join(__dirname, '..', 'node_modules', module);

  if (!fs.existsSync(modulePath)) {
    return false; // Module not installed
  }

  // better-sqlite3(-multiple-ciphers) v13+: one prebuilt Node-API binary loads
  // under Node and Electron, and the package loader prefers it over build/.
  const prebuild = hostPrebuildLabel(modulePath);
  if (prebuild) {
    log(`${module} ships a prebuilt Node-API binary (${prebuild}); nothing to rebuild`, 'success');
    return false;
  }

  if (config.force) {
    log(`Force rebuild enabled for ${module}`, 'info');
    return true;
  }

  const currentHash = getModuleHash(modulePath);
  const cachedData = cache[module];

  if (!cachedData) {
    log(`No cache entry for ${module}`, 'info');
    return true;
  }

  if (cachedData.hash !== currentHash) {
    log(`Module ${module} has changed`, 'info');
    return true;
  }

  const targetABI = process.env.NODE_ENV === 'test' ? getNodeABI() : getElectronABI();
  if (cachedData.abi !== targetABI) {
    log(`ABI mismatch for ${module}: cached=${cachedData.abi}, target=${targetABI}`, 'info');
    return true;
  }

  // Check if native binding exists
  const nativeBindingPaths = [
    path.join(modulePath, 'build', 'Release'),
    path.join(modulePath, 'lib', 'binding'),
    path.join(modulePath, 'prebuilds', `${process.platform}-${process.arch}`)
  ];

  const hasNativeBinding = nativeBindingPaths.some(bindingPath => {
    if (fs.existsSync(bindingPath)) {
      const files = fs.readdirSync(bindingPath);
      return files.some(f => f.endsWith('.node'));
    }
    return false;
  });

  if (!hasNativeBinding) {
    log(`Native binding not found for ${module}`, 'info');
    return true;
  }

  return false;
}

function rebuildModule(module, config) {
  const modulePath = path.join(__dirname, '..', 'node_modules', module);

  if (!fs.existsSync(modulePath)) {
    log(`Module ${module} not installed, skipping`, 'warning');
    return false;
  }

  log(`Rebuilding ${module}...`, 'info');

  try {
    const electronVersion = getElectronVersion();
    const moduleConfig = config.moduleConfigs?.[module] || {};

    // Build environment variables
    const env = {
      ...process.env,
      ...config.buildOptions?.env,
      ...moduleConfig.env
    };

    if (process.env.NODE_ENV !== 'test') {
      // Rebuild for Electron
      env.npm_config_runtime = 'electron';
      env.npm_config_target = electronVersion;
      env.npm_config_arch = process.arch;
      env.npm_config_disturl = 'https://electronjs.org/headers';

      const command = `npx electron-rebuild -f -w ${module} ${config.debug ? '--debug' : ''}`;

      execSync(command, {
        stdio: config.debug ? 'inherit' : 'pipe',
        cwd: path.join(__dirname, '..'),
        env
      });
    } else {
      // Rebuild for Node.js (testing)
      execSync(`npm rebuild ${module}`, {
        stdio: config.debug ? 'inherit' : 'pipe',
        cwd: path.join(__dirname, '..'),
        env
      });
    }

    log(`Successfully rebuilt ${module}`, 'success');
    return true;
  } catch (error) {
    log(`Failed to rebuild ${module}: ${error.message}`, 'error');

    // Try fallback rebuild
    try {
      log(`Attempting fallback rebuild for ${module}...`, 'info');
      execSync(`node scripts/rebuild-native.cjs electron`, {
        stdio: 'inherit',
        cwd: path.join(__dirname, '..')
      });
      log(`Fallback rebuild successful for ${module}`, 'success');
      return true;
    } catch (fallbackError) {
      log(`Fallback rebuild also failed: ${fallbackError.message}`, 'error');
      return false;
    }
  }
}

function main() {
  log('Starting native modules check...', 'info');

  const config = loadConfig();
  const cache = loadCache();
  const newCache = {};

  const targetEnvironment = process.env.NODE_ENV === 'test' ? 'Node.js' : 'Electron';
  const targetABI = process.env.NODE_ENV === 'test' ? getNodeABI() : getElectronABI();

  log(`Target environment: ${targetEnvironment}`, 'info');
  log(`Target ABI: ${targetABI}`, 'info');

  let rebuildCount = 0;
  let failureCount = 0;

  for (const module of config.modules) {
    if (needsRebuild(module, cache, config)) {
      if (rebuildModule(module, config)) {
        const modulePath = path.join(__dirname, '..', 'node_modules', module);
        newCache[module] = {
          hash: getModuleHash(modulePath),
          abi: targetABI,
          timestamp: Date.now()
        };
        rebuildCount++;
      } else {
        failureCount++;
      }
    } else {
      // Module doesn't need rebuild, keep cache entry
      newCache[module] = cache[module];
      log(`${module} is up to date`, 'success');
    }
  }

  saveCache(newCache);

  if (failureCount > 0) {
    log(`Completed with ${failureCount} failures`, 'error');
    process.exit(1);
  } else if (rebuildCount > 0) {
    log(`Successfully rebuilt ${rebuildCount} modules`, 'success');
  } else {
    log('All native modules are up to date', 'success');
  }

  log('Native modules check complete', 'success');
}

if (require.main === module) {
  main();
}

module.exports = { needsRebuild, rebuildModule, loadConfig };