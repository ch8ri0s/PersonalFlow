// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 70.4 benchmark: a 60-call mixed burst of agent reads over the ledger
 * socket on a 10,000-contact database keeps the event-loop lag of the
 * process that hosts the ledger, the dispatcher and SQLite at p95 ≤ 50 ms
 * (`monitorEventLoopDelay`), and every call is answered.
 *
 * - The seed varies surnames and email domains, so the duplicate scan sees
 *   many small blocks, as on a real base (the 70.2 benchmark's `Last<i>`
 *   seed would put all 10k contacts in one block, about 50M pairs).
 * - The burst cycles through every read tool the ledger serves, the heavy
 *   ones (`find-duplicates`, `crm-summary`, and `find-path`, an intro-path
 *   search that reads every walkable edge from `from_id`) included. A
 *   served tool without an argument builder here fails the run.
 * - The in-process client keeps at most 32 calls in flight (the queue's
 *   bound) and sends the next one when a reply arrives, so all 60 complete.
 * - `monitorEventLoopDelay` p95 underweights a few long stalls, so the max
 *   is logged too.
 *
 * Runs only where `PF_AGENT_DISPATCH_PERF` is set: the nightly macOS
 * `agent-dispatch-perf` job (non-gating). Every other run skips it.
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
import { MAX_PENDING_AGENT_CALLS } from '../../src/electron/main/agentLedger/agentCallQueue';
import { createAgentDispatcher } from '../../src/electron/main/agentDispatcher/agentDispatcher';
import { servedEntries } from '../../src/electron/main/agentDispatcher/ledgerCatalog';
import { createHostGrantGate } from '../../src/electron/main/agentDispatcher/hostGrantGate';
import { createGrantResponseFilter } from '../../src/electron/main/agentDispatcher/dispatcherSeams';
import { createHostGrantSnapshots } from '../../src/electron/main/agentDispatcher/hostGrantSnapshots';
import { readAgentErrorCode } from '../../src/shared/agentSurface/agentSurfaceTypes';
import { grantServiceFor } from '../integration/mcp/legacyHostGrant';
import { testAuditor } from '../unit/electron/main/agentDispatcher/dispatcherTestKit';
import {
  LedgerTestClient,
  readKey,
  type WireFrame,
} from '../unit/electron/main/agentLedger/ledgerTestClient';

const CONTACTS = 10_000;
const BURST = 60;
const LAG_P95_BUDGET_MS = 50;
const SYLLABLES = [
  'ka',
  'lo',
  'mi',
  'ne',
  'ru',
  'sa',
  'to',
  'vi',
  'ber',
  'dan',
];
const LETTERS = 'bcdfghjklmnprstvwz'.split('');
const FIRST = ['Anna', 'Ben', 'Cara', 'Dev', 'Ela', 'Finn', 'Gia', 'Hugo'];

const ENV_KEYS = [
  'PERSONALFLOW_MCP',
  'DATABASE_ENCRYPTION',
  'PERSONALFLOW_NOTES_DIR',
] as const;

/**
 * A surname from `i`: its first three letters (the scan's name block key)
 * take 324 values, so a name block holds about 30 contacts, as on a real
 * base; a syllable suffix varies the rest.
 */
