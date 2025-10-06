#!/usr/bin/env node

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

// List of native modules that need rebuilding
// Note: sharp is excluded as it's a nested dependency of @xenova/transformers
// and not directly used by PersonalFlow
const NATIVE_MODULES = [
  'better-sqlite3-multiple-ciphers',
  'better-sqlite3',
  'bcrypt',
  'keytar'
];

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
    const electronVersion = packageJson.devDependencies?.electron || packageJson.dependencies?.electron;
    if (electronVersion) {
      // Extract just the version number (remove ^ or ~)
      return electronVersion.replace(/^[\^~]/, '');
    }
    return null;
  } catch (error) {
    return null;
  }
}

function getInstalledModules() {
  const installedModules = [];
  for (const module of NATIVE_MODULES) {
    const modulePath = path.join(__dirname, '..', 'node_modules', module);
    if (fs.existsSync(modulePath)) {
      installedModules.push(module);
    }
  }
  return installedModules;
}

function rebuildForElectron() {
  log('Rebuilding native modules for Electron...');
  const installedModules = getInstalledModules();
  const electronVersion = checkElectronVersion();

  if (!electronVersion) {
    logError('Could not determine Electron version');
    return false;
  }

  log(`Electron version: ${electronVersion}`);
  log(`Native modules to rebuild: ${installedModules.join(', ')}`);

  let allSuccess = true;

  for (const module of installedModules) {
    log(`Rebuilding ${module}...`);
    try {
      // Use electron-rebuild with specific module
      execSync(`npx electron-rebuild -f -w ${module} --verbose`, {
        stdio: 'inherit',
        cwd: path.join(__dirname, '..'),
        env: {
          ...process.env,
          // Ensure proper environment for rebuild
          npm_config_runtime: 'electron',
          npm_config_target: electronVersion,
          npm_config_arch: process.arch,
          npm_config_disturl: 'https://electronjs.org/headers',
          npm_config_build_from_source: 'true'
        }
      });
      log(`✓ Successfully rebuilt ${module} for Electron`);
    } catch (error) {
      logError(`Failed to rebuild ${module} for Electron`, error.message);

      // Try fallback method with @electron/rebuild
      try {
        log(`Attempting fallback rebuild for ${module}...`);
        execSync(`npx --package=@electron/rebuild electron-rebuild -f -w ${module}`, {
          stdio: 'inherit',
          cwd: path.join(__dirname, '..')
        });
        log(`✓ Successfully rebuilt ${module} using fallback method`);
      } catch (fallbackError) {
        logError(`Fallback rebuild also failed for ${module}`, fallbackError.message);
        allSuccess = false;
      }
    }
  }

  return allSuccess;
}

function rebuildForNode() {
  log('Rebuilding native modules for Node.js...');
  const installedModules = getInstalledModules();

  log(`Native modules to rebuild: ${installedModules.join(', ')}`);

  let allSuccess = true;

  for (const module of installedModules) {
    log(`Rebuilding ${module}...`);
    try {
      execSync(`npm rebuild ${module}`, {
        stdio: 'inherit',
        cwd: path.join(__dirname, '..')
      });
      log(`✓ Successfully rebuilt ${module} for Node.js`);
    } catch (error) {
      logError(`Failed to rebuild ${module} for Node.js`, error.message);
      allSuccess = false;
    }
  }

  return allSuccess;
}

function checkNativeModules() {
  const results = {};
  for (const module of NATIVE_MODULES) {
    const modulePath = path.join(__dirname, '..', 'node_modules', module);
    if (fs.existsSync(modulePath)) {
      // Check for .node files in the module
      const buildPath = path.join(modulePath, 'build', 'Release');
      const prebuiltPath = path.join(modulePath, 'lib', 'binding');

      let hasNativeBinding = false;
      if (fs.existsSync(buildPath)) {
        const files = fs.readdirSync(buildPath);
        hasNativeBinding = files.some(f => f.endsWith('.node'));
      }
      if (!hasNativeBinding && fs.existsSync(prebuiltPath)) {
        const files = fs.readdirSync(prebuiltPath);
        hasNativeBinding = files.some(f => f.endsWith('.node'));
      }

      results[module] = hasNativeBinding;
    }
  }
  return results;
}

function verifyModuleVersions() {
  log('Verifying native module versions...');
  const electronVersion = checkElectronVersion();

  if (!electronVersion) {
    log('⚠ Could not determine Electron version for verification');
    return;
  }

  try {
    // Get Electron's NODE_MODULE_VERSION
    const electronInfo = execSync(`npx electron --version`, { encoding: 'utf8' }).trim();
    log(`Electron version: ${electronInfo}`);

    // Check each native module
    const moduleStatuses = checkNativeModules();
    for (const [module, hasBinding] of Object.entries(moduleStatuses)) {
      if (hasBinding) {
        log(`✓ ${module}: Native binding found`);
      } else if (getInstalledModules().includes(module)) {
        log(`⚠ ${module}: Installed but no native binding found`);
      }
    }
  } catch (error) {
    logError('Could not verify module versions', error.message);
  }
}

function main() {
  const args = process.argv.slice(2);
  const target = args[0]; // 'electron', 'node', 'auto', or 'verify'

  log(`Starting rebuild process (target: ${target || 'auto'})`);

  // Check native modules status
  const moduleStatuses = checkNativeModules();
  const installedModules = getInstalledModules();

  if (installedModules.length === 0) {
    log('No native modules found to rebuild');
    process.exit(0);
  }

  log(`Found native modules: ${installedModules.join(', ')}`);

  // Verify mode - just check without rebuilding
  if (target === 'verify') {
    verifyModuleVersions();
    process.exit(0);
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
        // Default to Electron for development
        success = rebuildForElectron();
      }
      break;
  }

  if (success) {
    // Verify after rebuild
    verifyModuleVersions();
    log('✨ Rebuild completed successfully');
    process.exit(0);
  } else {
    logError('Rebuild failed - some modules may not work correctly');
    process.exit(1);
  }
}

// Ensure electron-rebuild is available
function ensureElectronRebuild() {
  try {
    require.resolve('@electron/rebuild');
    return true;
  } catch {
    log('Installing @electron/rebuild...');
    try {
      execSync('npm install --no-save @electron/rebuild', {
        stdio: 'inherit',
        cwd: path.join(__dirname, '..')
      });
      return true;
    } catch (error) {
      logError('Failed to install @electron/rebuild', error.message);
      return false;
    }
  }
}

if (require.main === module) {
  // Ensure we have electron-rebuild before starting
  if (!ensureElectronRebuild()) {
    logError('Cannot proceed without electron-rebuild');
    process.exit(1);
  }
  main();
}

module.exports = { rebuildForElectron, rebuildForNode, checkNativeModules, verifyModuleVersions }; 