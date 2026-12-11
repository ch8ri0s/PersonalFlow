// SPDX-License-Identifier: EUPL-1.2
/**
 * Bundle check for the stdio proxy (Story 70.5).
 *
 * The proxy is one pure-JS CJS file. It must never carry a native module, a
 * SQLite package, the 1.x MCP SDK, Electron, or any module of the data and
 * service layers (`src/services`, `src/repositories`, `src/database`,
 * `src/main/db`), of Electron main (`src/electron/**`, except the pure
 * `ipcSocket/frameReader.ts`) or of the headless tool implementations
 * (catalog handlers, plugins, `headlessInit`). The check reads esbuild's metafile, so it sees
 * every module the bundler actually pulled in, type-only imports excluded.
 * It also refuses network modules in the output (Story 92.10, NFR-CF6).
 *
 * Library only: it takes the metafile and outputs in memory and reads no
 * path from the command line.
 *
 * Used by `scripts/build-mcp-proxy.cjs` right after the build; exported for
 * `tests/unit/mcp/proxy/bundleCheck.test.ts`.
 */
'use strict';

const path = require('node:path');

/** Input paths (repo-relative, forward slashes) the bundle must not contain. */
const FORBIDDEN_INPUTS = [
  { pattern: /(^|\/)src\/services\//, reason: 'service layer' },
  { pattern: /(^|\/)src\/repositories\//, reason: 'repository layer' },
  { pattern: /(^|\/)src\/database\//, reason: 'database layer' },
  { pattern: /(^|\/)src\/main\/db\//, reason: 'database service' },
  {
    // Electron main is off limits, except the pure newline frame reader the
    // ledger client shares with the ledger.
    pattern: /(^|\/)src\/electron\/(?!main\/ipcSocket\/frameReader\.ts$)/,
    reason: 'Electron main module',
  },
  { pattern: /(^|\/)src\/mcp\/catalog\/handlers/, reason: 'catalog handler' },
  {
    pattern: /(^|\/)src\/mcp\/plugins\//,
    reason: 'headless tool implementation',
  },
  {
    pattern: /(^|\/)src\/mcp\/(headlessInit|headlessServer|serverSetup)\b/,
    reason: 'headless server',
  },
  { pattern: /\.node$/, reason: 'native module' },
  {
    pattern:
      /(^|\/)node_modules\/(better-sqlite3[^/]*|sqlite3|sqlite-vec[^/]*)\//,
    reason: 'SQLite package',
  },
  {
    pattern: /(^|\/)node_modules\/@modelcontextprotocol\/sdk\//,
    reason: 'MCP SDK 1.x',
  },
  { pattern: /(^|\/)node_modules\/electron\//, reason: 'Electron' },
];

/** `require("…")` calls left in the output that name a forbidden package. */
const FORBIDDEN_REQUIRES =
  /require\(\s*["'](better-sqlite3[^"']*|sqlite3|sqlite-vec[^"']*|electron|[^"']*\.node)["']\s*\)/g;

/**
 * Network modules (NFR-CF6, Story 92.10): the proxy talks to the ledger over
 * a local socket (`node:net`) and stdio only. An HTTP, TLS or UDP module, a
 * listener, a global `fetch` or a `WebSocket` in the output would expose it
 * to the network.
 */
const NETWORK_REQUIRES =
  /(?:require|import)\(\s*["'`]((?:node:)?(?:http|https|http2|dgram|tls))["'`]\s*\)/g;
const NETWORK_CALLS = [
  { pattern: /\.listen\(/, label: '.listen(' },
  { pattern: /\bcreateServer\(/, label: 'createServer(' },
  // A global `fetch(` (bare or on `globalThis`, `window`, `self`, optional
  // whitespace before the parenthesis), not a method on another object
  // (`x.fetch(`) or `prefetch(`. One violation per file, however reached.
  {
    pattern: /(?:(?<![\w$.])|\b(?:globalThis|window|self)\.)fetch\s*\(/,
    label: 'fetch(',
  },
  { pattern: /\bnew\s+WebSocket\s*\(/, label: 'new WebSocket(' },
];

/** Network-module violations found in one emitted file. */
function networkViolations(output) {
  const violations = [];
  for (const match of output.text.matchAll(NETWORK_REQUIRES)) {
    violations.push(`network module: ${match[1]} in ${output.path}`);
  }
  for (const { pattern, label } of NETWORK_CALLS) {
    if (pattern.test(output.text)) {
      violations.push(`network module: ${label} in ${output.path}`);
    }
  }
  return violations;
}

/**
 * Violations of one build: `metafile` is esbuild's metafile, `outputs` the
 * emitted files as `{ path, text }`. Returns human-readable strings; empty
 * when the bundle is clean.
 */
function checkProxyBundle({ metafile, outputs }) {
  const violations = [];
  for (const input of Object.keys(metafile.inputs)) {
    const normalized = input.split(path.sep).join('/');
    for (const { pattern, reason } of FORBIDDEN_INPUTS) {
      if (pattern.test(normalized)) {
        violations.push(`${reason}: ${normalized}`);
      }
    }
  }
  const files = Object.keys(metafile.outputs);
  if (files.length !== 1 || !files[0].endsWith('.js')) {
    violations.push(
      `expected exactly one .js output, got ${files.length}: ${files.join(', ')}`
    );
  }
  for (const output of outputs) {
    for (const match of output.text.matchAll(FORBIDDEN_REQUIRES)) {
      violations.push(`forbidden require in ${output.path}: ${match[1]}`);
    }
    violations.push(...networkViolations(output));
  }
  return violations;
}

module.exports = { checkProxyBundle, FORBIDDEN_INPUTS };