function surname(i: number): string {
  const first = LETTERS[i % LETTERS.length];
  const third = LETTERS[Math.floor(i / LETTERS.length) % LETTERS.length];
  const suffix = SYLLABLES[Math.floor(i / 324) % SYLLABLES.length];
  return `${first.toUpperCase()}a${third}${suffix}`;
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

/** 10k contacts with varied names and domains; each knows the next three. */
function seedBase(dbPath: string): string[] {
  const ids = Array.from({ length: CONTACTS }, () => randomUUID());
  const db = new Database(dbPath);
  try {
    const insertEntity = db.prepare(
      `INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at)
       VALUES (?, 'Contact', ?, ?, 1.0, 'seed', 1, ?, ?)`
    );
    const insertRelation = db.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at)
       VALUES (?, ?, ?, 'knows', '{}', 1, ?)`
    );
    const now = new Date('2026-01-01T00:00:00Z').toISOString();
    db.transaction(() => {
      ids.forEach((id, i) => {
        const first = FIRST[i % FIRST.length];
        const last = surname(i);
        // About three contacts per email domain block.
        const email = `${first.toLowerCase()}.${last.toLowerCase()}${i}@d${i % 3000}.test`;
        insertEntity.run(
          id,
          `${first} ${last}`,
          JSON.stringify({
            first_name: first,
            last_name: last,
            email,
            emails: [email],
            tags: [i % 7 === 0 ? 'vip' : 'seed'],
          }),
          now,
          now
        );
      });
      ids.forEach((id, i) => {
        for (let step = 1; step <= 3; step++) {
          insertRelation.run(randomUUID(), id, ids[(i + step) % CONTACTS], now);
        }
      });
    })();
  } finally {
    db.close();
  }
  return ids;
}

/** Valid arguments for each served read tool, given two contact ids. */
function argsFor(
  name: string,
  ids: { a: string; b: string; far: string }
): Record<string, unknown> | null {
  switch (name) {
    case 'find-contacts':
      return { query: 'Anna', limit: 20 };
    case 'get-contact':
      return { id: ids.a };
    case 'search-graph':
      return { query: 'Ben Bab', limit: 10 };
    case 'query-entities':
      return { type: 'Contact', name: 'ab', limit: 50 };
    case 'get-relations':
      return { entity_id: ids.a };
    case 'find-path':
      // Story 95.6: from a given contact, so the search runs (no marks here).
      return { from_id: ids.a, to_id: ids.far, max_depth: 4 };
    case 'common-connections':
      return { entity_id_a: ids.a, entity_id_b: ids.b };
    case 'find-duplicates':
      return {};
    case 'crm-summary':
      return {};
    case 'gap-analysis':
      return {};
    case 'get-network':
      return { contact_id: ids.a, depth: 2 };
    default:
      return null;
  }
}

describe.skipIf(!process.env.PF_AGENT_DISPATCH_PERF)(
  'Story 70.4 — a 60-call agent burst never freezes the ledger process (10k contacts)',
  () => {
    let tmpDir: string;
    let services: ServiceContainer;
    let server: AgentLedgerServer;
    let client: LedgerTestClient;
    let ids: string[];
    const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string>> = {};

    beforeAll(async () => {
      for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-burst-bench-'));
      const dbPath = path.join(tmpDir, 'bench.db');
      process.env.DATABASE_ENCRYPTION = 'false';
      process.env.PERSONALFLOW_NOTES_DIR = path.join(tmpDir, 'notes');
      delete process.env.PERSONALFLOW_MCP;

      await migrateAndEnable(dbPath);
      ids = seedBase(dbPath);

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
      const endpoint = resolveLedgerEndpoint({
        userDataPath: path.join(tmpDir, 'ud'),
      });
      server = new AgentLedgerServer({
        endpoint,
        audit: () => services.auditLogService,
        callHandler: () => dispatcher,
      });
      await server.start();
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

    it('answers all 60 mixed reads with event-loop lag p95 ≤ 50 ms', async () => {
      // Reads only: the propose-only tools the ledger also serves (77.1,
      // 77.3) write suggestion rows and have their own benchmark.
      const tools = servedEntries('full')
        .filter((entry) => entry.class === 'read')
        .map((entry) => entry.name);
      const pick = { a: ids[0], b: ids[2], far: ids[9] };
      const missing = tools.filter((name) => argsFor(name, pick) === null);
      expect(missing, 'served tools without an argument builder').toEqual([]);
      for (const heavy of ['find-duplicates', 'crm-summary', 'find-path']) {
        expect(tools).toContain(heavy);
      }

      const calls = Array.from({ length: BURST }, (_, i) => {
        const name = tools[i % tools.length];
        return { name, arguments: argsFor(name, pick)! };
      });

      const histogram = monitorEventLoopDelay({ resolution: 10 });
      histogram.enable();
      const replies: WireFrame[] = [];
      const sentAt: number[] = [];
      const durations = new Map<string, number>();
      const start = performance.now();
      let sent = 0;
      let lastReplyAt = start;
      const sendNext = (): void => {
        sentAt.push(performance.now());
        client.send('call', calls[sent], sent);
        sent += 1;
      };
      // Fill the window, then send one call per reply.
      while (sent < Math.min(MAX_PENDING_AGENT_CALLS, BURST)) sendNext();
      while (replies.length < BURST) {
        const frame = await client.receive(300_000);
        replies.push(frame);
        // One session runs its calls one at a time, so a call's service time
        // starts when it was sent or when the previous reply arrived.
        const name = calls[Number(frame.id)].name;
        const now = performance.now();
        const took = now - Math.max(sentAt[Number(frame.id)], lastReplyAt);
        lastReplyAt = now;
        durations.set(name, Math.max(durations.get(name) ?? 0, took));
        if (sent < BURST) sendNext();
      }
      const elapsed = performance.now() - start;
      histogram.disable();

      const p95 = histogram.percentile(95) / 1e6;
      const max = histogram.max / 1e6;
      console.log(
        `[agent-burst-bench] ${BURST} calls in ${elapsed.toFixed(0)} ms; event-loop lag p95 ${p95.toFixed(1)} ms, max ${max.toFixed(1)} ms`
      );
      console.log(
        `[agent-burst-bench] slowest service time per tool (ms): ${[
          ...durations,
        ]
          .sort((x, y) => y[1] - x[1])
          .map(([name, ms]) => `${name} ${ms.toFixed(0)}`)
          .join(', ')}`
      );

      expect(
        replies.map((frame) => frame.id).sort((x, y) => Number(x) - Number(y))
      ).toEqual(Array.from({ length: BURST }, (_, i) => i));
      for (const frame of replies) {
        expect(frame.error, JSON.stringify(frame.error)).toBeUndefined();
        expect(
          readAgentErrorCode(frame.result),
          `call ${String(frame.id)} (${calls[Number(frame.id)].name})`
        ).toBeNull();
      }
      expect(server.pendingCallCount).toBe(0);
      expect(p95).toBeLessThanOrEqual(LAG_P95_BUDGET_MS);
    }, 600_000);
  }
);
