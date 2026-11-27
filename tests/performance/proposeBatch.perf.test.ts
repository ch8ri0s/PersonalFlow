// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.3 benchmark: `propose-batch` over the ledger socket on a
 * 2,000-contact database.
 *
 * - 200 new people complete in under 5 s, and the event-loop lag of the
 *   process that hosts the ledger, the dispatcher and SQLite stays within the
 *   Story 70.4 budget (`monitorEventLoopDelay` p95 ≤ 50 ms): the batch runs
 *   its items one after another and yields between them.
 * - 500 people (the limit) finish well inside the proxy's 30 s call timeout.
 *
 * The proposed people share surnames with the seeded contacts, so the 77.2
 * duplicate scoring recalls and scores real candidates for each of them.
 *
 * Runs only where `PF_AGENT_DISPATCH_PERF` is set: the nightly macOS
 * `agent-dispatch-perf` job (non-gating), as the other agent benchmarks.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('fs');
vi.unmock('node:fs');

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import Database from 'better-sqlite3';
import { CoreServiceRegistry } from '../../src/core/composition/CoreServiceRegistry';
import { headlessInit } from '../../src/mcp/headlessInit';
import type { ServiceContainer } from '../../src/mcp/types';
import { AgentLedgerServer } from '../../src/electron/main/agentLedger/agentLedgerServer';
import { resolveLedgerEndpoint } from '../../src/electron/main/agentLedger/endpointPath';
import { createAgentDispatcher } from '../../src/electron/main/agentDispatcher/agentDispatcher';
import { createHostGrantGate } from '../../src/electron/main/agentDispatcher/hostGrantGate';
import { createGrantResponseFilter } from '../../src/electron/main/agentDispatcher/dispatcherSeams';
import { createHostGrantSnapshots } from '../../src/electron/main/agentDispatcher/hostGrantSnapshots';
import { readAgentErrorCode } from '../../src/shared/agentSurface/agentSurfaceTypes';
import { grantServiceFor } from '../integration/mcp/legacyHostGrant';
import { testAuditor } from '../unit/electron/main/agentDispatcher/dispatcherTestKit';
import {
  LedgerTestClient,
  readKey,
} from '../unit/electron/main/agentLedger/ledgerTestClient';

const CONTACTS = 2_000;
const BATCH = 200;
const BATCH_BUDGET_MS = 5_000;
const LIMIT_BATCH = 500;
const PROXY_TIMEOUT_MS = 30_000;
const LAG_P95_BUDGET_MS = 50;
const FIRST = ['Anna', 'Ben', 'Cara', 'Dev', 'Ela', 'Finn', 'Gia', 'Hugo'];
const LETTERS = 'bcdfghjklmnprstvwz'.split('');

const ENV_KEYS = [
  'PERSONALFLOW_MCP',
  'DATABASE_ENCRYPTION',
  'PERSONALFLOW_NOTES_DIR',
] as const;

/** A surname from `i`: 324 values, so a surname holds about 6 contacts. */
function surname(i: number): string {
  const first = LETTERS[i % LETTERS.length];
  const third = LETTERS[Math.floor(i / LETTERS.length) % LETTERS.length];
  return `${first.toUpperCase()}a${third}son`;
}

async function migrateAndEnable(dbPath: string): Promise<void> {
  const registry = new CoreServiceRegistry();
  const shared = await registry.bootstrap({ dbPath });
  const enabled = await shared.userSettings.settingsService.setSetting({
    key: 'mcp_enabled',
    value: true,
  });
  expect(enabled.success, enabled.error).toBe(true);
  const host = await grantServiceFor(shared).enableHost('claude-code');
  expect(host.success, host.error).toBe(true);
  await registry.shutdown();
}

