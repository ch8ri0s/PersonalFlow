#!/usr/bin/env node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Builds the stdio proxy (Story 70.5): one pure-JS CommonJS bundle for
 * Node >= 22 at `dist-mcp/mcp/server.js`, then runs the bundle check
 * (`check-mcp-proxy-bundle.cjs`) on esbuild's metafile. A violation fails the
 * build.
 *
 * Runs after `tsc -p tsconfig.mcp.json` in `npm run build:mcp`, which emits
 * the headless server (`dist-mcp/mcp/headlessServer.js`, until 70.8) and
 * excludes `src/mcp/proxy`.
 *
 * Everything is inlined, the 2.x MCP SDK (`@modelcontextprotocol/server` and
 * its `@modelcontextprotocol/core/internal`) and zod included; only Node
 * built-ins stay external.
 */
'use strict';

const path = require('node:path');
const esbuild = require('esbuild');
const { checkProxyBundle } = require('./check-mcp-proxy-bundle.cjs');

const ROOT = path.join(__dirname, '..');
const ENTRY = path.join(ROOT, 'src', 'mcp', 'proxy', 'main.ts');
const OUTFILE = path.join(ROOT, 'dist-mcp', 'mcp', 'server.js');

/**
 * Builds the proxy. Options (tests): `entry`, `outfile`, `write` (false keeps
 * the output in memory). Resolves `{ metafile, outputs, violations }`.
 */
async function buildMcpProxy(options = {}) {
  const outfile = options.outfile ?? OUTFILE;
  const result = await esbuild.build({
    absWorkingDir: ROOT,
    entryPoints: [options.entry ?? ENTRY],
    outfile,
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    metafile: true,
    write: options.write ?? true,
    sourcemap: false,
    legalComments: 'inline',
    logLevel: 'silent',
  });
  const outputs = (result.outputFiles ?? []).map((file) => ({
    path: file.path,
    text: file.text,
  }));
  if (outputs.length === 0) {
    // Written to disk: read back what the check needs.
    const fs = require('node:fs');
    for (const file of Object.keys(result.metafile.outputs)) {
      outputs.push({
        path: file,
        text: fs.readFileSync(path.join(ROOT, file), 'utf8'),
      });
    }
  }
  const violations = checkProxyBundle({ metafile: result.metafile, outputs });
  return { metafile: result.metafile, outputs, violations };
}

module.exports = { buildMcpProxy, OUTFILE };

if (require.main === module) {
  buildMcpProxy()
    .then(({ violations }) => {
      if (violations.length > 0) {
        process.stderr.write(
          `MCP proxy bundle check failed:\n${violations.map((v) => `  - ${v}`).join('\n')}\n`
        );
        process.exit(1);
      }
      process.stdout.write(
        `MCP proxy bundled to ${path.relative(ROOT, OUTFILE)}; bundle check passed.\n`
      );
    })
    .catch((error) => {
      process.stderr.write(`MCP proxy build failed: ${error.message}\n`);
      process.exit(1);
    });
}
