#!/usr/bin/env node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Verify Native Modules - pre-startup check run by `npm start` and `predev`.
 *
 * better-sqlite3-multiple-ciphers v13+ ships one prebuilt Node-API binary per
 * platform (prebuilds/<platform>-<arch>.node). Node-API binaries are
 * ABI-independent: the file that loads under this Node.js also loads under
 * Electron, so nothing is rebuilt or switched. This script loads the driver
 * through its own loader and opens an in-memory database, which proves the
 * binary exists for this machine and initialises. No file is touched.
 *
 * Exits 0 when the driver loads, 1 otherwise (missing package, missing
 * binary for this platform, or a binary that fails to load).
 */

const path = require('path');

const MODULE = 'better-sqlite3-multiple-ciphers';

function log(message) {
  console.log(`[verify-native] ${message}`);
}

/**
 * Load the driver from `root`'s node_modules and open an in-memory database.
 * Returns { ok: true, binding } or { ok: false, reason }.
 */
function checkSqliteDriver(root = path.join(__dirname, '..')) {
  const moduleDir = path.join(root, 'node_modules', MODULE);
  let Database;
  try {
    Database = require(moduleDir);
  } catch (error) {
    return { ok: false, reason: `cannot load ${MODULE}: ${error.message}` };
  }
  try {
    new Database(':memory:').close();
  } catch (error) {
    return { ok: false, reason: `${MODULE} loaded but its native binding failed: ${error.message}` };
  }
  let binding = 'build/Release';
  try {
    const prebuild = require(path.join(moduleDir, 'lib', 'binding.js')).getPrebuildPath();
    if (prebuild) binding = path.relative(moduleDir, prebuild).split(path.sep).join('/');
  } catch {
    // Older layouts have no lib/binding.js; the load above already succeeded.
  }
  return { ok: true, binding };
}

function main() {
  const result = checkSqliteDriver();
  if (!result.ok) {
    log(`❌ ${result.reason}`);
    log('Reinstall dependencies: npm ci');
    process.exit(1);
  }
  log(`✅ ${MODULE}: OK (${result.binding}, Node-API: loads under Node and Electron)`);
  process.exit(0);
}

if (require.main === module) {
  main();
}

module.exports = { checkSqliteDriver };
