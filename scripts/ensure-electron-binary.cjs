#!/usr/bin/env node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Ensure Electron Binary - run by `postinstall` (so after `npm ci` /
 * `npm install`) and by `predev`.
 *
 * The `electron` package no longer installs its binary from a package
 * lifecycle script: `node_modules/electron/dist` and `path.txt` appear only
 * when `node_modules/electron/install.js` runs, which Electron triggers lazily
 * from its own CLI. `electron-vite dev` does not go through that path; it reads
 * `path.txt` itself and aborts with "Electron uninstall" after compiling
 * everything. A fresh `npm ci` therefore leaves `npm run dev` broken.
 *
 * This script closes the gap: when the binary is missing or belongs to another
 * Electron version, it runs Electron's own installer (which verifies checksums
 * and reuses the local download cache).
 *
 * Modes:
 *   (default)       binary must end up present, exit 1 otherwise (predev).
 *   --postinstall   best effort: never fails the install. Skipped when
 *                   ELECTRON_SKIP_BINARY_DOWNLOAD or CI is set, and when the
 *                   electron package is absent (e.g. `npm ci --omit=dev`);
 *                   `predev` re-checks strictly.
 */

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function log(message) {
  console.log(`[ensure-electron] ${message}`);
}

/**
 * Inspect `root`'s installed electron package without changing anything.
 * Returns { state: 'ready', execPath } | { state: 'missing', reason } |
 * { state: 'absent' } (package not installed at all).
 */
function electronBinaryState(root = path.join(__dirname, '..')) {
  const moduleDir = path.join(root, 'node_modules', 'electron');
  let version;
  try {
    version = JSON.parse(
      fs.readFileSync(path.join(moduleDir, 'package.json'), 'utf8')
    ).version;
  } catch {
    return { state: 'absent' };
  }

  let relativeExec;
  try {
    relativeExec = fs.readFileSync(path.join(moduleDir, 'path.txt'), 'utf8');
  } catch {
    return { state: 'missing', reason: 'path.txt is missing' };
  }
  if (!relativeExec) {
    return { state: 'missing', reason: 'path.txt is empty' };
  }

  const execPath = path.join(moduleDir, 'dist', relativeExec);
  if (!fs.existsSync(execPath)) {
    return {
      state: 'missing',
      reason: `${relativeExec} is missing from dist/`,
    };
  }

  let distVersion;
  try {
    distVersion = fs
      .readFileSync(path.join(moduleDir, 'dist', 'version'), 'utf8')
      .trim()
      .replace(/^v/, '');
  } catch {
    return { state: 'missing', reason: 'dist/version is missing' };
  }
  if (distVersion !== version) {
    return {
      state: 'missing',
      reason: `dist holds Electron ${distVersion}, package is ${version}`,
    };
  }

  return { state: 'ready', execPath };
}

/** Run Electron's own installer for `root`. Returns its exit status. */
function runElectronInstaller(root) {
  const installer = path.join(root, 'node_modules', 'electron', 'install.js');
  const result = spawnSync(process.execPath, [installer], { stdio: 'inherit' });
  return result.status === null ? 1 : result.status;
}

/**
 * Make sure the Electron binary is installed for `root`, installing it when
 * needed. Returns { ok: true, installed: boolean } | { ok: false, reason }.
 * `install` is injectable for tests.
 */
function ensureElectronBinary(
  root = path.join(__dirname, '..'),
  install = runElectronInstaller
) {
  const before = electronBinaryState(root);
  if (before.state === 'ready') return { ok: true, installed: false };
  if (before.state === 'absent') {
    return { ok: false, reason: 'the electron package is not installed' };
  }

  log(`Electron binary not usable (${before.reason}); installing…`);
  const status = install(root);
  if (status !== 0) {
    return { ok: false, reason: `electron/install.js exited with ${status}` };
  }

  const after = electronBinaryState(root);
  if (after.state !== 'ready') {
    return {
      ok: false,
      reason: `installer ran but the binary is still not usable (${
        after.state === 'missing' ? after.reason : 'package absent'
      })`,
    };
  }
  return { ok: true, installed: true };
}

/** Why the postinstall run should do nothing, or null when it should run. */
function postinstallSkipReason(env, root) {
  if (env.ELECTRON_SKIP_BINARY_DOWNLOAD) {
    return 'ELECTRON_SKIP_BINARY_DOWNLOAD is set';
  }
  if (env.CI) return 'CI is set';
  if (electronBinaryState(root).state === 'absent') {
    return 'the electron package is not installed';
  }
  return null;
}

function main() {
  const root = path.join(__dirname, '..');
  const postinstall = process.argv.includes('--postinstall');

  if (postinstall) {
    const skip = postinstallSkipReason(process.env, root);
    if (skip) {
      log(`skipped: ${skip}`);
      process.exit(0);
    }
  }

  const result = ensureElectronBinary(root);
  if (result.ok) {
    log(
      result.installed
        ? '✅ Electron binary installed'
        : '✅ Electron binary: OK'
    );
    process.exit(0);
  }

  log(`❌ ${result.reason}`);
  log('Fix: node node_modules/electron/install.js');
  // A failed binary download must not fail `npm ci`; predev re-checks.
  process.exit(postinstall ? 0 : 1);
}

if (require.main === module) {
  main();
}

module.exports = {
  electronBinaryState,
  ensureElectronBinary,
  postinstallSkipReason,
};
