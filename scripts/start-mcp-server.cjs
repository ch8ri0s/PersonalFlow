#!/usr/bin/env node
// SPDX-License-Identifier: EUPL-1.2
/**
 * MCP Server Launcher
 *
 * Ensures better-sqlite3-multiple-ciphers loads under the current Node.js
 * before starting the MCP server, then spawns it with PERSONALFLOW_MCP=1.
 *
 * Claude Desktop should invoke this script instead of dist-mcp/mcp/server.js:
 *   node /path/to/PersonalFlow/scripts/start-mcp-server.cjs
 *
 * Stdout is piped directly to preserve the JSON-RPC protocol.
 * All rebuild output goes to stderr only.
 */

const { execFileSync, spawn } = require('child_process');
const path = require('path');

const root = path.join(__dirname, '..');
const serverPath = path.join(root, 'dist-mcp', 'mcp', 'server.js');
const sqliteModule = path.join(root, 'node_modules', 'better-sqlite3-multiple-ciphers');

/**
 * Check that better-sqlite3-multiple-ciphers loads under this Node.js.
 *
 * Loads the package through its own loader rather than a hard-coded binary
 * path: v13+ picks prebuilds/<platform>-<arch>.node (Node-API, loads under any
 * Node >= 22.14), older versions build/Release/better_sqlite3.node. Opening an
 * in-memory database proves the binding initialises; no file is touched.
 */
function isNativeModuleCompatible() {
  try {
    const Database = require(sqliteModule);
    new Database(':memory:').close();
    return true;
  } catch (e) {
    return false;
  }
}

// Rebuild if needed — use process.execPath so it targets the right ABI
if (!isNativeModuleCompatible()) {
  process.stderr.write(
    `[start-mcp-server] Rebuilding native module for Node.js ${process.version} (ABI ${process.versions.modules})...\n`
  );
  try {
    execFileSync(
      process.execPath,
      [path.join(__dirname, 'native-cache-manager.cjs'), 'ensure', 'node'],
      { stdio: ['ignore', 'ignore', 'inherit'], cwd: root }
    );
  } catch (e) {
    process.stderr.write(
      `[start-mcp-server] Rebuild failed: ${e.message}\nRun manually: npm run rebuild:node\n`
    );
    process.exit(1);
  }

  if (!isNativeModuleCompatible()) {
    process.stderr.write(
      '[start-mcp-server] Rebuild did not resolve ABI mismatch.\n' +
      'The native-cache-manager may have rebuilt for a different Node.js version.\n' +
      'Run: node scripts/rebuild-native.cjs node\n'
    );
    process.exit(1);
  }

  process.stderr.write('[start-mcp-server] Rebuild complete.\n');
}

// Spawn the MCP server — inherit stdio for JSON-RPC
const server = spawn(process.execPath, [serverPath, ...process.argv.slice(2)], {
  stdio: 'inherit',
  cwd: root,
  env: { ...process.env, PERSONALFLOW_MCP: '1' },
});

server.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 0);
});