/** 2,000 contacts with varied names and corporate domains. */
function seedBase(dbPath: string): void {
  const db = new Database(dbPath);
  try {
    const insertEntity = db.prepare(
      `INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at)
       VALUES (?, 'Contact', ?, ?, 1.0, 'seed', 1, ?, ?)`
    );
    const now = new Date('2026-01-01T00:00:00Z').toISOString();
    db.transaction(() => {
      for (let i = 0; i < CONTACTS; i++) {
        const first = FIRST[i % FIRST.length];
        const last = surname(i);
        const email = `${first.toLowerCase()}.${last.toLowerCase()}${i}@corp${i % 400}.test`;
        insertEntity.run(
          randomUUID(),
          `${first} ${last}`,
          JSON.stringify({
            first_name: first,
            last_name: last,
            email,
            emails: [email],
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

/** `count` new people, sharing the seeded surnames, never a seeded email. */
function people(count: number, tag: string) {
  return Array.from({ length: count }, (_, i) => {
    const first = FIRST[(i + 3) % FIRST.length];
    const last = surname(i * 7);
    return {
      email: `${first.toLowerCase()}.${last.toLowerCase()}.${tag}${i}@new${i % 50}.test`,
      name: `${first} ${last}`,
      // A two-way correspondent: send-only addresses are filtered as noise.
      received_count: 2,
      sent_count: 1,
    };
  });
}

describe.skipIf(!process.env.PF_AGENT_DISPATCH_PERF)(
  'Story 77.3 — propose-batch on a 2,000-contact database',
  () => {
    let tmpDir: string;
    let services: ServiceContainer;
    let server: AgentLedgerServer;
    let endpoint: { socketPath: string; descriptorPath: string };
    const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string>> = {};

    beforeAll(async () => {
      for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-batch-bench-'));
      const dbPath = path.join(tmpDir, 'bench.db');
      process.env.DATABASE_ENCRYPTION = 'false';
      process.env.PERSONALFLOW_NOTES_DIR = path.join(tmpDir, 'notes');
      delete process.env.PERSONALFLOW_MCP;

      await migrateAndEnable(dbPath);
      seedBase(dbPath);

      process.env.PERSONALFLOW_MCP = '1';
      vi.spyOn(console, 'error').mockImplementation(() => {});
      services = await headlessInit(dbPath);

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
      endpoint = resolveLedgerEndpoint({
        userDataPath: path.join(tmpDir, 'ud'),
      });
      server = new AgentLedgerServer({
        endpoint,
        audit: () => services.auditLogService,
        callHandler: () => dispatcher,
      });
      await server.start();
    }, 180_000);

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

    /** One batch on a fresh ledger session (each session has its own cap). */
    async function timedBatch(items: ReturnType<typeof people>) {
      const client = await LedgerTestClient.connect(endpoint.socketPath);
      try {
        await client.hello(readKey(endpoint.descriptorPath));
        const histogram = monitorEventLoopDelay({ resolution: 10 });
        histogram.enable();
        const start = performance.now();
        client.send('call', { name: 'propose-batch', arguments: { items } });
        const frame = await client.receive(PROXY_TIMEOUT_MS * 2);
        const elapsed = performance.now() - start;
        histogram.disable();
        expect(frame.error, JSON.stringify(frame.error)).toBeUndefined();
        expect(readAgentErrorCode(frame.result)).toBeNull();
        const body = JSON.parse(
          (frame.result?.content as { text: string }[])[0].text
        );
        return {
          body,
          elapsed,
          p95: histogram.percentile(95) / 1e6,
          max: histogram.max / 1e6,
        };
      } finally {
        client.close();
      }
    }

    it(`proposes ${BATCH} new people in under 5 s with event-loop lag p95 ≤ 50 ms`, async () => {
      const { body, elapsed, p95, max } = await timedBatch(people(BATCH, 'a'));
      console.log(
        `[propose-batch-bench] ${BATCH} items in ${elapsed.toFixed(0)} ms; event-loop lag p95 ${p95.toFixed(1)} ms, max ${max.toFixed(1)} ms; counts ${JSON.stringify(body.counts)}`
      );
      expect(body.results).toHaveLength(BATCH);
      expect(body.counts.proposed).toBe(BATCH);
      expect(elapsed).toBeLessThan(BATCH_BUDGET_MS);
      expect(p95).toBeLessThanOrEqual(LAG_P95_BUDGET_MS);
    }, 120_000);

    it(`proposes ${LIMIT_BATCH} people well inside the 30 s proxy timeout`, async () => {
      const { body, elapsed, p95, max } = await timedBatch(
        people(LIMIT_BATCH, 'b')
      );
      console.log(
        `[propose-batch-bench] ${LIMIT_BATCH} items in ${elapsed.toFixed(0)} ms; event-loop lag p95 ${p95.toFixed(1)} ms, max ${max.toFixed(1)} ms`
      );
      expect(body.results).toHaveLength(LIMIT_BATCH);
      expect(body.counts.proposed).toBe(LIMIT_BATCH);
      // Well inside: half the proxy's timeout at most.
      expect(elapsed).toBeLessThan(PROXY_TIMEOUT_MS / 2);
    }, 120_000);
  }
);
