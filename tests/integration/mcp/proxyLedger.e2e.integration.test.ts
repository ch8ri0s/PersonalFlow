// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 70.5 end to end: the stdio proxy bundle, built for real and spawned
 * as a child process, in front of the real ledger server and dispatcher on a
 * seeded SQLite database.
 *
 * - An MCP 1.x client over stdio negotiates `2025-11-25`; a raw `2026-07-28`
 *   `server/discover` exchange runs on another child.
 * - `tools/list` is the snapshot (plus `start-personalflow`); a read returns
 *   the seeded data with `_meta.via` (closes 72.4 R4).
 * - With no ledger, a data tool returns `LEDGER_NOT_RUNNING`.
 * - Story 70.6: after a quit (synchronous shutdown, then stop) the same
 *   proxy answers `LEDGER_NOT_RUNNING` and stays up; once the ledger is back
 *   with a new key, its next call succeeds without a host restart.
 * - Story 92.10 (FR-L30): an assistant not granted (`--host codex-cli`) gets
 *   `HOST_NOT_ENABLED` and a pending row; with agent access off it gets
 *   `MCP_DISABLED` naming Settings; with the app down, `start-personalflow`
 *   under plain Node answers static text and no seeded data.
 *
 * Covers everything below the `src/main/index.ts` call sites (D5); the
 * wiring itself is the Playwright launch smoke test's job.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('fs');
vi.unmock('node:fs');

