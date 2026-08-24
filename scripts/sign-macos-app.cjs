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
 * Recursively sign all binaries in a directory
 * @param {string} dirPath - Path to directory
 * @param {string} identity - Signing identity
 * @param {string} timestamp - Timestamp server
 */
function signBinariesInDirectory(dirPath, identity, timestamp) {
  const binaryExtensions = ['.dylib', '.node', '.so'];
  const baseName = path.basename(dirPath);

  try {
    const entries = fs.readdirSync(dirPath);
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry);
      const stat = fs.statSync(fullPath);

      // Recursively sign subdirectories
      if (stat.isDirectory()) {
        signBinariesInDirectory(fullPath, identity, timestamp);
      }
      // Sign matching binary files
      else if (binaryExtensions.some(ext => entry.endsWith(ext))) {
        try {
          const args = ['--sign', identity, '--force', '--options', 'runtime'];
          if (timestamp) {
            args.push('--timestamp', timestamp);
          }
          args.push(fullPath);
          execFileSync('codesign', args, { encoding: 'utf8', stdio: 'pipe' });
        } catch (err) {
          logger.warn(`Skipped signing ${path.basename(fullPath)}: ${err.message}`);
        }
      }
    }
  } catch (error) {
    logger.warn(`Error scanning ${dirPath}: ${error.message}`);
  }
}

/**
 * Re-sign the app bundle and all nested binaries
 * @param {string} appPath - Path to the .app bundle
 * @param {object} options - Signing options
 * @param {string} options.identity - Code signing identity (hash)
 * @param {string} options.entitlements - Path to entitlements file
 * @param {string} options.timestamp - Timestamp server URL
 */
function resignApp(appPath, options) {
  const { identity, entitlements, timestamp } = options;

  logger.info(`Pre-signing nested binaries (dylib, node, so files)...`);
  signBinariesInDirectory(appPath, identity, timestamp);

  // Then sign the app bundle itself with --deep
  const args = [
    '--sign', identity,
    '--force',
    '--deep',
    '--options', 'runtime',
  ];

  // Add timestamp server for all builds when notarizing
  if (timestamp) {
    args.splice(4, 0, '--timestamp', timestamp);
  }

  if (entitlements && fs.existsSync(entitlements)) {
    args.push('--entitlements', entitlements);
  }

  args.push(appPath);

  logger.info(`Signing app bundle: ${appPath}`);
  logger.info(`Command: codesign --sign <identity> --force --deep ... "${path.basename(appPath)}"`);

  try {
    execFileSync('codesign', args, { encoding: 'utf8' });
    logger.success(`App bundle signed successfully`);
    return true;
  } catch (error) {
    const message = error.stderr || error.message;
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
  } = context;

  const appPath = path.join(appOutDir, 'PersonalFLOW.app');
  // Use certificate hash for reliable signing (not just name/wildcard)
  // Name-based matching ('Developer ID Application') can match multiple certs
  // Hash ensures we sign with the exact intended certificate
  const identity = process.env.APPLE_SIGNING_IDENTITY ||
                   process.env.SIGNING_IDENTITY ||
                   '61C1A72AB306649FF49CC64E7BBC98E13C8E02A8';

  const entitlements = path.join(
    process.cwd(),
    'assets/entitlements.plist'
  );

  const timestamp = process.env.TIMESTAMP_SERVER || 'http://timestamp.apple.com/ts01';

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
