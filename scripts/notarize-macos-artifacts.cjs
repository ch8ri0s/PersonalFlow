#!/usr/bin/env node
/**
 * macOS Notarization Hook for electron-builder (afterAllArtifactBuild)
 *
 * Runs after the DMG/ZIP artifacts are produced. electron-builder's own
 * notarization never runs because `mac.identity` is null (which disables its
 * whole signing path), so the release flow is completed here:
 *
 *   1. Sign the DMG container — the .app inside is already signed by the
 *      afterSign hook, but the DMG itself is not, and an unsigned DMG has no
 *      cdhash for a notarization ticket to attach to.
 *   2. Submit to Apple and wait for the verdict.
 *   3. Staple the ticket so the artifact validates without a network round-trip.
 *
 * Credentials come from the environment (APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD,
 * APPLE_TEAM_ID). When they are absent the step is skipped rather than failed,
 * so unsigned local builds and PR CI still work; set NOTARIZE_REQUIRED=1 in the
 * release workflow to turn a skip into a hard failure.
 */

const { execFileSync, spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const logger = {
  info: (msg) => console.log(`[NOTARIZE] ℹ️  ${msg}`),
  success: (msg) => console.log(`[NOTARIZE] ✅ ${msg}`),
  warn: (msg) => console.warn(`[NOTARIZE] ⚠️  ${msg}`),
  error: (msg) => console.error(`[NOTARIZE] ❌ ${msg}`),
};

// Developer ID Application: Olivier Schaer. APPLE_SIGNING_IDENTITY overrides it
// for CI runs that import an alternate certificate via CSC_LINK.
const SIGNING_IDENTITY =
  process.env.APPLE_SIGNING_IDENTITY || '61C1A72AB306649FF49CC64E7BBC98E13C8E02A8';

/**
 * Read notarization credentials from the environment.
 * @returns {{appleId: string, password: string, teamId: string} | null}
 */
function readCredentials() {
  const appleId = process.env.APPLE_ID;
  const password = process.env.APPLE_APP_SPECIFIC_PASSWORD || process.env.APPLE_PASSWORD;
  const teamId = process.env.APPLE_TEAM_ID;

  if (!appleId || !password || !teamId) {
    return null;
  }

  return { appleId, password, teamId };
}

/**
 * Sign the DMG container so it carries a cdhash the ticket can bind to.
 * @param {string} dmgPath - Path to the DMG
 */
function signDmg(dmgPath) {
  logger.info(`Signing DMG container: ${path.basename(dmgPath)}`);
  // No --timestamp flag: Developer ID signing timestamps against Apple by
  // default. Passing '--timestamp <url>' as two arguments makes codesign read
  // the URL as a file to sign, which fails with 'No such file or directory'.
  execFileSync(
    'codesign',
    ['--sign', SIGNING_IDENTITY, '--force', dmgPath],
    { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }
  );
  logger.success(`DMG signed`);
}

/**
 * Submit an artifact to Apple and wait for the verdict.
 * @param {string} artifactPath - Path to the artifact
 * @param {{appleId: string, password: string, teamId: string}} creds - Credentials
 * @returns {string} The submission id
 */
function notarize(artifactPath, creds) {
  logger.info(`Submitting to Apple (this typically takes 2-5 minutes)...`);

  const output = execFileSync(
    'xcrun',
    [
      'notarytool', 'submit', artifactPath,
      '--apple-id', creds.appleId,
      '--password', creds.password,
      '--team-id', creds.teamId,
      '--wait',
    ],
    { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 }
  );

  const idMatch = /id: ([0-9a-f-]{36})/.exec(output);
  const submissionId = idMatch ? idMatch[1] : 'unknown';

  if (!/status: Accepted/.test(output)) {
    logger.error(`Notarization did not succeed (submission ${submissionId})`);
    logger.error(`Fetch the details with:`);
    logger.error(
      `  xcrun notarytool log ${submissionId} --apple-id <id> --password <pw> --team-id <team>`
    );
    throw new Error(`Notarization failed for ${path.basename(artifactPath)}`);
  }

  logger.success(`Notarization accepted (submission ${submissionId})`);
  return submissionId;
}

/**
 * Staple the notarization ticket so the artifact validates offline.
 * @param {string} artifactPath - Path to the artifact
 */
function staple(artifactPath) {
  logger.info(`Stapling ticket to ${path.basename(artifactPath)}`);
  try {
    execFileSync('xcrun', ['stapler', 'staple', artifactPath], {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    logger.success(`Ticket stapled`);
  } catch (error) {
    // Error 65 here usually means the local stapler cannot validate tickets --
    // stale admin trust settings for the Apple roots will do it. Check with
    // `security dump-trust-settings -d`; clearing them with
    // `sudo security remove-trusted-cert -d <cert>` restores validation.
    const message = (error.stderr || error.stdout || error.message || '').split('\n')[0];
    logger.error(`Stapling failed: ${message}`);
    logger.error(`The artifact IS notarized, but will need a network check on first launch.`);
    logger.error(`Verify the local stapler with: xcrun stapler validate /Applications/<any>.app`);
    throw error;
  }
}

/**
 * Confirm Gatekeeper accepts the finished artifact.
 * @param {string} dmgPath - Path to the DMG
 */
function verifyGatekeeper(dmgPath) {
  // spctl writes its assessment to stderr, so spawnSync is used to capture both
  // streams — execFileSync only returns stdout and would report an empty result.
  const result = spawnSync(
    'spctl',
    ['-a', '-t', 'open', '--context', 'context:primary-signature', '-vv', dmgPath],
    { encoding: 'utf8' }
  );

  const output = `${result.stdout || ''}${result.stderr || ''}`.trim();

  if (result.status === 0 && /: accepted/.test(output)) {
    logger.success(`Gatekeeper accepted: ${output.split('\n').join(' | ')}`);
    return;
  }

  logger.warn(`Gatekeeper did not accept the artifact: ${output || 'no output'}`);
}

/**
 * electron-builder afterAllArtifactBuild hook.
 * @param {object} buildResult - electron-builder build result
 * @returns {string[]} Additional artifacts to publish (none)
 */
module.exports = async function notarizeArtifacts(buildResult) {
  if (process.platform !== 'darwin') {
    return [];
  }

  const dmgs = (buildResult.artifactPaths || []).filter((p) => p.endsWith('.dmg'));

  if (dmgs.length === 0) {
    logger.info(`No DMG artifacts to notarize`);
    return [];
  }

  const creds = readCredentials();

  if (!creds) {
    const required = process.env.NOTARIZE_REQUIRED === '1';
    const message =
      'APPLE_ID / APPLE_APP_SPECIFIC_PASSWORD / APPLE_TEAM_ID not set — skipping notarization';

    if (required) {
      logger.error(message);
      throw new Error('Notarization required but credentials are missing');
    }

    logger.warn(message);
    return [];
  }

  for (const dmg of dmgs) {
    if (!fs.existsSync(dmg)) {
      logger.warn(`Artifact vanished before notarization: ${dmg}`);
      continue;
    }

    logger.info(`Processing ${path.basename(dmg)}`);
    signDmg(dmg);
    notarize(dmg, creds);
    staple(dmg);
    verifyGatekeeper(dmg);
  }

  logger.success(`All macOS artifacts notarized and stapled`);
  return [];
};
