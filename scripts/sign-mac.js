#!/usr/bin/env node

/**
 * Custom macOS Code Signing Script with Enhanced Retry Logic
 * Handles timestamp server failures gracefully
 */

const { execSync } = require('child_process');
const path = require('path');

// Configuration
const MAX_RETRIES = 5;
const RETRY_DELAY_MS = 3000;
const TIMESTAMP_SERVERS = [
  'http://timestamp.apple.com/ts01',
  'http://timestamp.digicert.com',
  'http://timestamp.sectigo.com',
  'http://timestamp.globalsign.com/tsa/r6advanced1'
];

/**
 * Sleep for specified milliseconds
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Sign a file with retry logic and fallback timestamp servers
 */
async function signFile(filePath, identity, entitlements, options = {}) {
  const {
    hardenedRuntime = true,
    force = true,
    verbose = true
  } = options;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    for (const timestampServer of TIMESTAMP_SERVERS) {
      try {
        console.log(`\n[Attempt ${attempt}/${MAX_RETRIES}] Signing: ${path.basename(filePath)}`);
        console.log(`  Timestamp server: ${timestampServer}`);

        const codesignArgs = [
          'codesign',
          '--sign', `"${identity}"`,
          force ? '--force' : '',
          '--timestamp',
          `--timestamp-server=${timestampServer}`,
          hardenedRuntime ? '--options runtime' : '',
          entitlements ? `--entitlements "${entitlements}"` : '',
          verbose ? '--verbose' : '',
          `"${filePath}"`
        ].filter(Boolean).join(' ');

        execSync(codesignArgs, {
          stdio: 'inherit',
          timeout: 30000 // 30 second timeout per attempt
        });

        console.log(`  ✅ Successfully signed: ${path.basename(filePath)}`);
        return true;

      } catch (error) {
        const errorMessage = error.message || error.toString();

        // Check if it's a timestamp server issue
        if (errorMessage.includes('timestamp') || errorMessage.includes('network')) {
          console.warn(`  ⚠️  Timestamp server failed: ${timestampServer}`);
          console.warn(`     Trying next server...`);
          continue; // Try next timestamp server
        }

        // If it's not a timestamp issue, throw immediately
        console.error(`  ❌ Signing failed with non-timestamp error`);
        throw error;
      }
    }

    // All timestamp servers failed for this attempt
    if (attempt < MAX_RETRIES) {
      const delaySeconds = (RETRY_DELAY_MS / 1000).toFixed(1);
      console.warn(`  ⏳ All timestamp servers failed. Waiting ${delaySeconds}s before retry ${attempt + 1}/${MAX_RETRIES}...`);
      await sleep(RETRY_DELAY_MS);
    }
  }

  throw new Error(`Failed to sign ${filePath} after ${MAX_RETRIES} attempts with all timestamp servers`);
}

/**
 * Verify code signature
 */
function verifySignature(filePath) {
  try {
    console.log(`\n🔍 Verifying signature: ${path.basename(filePath)}`);
    execSync(`codesign --verify --deep --strict --verbose=2 "${filePath}"`, {
      stdio: 'inherit'
    });
    console.log(`  ✅ Signature verified successfully`);
    return true;
  } catch (error) {
    console.error(`  ❌ Signature verification failed`);
    throw error;
  }
}

/**
 * Main function - can be called from electron-builder or standalone
 */
async function main() {
  const args = process.argv.slice(2);

  if (args.length < 2) {
    console.error('Usage: sign-mac.js <file-path> <identity> [entitlements-path]');
    process.exit(1);
  }

  const [filePath, identity, entitlements] = args;

  try {
    await signFile(filePath, identity, entitlements, {
      hardenedRuntime: true,
      force: true,
      verbose: process.env.VERBOSE === 'true'
    });

    // Verify the signature
    verifySignature(filePath);

    console.log('\n✨ Code signing completed successfully\n');
    process.exit(0);

  } catch (error) {
    console.error('\n❌ Code signing failed:', error.message);
    console.error('\nTroubleshooting:');
    console.error('  1. Check your internet connection');
    console.error('  2. Verify your Developer ID certificate is valid');
    console.error('  3. Try running: security find-identity -v -p codesigning');
    console.error('  4. Set TIMESTAMP_SERVER environment variable to override default\n');
    process.exit(1);
  }
}

// Export for use as module
module.exports = { signFile, verifySignature };

// Run if called directly
if (require.main === module) {
  main();
}
