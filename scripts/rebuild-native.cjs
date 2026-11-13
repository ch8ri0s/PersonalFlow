#!/usr/bin/env node

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const { hostPrebuildLabel } = require('./native-prebuild.cjs');

// List of native modules that need rebuilding for Electron runtime
// Note: sharp is excluded as it's a nested dependency of @huggingface/transformers
// Note: better-sqlite3 is only used in tests (devDependency), not runtime
const NATIVE_MODULES = [
  'better-sqlite3-multiple-ciphers'
];

// Modules needed for testing with Node.js
const TEST_MODULES = [
  'better-sqlite3',
  'better-sqlite3-multiple-ciphers'
];

function log(message) {
  console.log(`[rebuild-native] ${message}`);
}

/**
 * The host prebuild of a module that ships Node-API binaries (better-sqlite3
 * and better-sqlite3-multiple-ciphers v13+), e.g. `prebuilds/darwin-arm64.node`,
 * or null. That one file loads under Node and Electron and the package loader
 * prefers it over build/Release, so there is nothing to clear or rebuild.
 */
function prebuiltBinding(module) {
  return hostPrebuildLabel(path.join(__dirname, '..', 'node_modules', module));
}

/** Drop modules that ship a prebuilt Node-API binary, logging one line each. */
function withoutPrebuilt(modules) {
  return modules.filter((module) => {
    const prebuild = prebuiltBinding(module);
    if (prebuild) {
      log(`${module} ships a prebuilt Node-API binary (${prebuild}); nothing to rebuild`);
      return false;
    }
    return true;
  });
}

function logError(message, error) {
  console.error(`[rebuild-native] ERROR: ${message}`);
  if (error) {
    console.error(error);
  }
}

/**
 * Remove a module's compiled bindings before rebuilding.
 *
 * Deletes only `build/Release/*.node`, not the whole `build/` tree. Two
 * reasons, both learned the hard way:
 *
 * 1. The removal cannot be skipped. `prebuild-install` no-ops when a binding
 *    already exists, so without this the rebuild reports success while leaving
 *    the previous ABI's binary in place — switching Node -> Electron silently
 *    produces an Electron app containing a Node-ABI binding, which crashes at
 *    startup. (verify-native-modules.cjs does not catch this: it reads the
 *    intended ABI from build/config.gypi, not from the binary.)
 *
 * 2. Removing the whole directory is what fails on Windows. The recursive
 *    delete hit EBUSY, then EPERM once retries were added, and blocked every
 *    Windows release build this project has attempted. The .node file is the
 *    only thing prebuild-install's existence check looks at, so targeting it
 *    directly does the necessary work with a far smaller surface —
 *    config.gypi, object files and the directory handle itself are left alone.
 *
 * rmSync still retries natively (EBUSY/EPERM/ENOTEMPTY/EMFILE/ENFILE), and
 * throws if a binding genuinely cannot be removed — continuing from there
 * yields a wrong-ABI build that fails later and far less legibly.
 */
