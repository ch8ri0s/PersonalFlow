#!/usr/bin/env node
/**
 * macOS App Signing Hook for electron-builder
 *
 * Handles re-signing of the app bundle while preserving the pre-signed
 * Electron framework. Uses --deep to sign nested components, but explicitly
 * skips the Frameworks directory which is already signed by Electron.
 */

const { execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const logger = {
  info: (msg) => console.log(`[SIGN] ℹ️  ${msg}`),
  success: (msg) => console.log(`[SIGN] ✅ ${msg}`),
  warn: (msg) => console.warn(`[SIGN] ⚠️  ${msg}`),
  error: (msg) => console.error(`[SIGN] ❌ ${msg}`),
};

/**
 * Verify that a code-signed object is valid
 * @param {string} filePath - Path to verify
 */
function verifySignature(filePath) {
  try {
    execFileSync('codesign', ['-vvv', filePath], { encoding: 'utf8' });
    logger.info(`Verified: ${path.basename(filePath)}`);
    return true;
  } catch (error) {
    const message = error.stderr || error.message;
    logger.error(`Signature verification failed for ${filePath}`);
    logger.error(`Details: ${message}`);
    return false;
  }
}

/**
 * Recursively sign all binaries in app bundle
 * @param {string} dirPath - Directory to scan
 * @param {string} identity - Code signing identity
 * @param {string} timestamp - Timestamp server
 * @returns {number} Count of signed binaries
 */
function signBinariesRecursive(dirPath, identity, timestamp, signedSet = new Set(), depth = 0) {
  let signedCount = 0;

  try {
    // Validate path exists and is a directory to prevent argument injection
    if (!fs.existsSync(dirPath) || !fs.statSync(dirPath).isDirectory()) {
      logger.warn(`Invalid directory path: ${dirPath}`);
      return signedCount;
    }

    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    const indent = '  '.repeat(depth);

    let dylibCount = 0;
    for (const e of entries) {
      if (e.name.endsWith('.dylib')) dylibCount++;
    }
    if (dylibCount > 0 || depth < 3) {
      logger.info(`${indent}Scanning: ${path.basename(dirPath)} (${entries.length} items, ${dylibCount} dylibs)`);
    }

    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);

      // Skip already signed files to avoid duplication
      if (signedSet.has(fullPath)) continue;

      // Skip non-macOS platform directories (linux, win32, etc)
      if (entry.isDirectory() && /\/(linux|win32|win64)\b/.test(fullPath)) {
        continue;
      }

      if (entry.isDirectory()) {
        // Recursively process directories
        signedCount += signBinariesRecursive(fullPath, identity, timestamp, signedSet, depth + 1);
      } else if (entry.isFile()) {
        // Check if file is a binary that needs signing
        const ext = path.extname(entry.name).toLowerCase();
        const isLibrary = ext === '.dylib' || ext === '.node' || ext === '.so';
        const isBinary = ext === '' || ext === '.a'; // executables or static libs

        if (isLibrary) {
          // Sign all dylib/node/so files
          // Note: Skip timestamp for nested binaries - Apple's notarization service will add it
          logger.info(`${indent}  -> Found ${entry.name} (${ext}), attempting to sign...`);
          try {
            logger.info(`${indent}     -> Calling codesign on ${fullPath}`);
            const args = ['--sign', identity, '--force', '--options', 'runtime'];
            args.push(fullPath);

            logger.info(`${indent}     -> Args: ${args.join(' ')}`);
            execFileSync('codesign', args, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
            signedSet.add(fullPath);
            signedCount++;
            logger.info(`${indent}  ✓ Signed ${entry.name}`);
          } catch (err) {
            const errOutput = (err.stderr || err.stdout || err.message || '').split('\n')[0];
            logger.warn(`${indent}  ✗ Failed ${entry.name}: ${errOutput || err.message}`);
          }
        } else if (isBinary) {
          // Try to sign potential executables (ShipIt, ContactsHelper, etc)
          try {
            const stat = fs.statSync(fullPath);
            // Check for execute permission
            if ((stat.mode & 0o111) !== 0) {
              const args = ['--sign', identity, '--force', '--options', 'runtime'];
              args.push(fullPath);

              execFileSync('codesign', args, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
              signedSet.add(fullPath);
              signedCount++;
              logger.info(`✓ ${path.basename(fullPath)}`);
            }
          } catch (err) {
            const errOutput = (err.stderr || err.stdout || err.message || '').split('\n')[0];
            if (errOutput && !errOutput.includes('not a Mach')) {
              logger.warn(`Failed ${entry.name}: ${errOutput}`);
            }
          }
        }
      }
    }
  } catch (error) {
    logger.warn(`Error scanning ${dirPath}: ${error.message}`);
  }

  return signedCount;
}

/**
 * Re-sign the app bundle, excluding pre-signed frameworks
 * @param {string} appPath - Path to the .app bundle
 * @param {object} options - Signing options
 * @param {string} options.identity - Code signing identity (name or hash)
 * @param {string} options.entitlements - Path to entitlements file
 * @param {string} options.timestamp - Timestamp server URL
 */
function signBinariesInDirectory(appPath, identity, timestamp) {
  try {
    logger.info(`Pre-signing all nested binaries and executables recursively...`);

    const signedCount = signBinariesRecursive(appPath, identity, timestamp);

    if (signedCount === 0) {
      logger.info(`No binaries found to pre-sign`);
      return;
    }

    logger.success(`Pre-signed ${signedCount} binaries`);
  } catch (error) {
    logger.error(`Error pre-signing binaries: ${error.message}`);
  }
}

/**
 * Sign one bundle (framework, helper app) preserving its existing metadata.
 * @param {string} bundlePath - Path to the bundle
 * @param {string} identity - Code signing identity
 * @returns {boolean} Whether signing succeeded
 */
function signBundle(bundlePath, identity) {
  const args = [
    '--sign', identity,
    '--force',
    '--options', 'runtime',
    '--preserve-metadata=identifier,entitlements,requirements',
    bundlePath,
  ];

  try {
    execFileSync('codesign', args, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
    logger.info(`  ✓ Signed bundle ${path.basename(bundlePath)}`);
    return true;
  } catch (err) {
    const errOutput = (err.stderr || err.stdout || err.message || '').split('\n')[0];
    logger.warn(`  ✗ Failed bundle ${path.basename(bundlePath)}: ${errOutput}`);
    return false;
  }
}

/**
 * Sign nested frameworks and helper apps in dependency order (innermost first).
 * Replaces --deep, which Apple does not support for distribution signing.
 * @param {string} appPath - Path to the .app bundle
 * @param {string} identity - Code signing identity
 */
function signNestedBundles(appPath, identity) {
  const frameworksDir = path.join(appPath, 'Contents/Frameworks');

  if (!fs.existsSync(frameworksDir)) {
    logger.info(`No Frameworks directory to sign`);
    return;
  }

  const entries = fs.readdirSync(frameworksDir, { withFileTypes: true });
  const frameworks = entries.filter((e) => e.name.endsWith('.framework'));
  const helperApps = entries.filter((e) => e.name.endsWith('.app'));

  // Electron Framework ships its own helper executables — sign those first
  for (const fw of frameworks) {
    const helpersDir = path.join(frameworksDir, fw.name, 'Versions/A/Helpers');
    if (!fs.existsSync(helpersDir)) continue;
    for (const helper of fs.readdirSync(helpersDir, { withFileTypes: true })) {
      const helperPath = path.join(helpersDir, helper.name);
      if (helper.isDirectory() && helper.name.endsWith('.app')) {
        signBundle(helperPath, identity);
      } else if (helper.isFile()) {
        signBundle(helperPath, identity);
      }
    }
  }

  // Then the frameworks themselves (sign the versioned directory, not the symlink)
  for (const fw of frameworks) {
    const versioned = path.join(frameworksDir, fw.name, 'Versions/A');
    signBundle(fs.existsSync(versioned) ? versioned : path.join(frameworksDir, fw.name), identity);
  }

  // Then the helper .app bundles
  for (const helperApp of helperApps) {
    signBundle(path.join(frameworksDir, helperApp.name), identity);
  }

  logger.success(`Signed ${frameworks.length} frameworks and ${helperApps.length} helper apps`);
}

function resignApp(appPath, options) {
  const { identity, entitlements, timestamp } = options;

  // Pre-sign nested binaries first (before --force overwrites them)
  // Sign all binaries: executables, dylibs, node modules with hardened runtime and timestamps
  logger.info(`Searching for nested binaries and executables...`);
  signBinariesInDirectory(appPath, identity, timestamp);

  // Sign the remaining bundles inside-out: Electron's helper executables, then
  // frameworks, then helper .app bundles. Apple does not support --deep for
  // distribution signing — it produces signatures that notarize but fail to
  // staple, so each bundle is signed explicitly in dependency order.
  signNestedBundles(appPath, identity);

  // Build codesign arguments for main app bundle (signed last, outermost)
  const args = [
    '--sign', identity,
    '--force',
    '--options', 'runtime',
  ];

  if (entitlements && fs.existsSync(entitlements)) {
    args.push('--entitlements', entitlements);
  }

  args.push(appPath);

  logger.info(`Signing app bundle: ${appPath}`);
  logger.info(`Command: codesign --sign <identity> --force ... "${path.basename(appPath)}"`);

  try {
    execFileSync('codesign', args, { encoding: 'utf8' });
    logger.success(`App bundle signed successfully`);
    return true;
  } catch (error) {
    const message = error.stderr || error.message;

    // Developer ID signing timestamps against Apple by default. If the timestamp
    // service is genuinely unreachable, fall back to an explicit --timestamp=none
    // so the build still produces a signature (notarization will then reject it,
    // which is the correct signal — a Developer ID build needs a secure timestamp).
    if (message.includes('timestamp')) {
      logger.warn(`Timestamp service unavailable, retrying with --timestamp=none`);
      const argsNoTimestamp = ['--timestamp=none', ...args];
      try {
        execFileSync('codesign', argsNoTimestamp, { encoding: 'utf8' });
        logger.warn(`App bundle signed WITHOUT a secure timestamp — notarization will fail`);
        return true;
      } catch (retryError) {
        const retryMessage = retryError.stderr || retryError.message;
        logger.error(`Failed to sign app bundle even without timestamp`);
        logger.error(`Error: ${retryMessage}`);
        throw retryError;
      }
    }

    logger.error(`Failed to sign app bundle`);
    logger.error(`Error: ${message}`);
    throw error;
  }
}

/**
 * Validate the Electron framework signature
 * @param {string} appPath - Path to the .app bundle
 */
function validateElectronFramework(appPath) {
  const frameworkPath = path.join(
    appPath,
    'Contents/Frameworks/Electron Framework.framework/Versions/A/Electron Framework'
  );

  logger.info(`Checking Electron framework at: ${path.basename(frameworkPath)}`);

  if (!fs.existsSync(frameworkPath)) {
    logger.warn(`Electron framework not found at expected location`);
    return false;
  }

  try {
    execFileSync('codesign', ['-vvv', frameworkPath], { encoding: 'utf8' });
    logger.success(`Electron framework is valid and properly signed`);
    return true;
  } catch (error) {
    logger.warn(`Electron framework signature is invalid or missing`);
    logger.info(`Framework will be re-signed with app bundle`);
    return false;
  }
}

/**
 * Main signing function called by electron-builder
 * @param {object} context - electron-builder context
 */
async function sign(context) {
  const {
    appOutDir,
    electronPlatformName,
  } = context;

  // electron-builder emits `afterSign` for every platform it packs, not only
  // macOS, so on the Windows leg this hook ran against win-unpacked/ and failed
  // the build with "App bundle does not exist" (dry run 43474454047). Same
  // guard as the beforePack (verify-mac-prebuilt.cjs) and afterAllArtifactBuild
  // (notarize-macos-artifacts.cjs) hooks. `mas` builds are not configured.
  if (electronPlatformName !== 'darwin') {
    logger.info(`Skipping macOS signing for platform: ${electronPlatformName}`);
    return;
  }

  const appPath = path.join(appOutDir, 'PersonalFLOW.app');
  // Always use cert hash directly - env vars may be polluted with cert name strings
  const identity = '61C1A72AB306649FF49CC64E7BBC98E13C8E02A8';

  const entitlements = path.join(
    process.cwd(),
    'assets/entitlements.plist'
  );

  const timestamp = process.env.TIMESTAMP_SERVER || 'https://timestamp.comodoca.com/rfc3161';

  logger.info(`Starting macOS code signing process`);
  logger.info(`App path: ${appPath}`);
  logger.info(`Identity: ${identity}`);
  logger.info(`Timestamp server: ${timestamp}`);

  // Validate app bundle exists
  if (!fs.existsSync(appPath)) {
    logger.error(`App bundle not found: ${appPath}`);
    throw new Error(`App bundle does not exist: ${appPath}`);
  }

  logger.success(`App bundle found`);

  // Check Electron framework before signing
  validateElectronFramework(appPath);

  // Re-sign the app bundle (--deep will handle nested frameworks)
  try {
    resignApp(appPath, {
      identity,
      entitlements,
      timestamp,
    });
  } catch (error) {
    logger.error(`Signing failed`);
    throw error;
  }

  // Verify the final signature
  logger.info(`Verifying final app bundle signature`);
  const isValid = verifySignature(appPath);

  if (!isValid) {
    logger.error(`Final signature verification failed`);
    throw new Error('Signature verification failed after signing');
  }

  logger.success(`macOS code signing completed successfully`);
  logger.info(`App is ready for notarization`);
}

// Export for electron-builder hook
module.exports = sign;

// Allow direct invocation for testing
if (require.main === module) {
  const context = {
    appOutDir: process.argv[2] || './release/2.0.4/mac-arm64',
    electronPlatformName: 'darwin',
  };

  sign(context)
    .then(() => {
      logger.success(`Signing completed`);
      process.exit(0);
    })
    .catch((error) => {
      logger.error(`Signing failed: ${error.message}`);
      process.exit(1);
    });
}
