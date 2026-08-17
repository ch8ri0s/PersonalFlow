#!/usr/bin/env node

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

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

function logError(message, error) {
  console.error(`[rebuild-native] ERROR: ${message}`);
  if (error) {
    console.error(error);
  }
}

/**
 * Remove a module's build/ directory before rebuilding.
 *
 * On Windows a freshly written .node file stays briefly locked (Defender
 * scanning it, or a lingering handle from the preceding Electron rebuild), so
 * rmSync throws EBUSY. rmSync retries EBUSY/EPERM/ENOTEMPTY/EMFILE/ENFILE
 * natively with linear backoff, which covers exactly that case.
 *
 * If it still cannot be removed, throw rather than warn. The previous code
 * logged "Warning: Could not clean ..." and carried on with a stale build/ in
 * place; prebuild-install then failed with "EBUSY: resource busy or locked"
 * and node-gyp's own clean failed too, so the real problem surfaced three
 * steps later as an unrelated-looking `gyp ERR! clean error`. That is what
 * broke the Windows release build for v2.0.2.
 */
function cleanBuildDir(module) {
  const buildPath = path.join(__dirname, '..', 'node_modules', module, 'build');
  if (!fs.existsSync(buildPath)) {
    return;
  }
  log(`Cleaning existing build for ${module}...`);
  try {
    fs.rmSync(buildPath, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 250,
    });
  } catch (error) {
    throw new Error(
      `Could not clean ${module} build directory (${error.code || 'unknown'}) at ${buildPath}. ` +
        'A stale build directory makes the rebuild fail later with a misleading error, so this is fatal.'
    );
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
  const installedModules = getInstalledModules();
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

  // Clean existing builds first to avoid conflicts
  for (const module of installedModules) {
    cleanBuildDir(module);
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

  const installedModules = [];

  // Only rebuild test modules for Node.js
  for (const module of TEST_MODULES) {
    const modulePath = path.join(__dirname, '..', 'node_modules', module);
    if (fs.existsSync(modulePath)) {
      installedModules.push(module);
    }
  }

  log(`Native modules to rebuild for tests: ${installedModules.join(', ')}`);

  let allSuccess = true;

  // Clean existing builds first to avoid conflicts
  for (const module of installedModules) {
    cleanBuildDir(module);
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
      if (hasBinding) {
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

if (require.main === module) {
  // Ensure we have electron-rebuild before starting
  if (!ensureElectronRebuild()) {
    logError('Cannot proceed without electron-rebuild');
    process.exit(1);
  }
  main();
}

module.exports = { rebuildForElectron, rebuildForNode, checkNativeModules, verifyModuleVersions }; 