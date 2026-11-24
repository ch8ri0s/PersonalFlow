// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 70.2 benchmark (Q4): agent reads over the ledger socket on a
 * 10,000-contact database.
 *
 * - A read (`find-contacts`, `crm-summary`) through the socket finishes in
 *   ≤ 2 s.
 * - Dispatch overhead — per call, the same read over the socket minus the
 *   in-process handler call on the same services — stays ≤ 50 ms at p95.
 *
 * Measured with `LedgerTestClient` against a real `AgentLedgerServer` and the
 * real dispatcher over real services. Story 70.5 adds the proxy end-to-end
 * case: the built stdio proxy bundle, spawned as a child and driven by an MCP
 * client, reads in ≤ 2 s on the same base. Runs only where `PF_AGENT_DISPATCH_PERF` is set: the nightly
 * macOS `agent-dispatch-perf` job (non-gating). Every other run, including
 * `npm run test:perf` and `test:ci:full`, skips it.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('fs');
vi.unmock('node:fs');

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import Database from 'better-sqlite3';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { CoreServiceRegistry } from '../../src/core/composition/CoreServiceRegistry';
import { headlessInit } from '../../src/mcp/headlessInit';
import type { ServiceContainer } from '../../src/mcp/types';
import { AgentLedgerServer } from '../../src/electron/main/agentLedger/agentLedgerServer';
import { resolveLedgerEndpoint } from '../../src/electron/main/agentLedger/endpointPath';
import { createAgentDispatcher } from '../../src/electron/main/agentDispatcher/agentDispatcher';
import { AGENT_TOOL_HANDLERS } from '../../src/mcp/catalog/handlers';
import { createHostGrantGate } from '../../src/electron/main/agentDispatcher/hostGrantGate';
import { createGrantResponseFilter } from '../../src/electron/main/agentDispatcher/dispatcherSeams';
import { createHostGrantSnapshots } from '../../src/electron/main/agentDispatcher/hostGrantSnapshots';
import { grantServiceFor } from '../integration/mcp/legacyHostGrant';
import { testAuditor } from '../unit/electron/main/agentDispatcher/dispatcherTestKit';
import {
  LedgerTestClient,
  readKey,
} from '../unit/electron/main/agentLedger/ledgerTestClient';

const require_ = createRequire(import.meta.url);
const { buildMcpProxy } = require_(
  path.join(__dirname, '../../scripts/build-mcp-proxy.cjs')
);

const CONTACTS = 10_000;
const READ_BUDGET_MS = 2_000;
const OVERHEAD_P95_BUDGET_MS = 50;
const WARMUP = 5;
const SAMPLES = 40;

const ENV_KEYS = [
  'PERSONALFLOW_MCP',
  'DATABASE_ENCRYPTION',
  'PERSONALFLOW_NOTES_DIR',
] as const;

