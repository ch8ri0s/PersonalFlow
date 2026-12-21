#!/usr/bin/env node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Headless MCP Server Launcher (`npm run start:mcp`)
 *
 * Ensures better-sqlite3-multiple-ciphers loads under the current Node.js
 * before starting the headless MCP server, then spawns it with
 * PERSONALFLOW_MCP=1.
 *
 * Story 70.5 (D1): the headless server lives at
 * dist-mcp/mcp/headlessServer.js until Story 70.8 retires it. The default
 * entry dist-mcp/mcp/server.js is now the stdio proxy to the running app;
 * this launcher is one of the two explicit ways to reach the headless one:
 *   node /path/to/PersonalFlow/scripts/start-mcp-server.cjs
 *
 * Stdout is piped directly to preserve the JSON-RPC protocol.
 * Diagnostics go to stderr only.
 */

const { spawn } = require('node:child_process');
const path = require('node:path');

const root = path.join(__dirname, '..');
const serverPath = path.join(root, 'dist-mcp', 'mcp', 'headlessServer.js');
const sqliteModule = path.join(
  root,
  'node_modules',
  'better-sqlite3-multiple-ciphers'
);

/**
 * Check that better-sqlite3-multiple-ciphers loads under this Node.js.
 *
 * Loads the package through its own loader rather than a hard-coded binary
 * path: it picks prebuilds/<platform>-<arch>.node (Node-API, loads under any
 * Node >= 22.14). Opening an in-memory database proves the binding
 * initialises; no file is touched.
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

// v13+ ships a Node-API prebuild, so there is nothing to rebuild: if it does
// not load, the install is broken.
if (!isNativeModuleCompatible()) {
  process.stderr.write(
    `[start-mcp-server] better-sqlite3-multiple-ciphers does not load under Node.js ${process.version}.\n` +
      'Reinstall dependencies: npm ci\n'
  );
  process.exit(1);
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
