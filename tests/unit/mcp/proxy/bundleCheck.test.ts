// SPDX-License-Identifier: EUPL-1.2
/**
 * The proxy bundle (Story 70.5): one pure-JS file, and the bundle check fails
 * when a forbidden module is injected (a service-layer import, a native
 * module, a SQLite package). Story 92.10: it also refuses network modules
 * (an HTTP, TLS or UDP module, a listener, a global `fetch`) (NFR-CF6).
 * The ledger side of NFR-CF6 (it binds a path, never a port) is pinned in
 * `tests/unit/electron/main/agentLedger/agentLedgerServer.test.ts`
 * ("binds a path, never a port").
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';

vi.unmock('fs');
vi.unmock('node:fs');

import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require_ = createRequire(import.meta.url);
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const { buildMcpProxy } = require_(
  join(REPO_ROOT, 'scripts/build-mcp-proxy.cjs')
);
const { checkProxyBundle } = require_(
  join(REPO_ROOT, 'scripts/check-mcp-proxy-bundle.cjs')
);

describe('MCP proxy bundle', () => {
  let dir: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'pf-bundle-'));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('builds one CJS file that passes the bundle check', async () => {
    const { metafile, outputs, violations } = await buildMcpProxy({
      outfile: join(dir, 'server.js'),
      write: false,
    });
    expect(violations).toEqual([]);
    expect(Object.keys(metafile.outputs)).toHaveLength(1);
    expect(outputs).toHaveLength(1);
    const inputs = Object.keys(metafile.inputs);
    // The 2.x SDK and its core internals are inlined.
    expect(
      inputs.some((i) => i.includes('@modelcontextprotocol/server/'))
    ).toBe(true);
    expect(inputs.some((i) => i.includes('@modelcontextprotocol/core/'))).toBe(
      true
    );
  }, 60_000);

  it('fails when a service-layer module is injected', async () => {
    const entry = join(dir, 'tainted.ts');
    writeFileSync(
      entry,
      [
        `import '${join(REPO_ROOT, 'src/mcp/proxy/main.ts')}';`,
        `import { DEFAULT_DEDUP_CONFIG } from '${join(
          REPO_ROOT,
          'src/services/kg/workflows/deduplication/config/DeduplicationConfig.ts'
        )}';`,
        'console.error(DEFAULT_DEDUP_CONFIG);',
      ].join('\n')
    );
    const { violations } = await buildMcpProxy({
      entry,
      outfile: join(dir, 'tainted.js'),
      write: false,
    });
    expect(violations.some((v: string) => v.startsWith('service layer:'))).toBe(
      true
    );
  }, 60_000);

  it.each([
    [
      'a native module',
      'node_modules/foo/build/Release/foo.node',
      'native module',
    ],
    [
      'SQLite',
      'node_modules/better-sqlite3-multiple-ciphers/lib/index.js',
      'SQLite package',
    ],
    [
      'the 1.x SDK',
      'node_modules/@modelcontextprotocol/sdk/dist/cjs/server/index.js',
      'MCP SDK 1.x',
    ],
    [
      'a repository',
      'src/repositories/EntityRepository.ts',
      'repository layer',
    ],
    ['the database layer', 'src/database/sqliteLoader.ts', 'database layer'],
    [
      'the db service',
      'src/main/db/MainDatabaseService.ts',
      'database service',
    ],
    ['a catalog handler', 'src/mcp/catalog/handlers.ts', 'catalog handler'],
    [
      'another Electron main module',
      'src/electron/main/ipcSocket/socketEndpoint.ts',
      'Electron main module',
    ],
    [
      'the logger via Electron',
      'src/electron/appSetup.ts',
      'Electron main module',
    ],
  ])('flags %s in the metafile', (_label, input, reason) => {
    const violations = checkProxyBundle({
      metafile: { inputs: { [input]: {} }, outputs: { 'server.js': {} } },
      outputs: [],
    });
    expect(violations).toEqual([`${reason}: ${input}`]);
  });

  it('allows exactly the shared frame reader from Electron main', () => {
    expect(
      checkProxyBundle({
        metafile: {
          inputs: { 'src/electron/main/ipcSocket/frameReader.ts': {} },
          outputs: { 'server.js': {} },
        },
        outputs: [],
      })
    ).toEqual([]);
  });

  it('flags more than one output and a forbidden require left in the output', () => {
    const violations = checkProxyBundle({
      metafile: { inputs: {}, outputs: { 'a.js': {}, 'b.js': {} } },
      outputs: [{ path: 'a.js', text: 'require("better-sqlite3")' }],
    });
    expect(violations).toHaveLength(2);
    expect(violations[1]).toContain('better-sqlite3');
  });

  describe('network modules (Story 92.10, NFR-CF6)', () => {
    const check = (text: string) =>
      checkProxyBundle({
        metafile: { inputs: {}, outputs: { 'server.js': {} } },
        outputs: [{ path: 'server.js', text }],
      });

    it.each([
      ['require("http")', 'http'],
      ['require("node:https")', 'node:https'],
      ["require('http2')", 'http2'],
      ['require("node:dgram")', 'node:dgram'],
      ['require( "tls" )', 'tls'],
      ['import("node:http")', 'node:http'],
      ['require(`https`)', 'https'],
    ])('flags %s', (text, name) => {
      expect(check(text)).toEqual([`network module: ${name} in server.js`]);
    });

    it.each([
      ['server.listen(0)', '.listen('],
      ['net.createServer()', 'createServer('],
      ['await fetch("https://example.com")', 'fetch('],
      [';fetch(url)', 'fetch('],
      ['globalThis.fetch(u)', 'fetch('],
      ['window.fetch(u)', 'fetch('],
      ['self.fetch(u)', 'fetch('],
      ['fetch (url)', 'fetch('],
      ['globalThis.fetch (u)', 'fetch('],
      ['new WebSocket("wss://example.com")', 'new WebSocket('],
    ])('flags a listener, a global fetch or a WebSocket: %s', (text, label) => {
      expect(check(text)).toEqual([`network module: ${label} in server.js`]);
    });

    it.each([
      'require("node:net")',
      'require("node:child_process")',
      'client.fetch(x)',
      'prefetch(x); refetch(y); $fetch(z)',
      'require("httpx-like")',
    ])('allows %s', (text) => {
      expect(check(text)).toEqual([]);
    });
  });
});