function clearNativeBindings(module) {
  const releaseDir = path.join(__dirname, '..', 'node_modules', module, 'build', 'Release');
  if (!fs.existsSync(releaseDir)) {
    return;
  }
  const bindings = fs.readdirSync(releaseDir).filter((f) => f.endsWith('.node'));
  if (bindings.length === 0) {
    return;
  }
  log(`Clearing ${bindings.length} native binding(s) for ${module}...`);
  for (const binding of bindings) {
    const bindingPath = path.join(releaseDir, binding);
    try {
      fs.rmSync(bindingPath, { force: true, maxRetries: 10, retryDelay: 250 });
    } catch (error) {
      throw new Error(
        `Could not remove ${module} binding ${binding} (${error.code || 'unknown'}) at ${bindingPath}. ` +
          'Leaving it in place would make the rebuild a silent no-op and ship a wrong-ABI binary.'
      );
    }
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

function getElectronABI() {
  try {
    // Electron ABI version mapping
    const electronABIMap = {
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

    const electronVersion = checkElectronVersion();
    if (!electronVersion) return null;

    const majorVersion = electronVersion.split('.')[0];
    return electronABIMap[majorVersion] || null;
  } catch (error) {
    return null;
  }
}

function rebuildForElectron() {
  log('Rebuilding native modules for Electron...');
  const installedModules = withoutPrebuilt(getInstalledModules());
  if (installedModules.length === 0) {
    return true;
  }
  const electronVersion = checkElectronVersion();

  if (!electronVersion) {
    logError('Could not determine Electron version');
    return false;
  }

  const electronABI = getElectronABI();
  log(`Electron version: ${electronVersion} (ABI: ${electronABI || 'unknown'})`);
  log(`Node.js version: ${process.version} (ABI: ${process.versions.modules})`);
  log(`Native modules to rebuild: ${installedModules.join(', ')}`);

  let allSuccess = true;

  // Remove existing bindings so the rebuild cannot no-op — see clearNativeBindings.
  for (const module of installedModules) {
    clearNativeBindings(module);
  }

  for (const module of installedModules) {
    log(`Rebuilding ${module} for Electron ${electronVersion} (ABI ${electronABI})...`);
    try {
      // Use electron-rebuild with force flag and explicit version
      const rebuildCmd = `npx electron-rebuild -f -w ${module} --version ${electronVersion}`;
      execSync(rebuildCmd, {
        stdio: 'inherit',
        cwd: path.join(__dirname, '..'),
        env: {
          ...process.env,
          // Rebuild for Electron with correct ABI — prefer prebuilds
          npm_config_runtime: 'electron',
          npm_config_target: electronVersion,
          npm_config_arch: process.arch,
          npm_config_disturl: 'https://electronjs.org/headers',
          npm_config_force: 'true'
        }
      });
      log(`✓ Successfully rebuilt ${module} for Electron (ABI ${electronABI})`);
    } catch (error) {
      logError(`Failed to rebuild ${module} for Electron`, error.message);

      // Try fallback method with @electron/rebuild
      try {
        log(`Attempting fallback rebuild for ${module}...`);
        execSync(`npx @electron/rebuild -f -w ${module} -v ${electronVersion}`, {
          stdio: 'inherit',
          cwd: path.join(__dirname, '..'),
          env: {
            ...process.env,
            npm_config_runtime: 'electron',
            npm_config_target: electronVersion
          }
        });
        log(`✓ Successfully rebuilt ${module} using fallback method`);
      } catch (fallbackError) {
        logError(`Fallback rebuild also failed for ${module}`, fallbackError.message);

        // Last resort: try node-gyp directly
        try {
          log(`Last resort: Using node-gyp directly for ${module}...`);
          const modulePath = path.join(__dirname, '..', 'node_modules', module);
          execSync(`npx node-gyp rebuild --target=${electronVersion} --arch=${process.arch} --dist-url=https://electronjs.org/headers`, {
            stdio: 'inherit',
            cwd: modulePath
          });
          log(`✓ Successfully rebuilt ${module} using node-gyp`);
        } catch (finalError) {
          logError(`All rebuild methods failed for ${module}`, finalError.message);
          allSuccess = false;
        }
      }
    }
  }

  return allSuccess;
}

function rebuildForNode() {
  log('Rebuilding native modules for Node.js (testing)...');
  log(`Node.js version: ${process.version} (ABI: ${process.versions.modules})`);

  const found = [];

  // Only rebuild test modules for Node.js
  for (const module of TEST_MODULES) {
    const modulePath = path.join(__dirname, '..', 'node_modules', module);
    if (fs.existsSync(modulePath)) {
      found.push(module);
    }
  }

  const installedModules = withoutPrebuilt(found);
  if (installedModules.length === 0) {
    return true;
  }

  log(`Native modules to rebuild for tests: ${installedModules.join(', ')}`);

  let allSuccess = true;

  // Remove existing bindings so the rebuild cannot no-op — see clearNativeBindings.
  for (const module of installedModules) {
    clearNativeBindings(module);
  }

  for (const module of installedModules) {
    log(`Rebuilding ${module} for Node.js ${process.version} (ABI ${process.versions.modules})...`);
    try {
      execSync(`npm rebuild ${module}`, {
        stdio: 'inherit',
        cwd: path.join(__dirname, '..'),
        env: {
          ...process.env,
          // Deliberately NOT setting npm_config_build_from_source. These
          // packages install via `prebuild-install || node-gyp rebuild`, so
          // forcing a source build skips the published prebuilt binary and
          // compiles against the local toolchain. That compile cannot succeed
          // under MSVC on Windows, which is what blocked the Windows release
          // build. Letting prebuild-install run first fetches the ABI-matched
          // prebuild (e.g. node-v127-win32-x64 on the CI runners) and falls
          // back to node-gyp automatically when no prebuild exists for the
          // current ABI — which is the case on newer local Node versions.
          npm_config_force: 'true'
        }
      });
      log(`✓ Successfully rebuilt ${module} for Node.js (ABI ${process.versions.modules})`);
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

      let hasNativeBinding = Boolean(prebuiltBinding(module));
      if (!hasNativeBinding && fs.existsSync(buildPath)) {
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
  const electronABI = getElectronABI();

  if (!electronVersion) {
    log('⚠ Could not determine Electron version for verification');
    return false;
  }

  try {
    // Get Electron's NODE_MODULE_VERSION
    const electronInfo = execSync(`npx electron --version`, { encoding: 'utf8' }).trim();
    log(`Electron version: ${electronInfo} (requires ABI ${electronABI})`);
    log(`Node.js version: ${process.version} (ABI ${process.versions.modules})`);

    // Check each native module
    const moduleStatuses = checkNativeModules();
    let allValid = true;

    for (const [module, hasBinding] of Object.entries(moduleStatuses)) {
      if (hasBinding && prebuiltBinding(module)) {
        log(`✓ ${module}: prebuilt Node-API binary (${prebuiltBinding(module)})`);
      } else if (hasBinding) {
        // Try to verify the ABI version of the .node file
        const buildPath = path.join(__dirname, '..', 'node_modules', module, 'build', 'Release');
        if (fs.existsSync(buildPath)) {
          const nodeFiles = fs.readdirSync(buildPath).filter(f => f.endsWith('.node'));
          if (nodeFiles.length > 0) {
            log(`✓ ${module}: Native binding found (${nodeFiles[0]})`);
          }
        } else {
          log(`✓ ${module}: Native binding found`);
        }
      } else if (getInstalledModules().includes(module)) {
        log(`✗ ${module}: Installed but no native binding found - rebuild required!`);
        allValid = false;
      }
    }

    if (!allValid) {
      log('');
      log('⚠️  Some native modules are missing bindings.');
      log(`   Run: npm run postinstall`);
      log('   Or:  node scripts/rebuild-native.cjs electron');
      return false;
    }

    log('');
    log('✅ All native modules verified successfully');
    return true;
  } catch (error) {
    logError('Could not verify module versions', error.message);
    return false;
  }
}

function main() {
  const args = process.argv.slice(2);
  const target = args[0]; // 'electron', 'node', 'auto', or 'verify'

  // Check if rebuilding should be skipped
  if (process.env.SKIP_REBUILD === 'true') {
    log('SKIP_REBUILD is set, skipping native module rebuild');
    process.exit(0);
  }

  log(`Starting rebuild process (target: ${target || 'auto'})`);
  log(`Environment: NODE_ENV=${process.env.NODE_ENV}, TESTING=${process.env.TESTING}`);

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

/**
 * Modules a target would rebuild. When every installed one ships a prebuilt
 * Node-API binary the whole run is a no-op: exit before touching anything.
 */
function modulesForTarget(target) {
  if (target === 'node' || (!target && process.env.NODE_ENV === 'test')) return TEST_MODULES;
  if (target === 'electron' || !target) return NATIVE_MODULES;
  return [...new Set([...TEST_MODULES, ...NATIVE_MODULES])];
}

/** Installed modules for the target, or null unless every one ships a host prebuild. */
function allPrebuiltModules(target) {
  const installed = modulesForTarget(target).filter((module) =>
    fs.existsSync(path.join(__dirname, '..', 'node_modules', module))
  );
  return installed.length > 0 && installed.every((module) => prebuiltBinding(module)) ? installed : null;
}

if (require.main === module) {
  const requested = process.argv[2];
  const prebuilt = requested === 'verify' ? null : allPrebuiltModules(requested);
  if (prebuilt && process.env.SKIP_REBUILD !== 'true') {
    log(
      `Nothing to rebuild: ${prebuilt.join(', ')} each ship a prebuilt Node-API binary ` +
        `(${prebuiltBinding(prebuilt[0])}) that loads under both Node and Electron`
    );
    process.exit(0);
  }

  // Ensure we have electron-rebuild before starting
  if (!ensureElectronRebuild()) {
    logError('Cannot proceed without electron-rebuild');
    process.exit(1);
  }
  main();
}

module.exports = { rebuildForElectron, rebuildForNode, checkNativeModules, verifyModuleVersions }; 