#!/usr/bin/env node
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
 *
 *   node scripts/check-mcp-proxy-bundle.cjs [metafile.json]
 *
 * Used by `scripts/build-mcp-proxy.cjs` right after the build; exported for
 * `tests/unit/mcp/proxy/bundleCheck.test.ts`.
 */
'use strict';

const fs = require('node:fs');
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
  }
  return violations;
}

module.exports = { checkProxyBundle, FORBIDDEN_INPUTS };

if (require.main === module) {
  const metafilePath = process.argv[2];
  if (!metafilePath) {
    process.stderr.write('usage: check-mcp-proxy-bundle.cjs <metafile.json>\n');
    process.exit(2);
  }
  const metafile = JSON.parse(fs.readFileSync(metafilePath, 'utf8'));
  const outputs = Object.keys(metafile.outputs).map((file) => ({
    path: file,
    text: fs.readFileSync(file, 'utf8'),
  }));
  const violations = checkProxyBundle({ metafile, outputs });
  if (violations.length > 0) {
    process.stderr.write(
      `MCP proxy bundle check failed:\n${violations.map((v) => `  - ${v}`).join('\n')}\n`
    );
    process.exit(1);
  }
  process.stdout.write('MCP proxy bundle check passed.\n');
}