vi.mock('../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { CoreServiceRegistry } from '../../../src/core/composition/CoreServiceRegistry';
import { headlessInit } from '../../../src/mcp/headlessInit';
import type { ServiceContainer } from '../../../src/mcp/types';
import { AgentLedgerServer } from '../../../src/electron/main/agentLedger/agentLedgerServer';
import { resolveLedgerEndpoint } from '../../../src/electron/main/agentLedger/endpointPath';
import { createAgentDispatcher } from '../../../src/electron/main/agentDispatcher/agentDispatcher';
import { createHostGrantGate } from '../../../src/electron/main/agentDispatcher/hostGrantGate';
import { createGrantResponseFilter } from '../../../src/electron/main/agentDispatcher/dispatcherSeams';
import { createHostGrantSnapshots } from '../../../src/electron/main/agentDispatcher/hostGrantSnapshots';
import { readAgentErrorCode } from '../../../src/shared/agentSurface/agentSurfaceTypes';
import { HOST_NOT_ENABLED_MESSAGE } from '../../../src/mcp/hostGrantMessages';
import { NO_APP_BINARY_MESSAGE } from '../../../src/mcp/proxy/startPersonalflow';
import { PROXY_REFUSAL_MESSAGES } from '../../../src/mcp/proxy/toolRelay';
import { grantServiceFor } from './legacyHostGrant';
import {
  recordingAuditSink,
  testAuditor,
} from '../../unit/electron/main/agentDispatcher/dispatcherTestKit';

const require_ = createRequire(import.meta.url);
const REPO_ROOT = path.join(__dirname, '../../..');
const { buildMcpProxy } = require_(
  path.join(REPO_ROOT, 'scripts/build-mcp-proxy.cjs')
);

const SEEDED_NAMES = ['Ada', 'Lovelace', 'Grace', 'Hopper'];

/** The `error.message` of a typed refusal. */
function refusalMessage(result: Record<string, any>): string {
  return JSON.parse(result.content[0].text).error.message;
}

const ENV_KEYS = [
  'PERSONALFLOW_MCP',
  'DATABASE_ENCRYPTION',
  'PERSONALFLOW_NOTES_DIR',
] as const;

async function seed(dbPath: string): Promise<void> {
  const registry = new CoreServiceRegistry();
  const shared = await registry.bootstrap({ dbPath });
  for (const [first, last] of [
    ['Ada', 'Lovelace'],
    ['Grace', 'Hopper'],
  ]) {
    const result = await shared.kgCore.entityService.createEntity({
      type: 'Contact',
      name: `${first} ${last}`,
      data: { first_name: first, last_name: last },
    } as never);
    expect(result.success, result.error).toBe(true);
  }
  await shared.userSettings.settingsService.setSetting({
    key: 'mcp_enabled',
    value: true,
  });
  const host = await grantServiceFor(shared).enableHost('claude-code');
  expect(host.success, host.error).toBe(true);
  await registry.shutdown();
}

/** Spawns the bundle and speaks raw newline-delimited JSON-RPC to it. */
function rawProxy(bundle: string, args: string[]) {
  const child = spawn(process.execPath, [bundle, ...args], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { PATH: process.env.PATH ?? '' },
  });
  const replies = new Map<number, (m: Record<string, any>) => void>();
  let buffer = '';
  let stdout = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    stdout += chunk;
    buffer += chunk;
    let newline = buffer.indexOf('\n');
    while (newline !== -1) {
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      newline = buffer.indexOf('\n');
      const message = JSON.parse(line);
      replies.get(message.id)?.(message);
    }
  });
  return {
    child,
    stdout: () => stdout,
    request(id: number, method: string, params: unknown) {
      return new Promise<Record<string, any>>((resolve) => {
        replies.set(id, resolve);
        child.stdin.write(
          `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
        );
      });
    },
  };
}

const MODERN_META = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientCapabilities': {},
  'io.modelcontextprotocol/clientInfo': { name: 'e2e', version: '1' },
};

describe('stdio proxy → ledger → dispatcher (seeded DB, Story 70.5)', () => {
  let tmpDir: string;
  let bundle: string;
  let descriptorPath: string;
  let services: ServiceContainer;
  let server: AgentLedgerServer;
  let startLedger: () => Promise<AgentLedgerServer>;
  const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string>> = {};

  beforeAll(async () => {
    for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-proxy-e2e-'));

    bundle = path.join(tmpDir, 'dist-mcp', 'mcp', 'server.js');
    const { violations } = await buildMcpProxy({ outfile: bundle });
    expect(violations).toEqual([]);
    fs.writeFileSync(
      path.join(tmpDir, 'dist-mcp', 'package.json'),
      JSON.stringify({ type: 'commonjs', version: '9.9.9-e2e' })
    );

    const dbPath = path.join(tmpDir, 'database.db');
    process.env.DATABASE_ENCRYPTION = 'false';
    process.env.PERSONALFLOW_NOTES_DIR = path.join(tmpDir, 'notes');
    delete process.env.PERSONALFLOW_MCP;
    await seed(dbPath);
    process.env.PERSONALFLOW_MCP = '1';
    vi.spyOn(console, 'error').mockImplementation(() => {});
    services = await headlessInit(dbPath);

    const audit = recordingAuditSink();
    const grants = grantServiceFor(services);
    const snapshots = createHostGrantSnapshots();
    const dispatcher = createAgentDispatcher({
      services: { ...services, auditLogService: audit.sink },
      gate: createHostGrantGate({
        getSettingsService: () => services.settingsService,
        getGrantService: () => grants,
        snapshots,
      }),
      filter: createGrantResponseFilter({ snapshots, report: () => {} }),
      auditor: testAuditor(audit.sink),
    });
    const endpoint = resolveLedgerEndpoint({
      userDataPath: path.join(tmpDir, 'ud'),
    });
    descriptorPath = endpoint.descriptorPath;
    startLedger = async () => {
      const ledger = new AgentLedgerServer({
        endpoint,
        audit: () => audit.sink,
        callHandler: () => dispatcher,
      });
      await ledger.start();
      return ledger;
    };
    server = await startLedger();
  }, 120_000);

  afterAll(async () => {
    await server?.stop();
    await services?.db.close();
    vi.restoreAllMocks();
    for (const key of ENV_KEYS) {
      // eslint-disable-next-line security/detect-object-injection
      const value = savedEnv[key];
      // eslint-disable-next-line security/detect-object-injection
      if (value === undefined) delete process.env[key];
      // eslint-disable-next-line security/detect-object-injection
      else process.env[key] = value;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('an MCP client over stdio negotiates 2025-11-25, lists tools and reads seeded data', async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [bundle, '--descriptor', descriptorPath, '--host', 'claude-code'],
      stderr: 'pipe',
    });
    const client = new Client({ name: 'e2e', version: '1.0.0' });
    try {
      await client.connect(transport);
      expect(client.getServerVersion()).toMatchObject({
        name: 'personalflow',
        version: '9.9.9-e2e',
      });

      const { tools } = await client.listTools();
      const names = tools.map((t) => t.name);
      expect(names).toContain('find-contacts');
      expect(names).toContain('start-personalflow');
      // Story 77.4: add-contact is served (it proposes); update-contact not.
      expect(names).toContain('add-contact');
      expect(names).not.toContain('update-contact');

      const result = await client.callTool({
        name: 'find-contacts',
        arguments: { query: 'Ada' },
      });
      expect(result._meta).toEqual({ via: 'PersonalFLOW' });
      expect(result.isError).toBeUndefined();
      const body = JSON.parse(
        (result.content as { type: string; text: string }[])[0].text
      );
      expect(
        body.contacts.map((c: { first_name: string }) => c.first_name)
      ).toContain('Ada');
      expect(body.via).toBe('PersonalFLOW');

      // An unknown name is forwarded; the ledger refuses (and audits) it.
      const unknown = await client.callTool({ name: 'no-such-tool' });
      expect(readAgentErrorCode(unknown)).toBe('NOT_AVAILABLE_TO_HOSTS');
    } finally {
      await client.close();
    }
  }, 60_000);

  it('a raw 2026-07-28 server/discover exchange, then tools/list and a read', async () => {
    const proxy = rawProxy(bundle, [
      '--descriptor',
      descriptorPath,
      '--host',
      'claude-code',
    ]);
    try {
      const discover = await proxy.request(1, 'server/discover', {
        _meta: MODERN_META,
      });
      expect(discover.result.supportedVersions).toContain('2026-07-28');
      expect(discover.result.capabilities.tools).toBeDefined();

      const list = await proxy.request(2, 'tools/list', { _meta: MODERN_META });
      expect(list.result.tools.map((t: { name: string }) => t.name)).toContain(
        'find-contacts'
      );

      const call = await proxy.request(3, 'tools/call', {
        name: 'find-contacts',
        arguments: { query: 'Grace' },
        _meta: MODERN_META,
      });
      expect(call.result._meta.via).toBe('PersonalFLOW');
      expect(call.result.content[0].text).toContain('Grace');
      // stdout carried JSON-RPC only.
      for (const line of proxy.stdout().trim().split('\n')) {
        expect(JSON.parse(line).jsonrpc).toBe('2.0');
      }
    } finally {
      proxy.child.kill();
    }
  }, 60_000);

  it('app down: tools/list still served, a data tool returns LEDGER_NOT_RUNNING', async () => {
    const proxy = rawProxy(bundle, [
      '--descriptor',
      path.join(tmpDir, 'nowhere', 'descriptor.json'),
    ]);
    try {
      await proxy.request(1, 'initialize', {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'e2e', version: '1' },
      });
      proxy.child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`
      );
      const list = await proxy.request(2, 'tools/list', {});
      expect(list.result.tools.length).toBeGreaterThan(1);
      const call = await proxy.request(3, 'tools/call', {
        name: 'find-contacts',
        arguments: { query: 'Ada' },
      });
      expect(readAgentErrorCode(call.result)).toBe('LEDGER_NOT_RUNNING');
      // Story 92.10: the relayable text names what to do.
      expect(refusalMessage(call.result)).toBe(
        PROXY_REFUSAL_MESSAGES.LEDGER_NOT_RUNNING
      );
      expect(call.result._meta).toEqual({ via: 'PersonalFLOW' });
    } finally {
      proxy.child.kill();
    }
  }, 60_000);

  it('Story 70.6: quit → LEDGER_NOT_RUNNING with the proxy still up → relaunch (new key) → the next call succeeds', async () => {
    const proxy = rawProxy(bundle, [
      '--descriptor',
      descriptorPath,
      '--host',
      'claude-code',
    ]);
    const read = (id: number) =>
      proxy.request(id, 'tools/call', {
        name: 'find-contacts',
        arguments: { query: 'Ada' },
        _meta: MODERN_META,
      });
    try {
      expect((await read(1)).result.content[0].text).toContain('Ada');
      const keyBefore = fs.readFileSync(descriptorPath, 'utf8');

      // Quit: the synchronous step first, then the async stop.
      server.beginShutdownSync();
      expect(fs.existsSync(descriptorPath)).toBe(false);
      await server.stop('shutdown');

      const down = await read(2);
      expect(readAgentErrorCode(down.result)).toBe('LEDGER_NOT_RUNNING');
      expect(proxy.child.exitCode).toBeNull();

      server = await startLedger();
      expect(fs.readFileSync(descriptorPath, 'utf8')).not.toBe(keyBefore);
      const back = await read(3);
      expect(back.result.content[0].text).toContain('Ada');
      expect(back.result._meta.via).toBe('PersonalFLOW');
    } finally {
      proxy.child.kill();
    }
  }, 60_000);

  it('Story 92.10: an assistant not granted gets HOST_NOT_ENABLED with the shared text, and a pending row', async () => {
    const proxy = rawProxy(bundle, [
      '--descriptor',
      descriptorPath,
      '--host',
      'codex-cli',
    ]);
    try {
      const call = await proxy.request(1, 'tools/call', {
        name: 'find-contacts',
        arguments: { query: 'Ada' },
        _meta: MODERN_META,
      });
      expect(readAgentErrorCode(call.result)).toBe('HOST_NOT_ENABLED');
      expect(refusalMessage(call.result)).toBe(HOST_NOT_ENABLED_MESSAGE);
      expect(call.result._meta.via).toBe('PersonalFLOW');
      const text = JSON.stringify(call.result);
      for (const name of SEEDED_NAMES) expect(text).not.toContain(name);
      const state = await grantServiceFor(services).loadState('codex-cli');
      expect(state.state).toBe('pending');
    } finally {
      proxy.child.kill();
    }
  }, 60_000);

  it('Story 92.10: with agent access off the assistant gets MCP_DISABLED naming Settings', async () => {
    const proxy = rawProxy(bundle, [
      '--descriptor',
      descriptorPath,
      '--host',
      'claude-code',
    ]);
    try {
      const off = await services.settingsService.setSetting({
        key: 'mcp_enabled',
        value: false,
      });
      expect(off.success).toBe(true);
      const call = await proxy.request(1, 'tools/call', {
        name: 'find-contacts',
        arguments: { query: 'Ada' },
        _meta: MODERN_META,
      });
      expect(readAgentErrorCode(call.result)).toBe('MCP_DISABLED');
      expect(refusalMessage(call.result)).toContain(
        'Settings → Integrations → AI Agent Access'
      );
      const text = JSON.stringify(call.result);
      for (const name of SEEDED_NAMES) expect(text).not.toContain(name);
    } finally {
      proxy.child.kill();
      const on = await services.settingsService.setSetting({
        key: 'mcp_enabled',
        value: true,
      });
      expect(on.success).toBe(true);
    }
  }, 60_000);

  it('Story 92.10: app down, start-personalflow under plain Node answers static text and no seeded data', async () => {
    const proxy = rawProxy(bundle, [
      '--descriptor',
      path.join(tmpDir, 'nowhere', 'descriptor.json'),
    ]);
    try {
      const call = await proxy.request(1, 'tools/call', {
        name: 'start-personalflow',
        arguments: {},
        _meta: MODERN_META,
      });
      expect(readAgentErrorCode(call.result)).toBe('NOT_AVAILABLE_TO_HOSTS');
      expect(refusalMessage(call.result)).toBe(NO_APP_BINARY_MESSAGE);
      const text = JSON.stringify(call.result);
      for (const name of SEEDED_NAMES) expect(text).not.toContain(name);
    } finally {
      proxy.child.kill();
    }
  }, 60_000);

  it('an invalid --host exits 1 with a stderr message', async () => {
    const proxy = rawProxy(bundle, ['--host', 'evil']);
    let stderr = '';
    proxy.child.stderr.on('data', (chunk) => (stderr += chunk));
    const code = await new Promise((resolve) =>
      proxy.child.on('exit', resolve)
    );
    expect(code).toBe(1);
    expect(stderr).toContain('--host');
    expect(proxy.stdout()).toBe('');
  }, 30_000);
});