function percentile(sorted: number[], p: number): number {
  const idx = Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

async function migrateAndEnable(dbPath: string): Promise<void> {
  const registry = new CoreServiceRegistry();
  const shared = await registry.bootstrap({ dbPath });
  const enabled = await shared.userSettings.settingsService.setSetting({
    key: 'mcp_enabled',
    value: true,
  });
  expect(enabled.success, enabled.error).toBe(true);
  // Story 71.3: the user enabled this host in the app.
  const host = await grantServiceFor(shared).enableHost('claude-code');
  expect(host.success, host.error).toBe(true);
  await registry.shutdown();
}

function seedContacts(dbPath: string): void {
  const db = new Database(dbPath);
  try {
    const insert = db.prepare(
      `INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at)
       VALUES (?, 'Contact', ?, ?, 1.0, 'seed', 1, ?, ?)`
    );
    const now = new Date('2026-01-01T00:00:00Z').toISOString();
    db.transaction(() => {
      for (let i = 0; i < CONTACTS; i++) {
        insert.run(
          randomUUID(),
          `First${i} Last${i}`,
          JSON.stringify({
            first_name: `First${i}`,
            last_name: `Last${i}`,
            emails: [`person${i}@example.test`],
            tags: [i % 7 === 0 ? 'vip' : 'seed'],
          }),
          now,
          now
        );
      }
    })();
  } finally {
    db.close();
  }
}

describe.skipIf(!process.env.PF_AGENT_DISPATCH_PERF)(
  'Story 70.2 — agent dispatch over the ledger socket (10k contacts)',
  () => {
    let tmpDir: string;
    let services: ServiceContainer;
    let server: AgentLedgerServer;
    let client: LedgerTestClient;
    let bundle: string;
    let descriptorPath: string;
    const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string>> = {};

    beforeAll(async () => {
      for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-dispatch-bench-'));
      const dbPath = path.join(tmpDir, 'bench.db');
      process.env.DATABASE_ENCRYPTION = 'false';
      process.env.PERSONALFLOW_NOTES_DIR = path.join(tmpDir, 'notes');
      delete process.env.PERSONALFLOW_MCP;

      await migrateAndEnable(dbPath);
      seedContacts(dbPath);

      process.env.PERSONALFLOW_MCP = '1';
      vi.spyOn(console, 'error').mockImplementation(() => {});
      services = await headlessInit(dbPath);

      // Wired as installAgentDispatcher wires it (Stories 71.3, 72.4).
      const grants = grantServiceFor(services);
      const snapshots = createHostGrantSnapshots();
      const dispatcher = createAgentDispatcher({
        services,
        gate: createHostGrantGate({
          getSettingsService: () => services.settingsService,
          getGrantService: () => grants,
          snapshots,
        }),
        filter: createGrantResponseFilter({ snapshots, report: () => {} }),
        auditor: testAuditor(services.auditLogService),
      });
      const endpoint = resolveLedgerEndpoint({
        userDataPath: path.join(tmpDir, 'ud'),
      });
      server = new AgentLedgerServer({
        endpoint,
        audit: () => services.auditLogService,
        callHandler: () => dispatcher,
      });
      await server.start();
      descriptorPath = endpoint.descriptorPath;
      bundle = path.join(tmpDir, 'dist-mcp', 'mcp', 'server.js');
      const { violations } = await buildMcpProxy({ outfile: bundle });
      expect(violations).toEqual([]);
      client = await LedgerTestClient.connect(endpoint.socketPath);
      await client.hello(readKey(endpoint.descriptorPath));
    }, 180_000);

    afterAll(async () => {
      client?.close();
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

    async function overSocket(name: string, args: Record<string, unknown>) {
      const start = performance.now();
      const frame = await client.request('call', { name, arguments: args });
      const ms = performance.now() - start;
      expect(frame.result?.isError, JSON.stringify(frame.result)).toBeFalsy();
      return ms;
    }

    it('measures against the full 10k-contact base', async () => {
      const frame = await client.request('call', { name: 'crm-summary' });
      const text = (frame.result?.content as { text: string }[])[0].text;
      expect(JSON.parse(text).total_contacts).toBe(CONTACTS);
    });

    it.each([
      ['find-contacts', { query: 'First42', limit: 20 }],
      ['crm-summary', {}],
    ] as const)('a %s read finishes within 2 s', async (name, args) => {
      const ms = await overSocket(name, { ...args });
      console.info(`[agent-dispatch-bench] ${name} read: ${ms.toFixed(1)} ms`);
      expect(ms).toBeLessThanOrEqual(READ_BUDGET_MS);
    });

    it('adds at most 50 ms p95 over the in-process handler', async () => {
      const args = { query: 'First4242', limit: 20 };
      const inProcess = AGENT_TOOL_HANDLERS['find-contacts'](services);
      const inProcessContext = () => ({
        scope: services.agentReadService.buildScope(),
      });

      for (let i = 0; i < WARMUP; i++) {
        await inProcess(args, inProcessContext());
        await overSocket('find-contacts', args);
      }

      // Paired per-iteration overhead: socket_i − inProcess_i, then its p95.
      const overheads: number[] = [];
      for (let i = 0; i < SAMPLES; i++) {
        const start = performance.now();
        await inProcess(args, inProcessContext());
        const local = performance.now() - start;
        overheads.push((await overSocket('find-contacts', args)) - local);
      }
      overheads.sort((a, b) => a - b);
      const p95 = percentile(overheads, 0.95);
      console.info(
        `[agent-dispatch-bench] dispatch overhead p95 ${p95.toFixed(1)} ms`
      );
      expect(p95).toBeLessThanOrEqual(OVERHEAD_P95_BUDGET_MS);
    }, 120_000);

    it('Story 70.5: a find-contacts read through the stdio proxy finishes within 2 s', async () => {
      const transport = new StdioClientTransport({
        command: process.execPath,
        args: [bundle, '--descriptor', descriptorPath, '--host', 'claude-code'],
        stderr: 'pipe',
      });
      const mcp = new Client({ name: 'bench', version: '1.0.0' });
      try {
        await mcp.connect(transport);
        // Warm the proxy's ledger session once (hello), as a host would.
        await mcp.callTool({ name: 'crm-summary', arguments: {} });
        const start = performance.now();
        const result = await mcp.callTool({
          name: 'find-contacts',
          arguments: { query: 'First42', limit: 20 },
        });
        const ms = performance.now() - start;
        expect(result.isError, JSON.stringify(result)).toBeFalsy();
        console.info(
          `[agent-dispatch-bench] find-contacts through the proxy: ${ms.toFixed(1)} ms`
        );
        expect(ms).toBeLessThanOrEqual(READ_BUDGET_MS);
      } finally {
        await mcp.close();
      }
    }, 120_000);
  }
);
