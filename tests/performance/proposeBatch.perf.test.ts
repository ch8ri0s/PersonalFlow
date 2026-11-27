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
 * The base also holds 3,000 pending and 3,000 dismissed contact suggestions
 * and 3,000 blocklisted addresses, and each batch includes people who are
 * already contacts, already pending, dismissed or blocklisted. The new
 * people share surnames with the seeded contacts, so the 77.2 duplicate
 * scoring recalls and scores real candidates for each of them. Both runs
 * assert lag p95 ≤ 50 ms.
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
/** Existing queue state: pending and dismissed cards, blocklisted addresses. */
const QUEUED = 3_000;
/** Per batch: people who hit each refusal path instead of being proposed. */
const PER_PATH = 10;
/** Contacts that own an address through an Email entity (`already_contact`). */
const OWNED = 100;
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

/** The address contact `i` owns through an Email entity (`i < OWNED`). */
const owned = (i: number) => `owned${i}@corp.test`;
/** Addresses with a pending card, a dismissed card, or on the blocklist. */
const queued = (kind: 'pending' | 'dismissed' | 'blocked', i: number) =>
  `${kind}${i}@queue.test`;

/**
 * 2,000 contacts with varied names and corporate domains, the first 100
 * owning an Email entity; 3,000 pending and 3,000 dismissed contact
 * suggestions (Gmail scan) and 3,000 blocklisted addresses.
 */
function seedBase(dbPath: string): void {
  const db = new Database(dbPath);
  try {
    const insertEntity = db.prepare(
      `INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1.0, 'seed', 1, ?, ?)`
    );
    const insertRelation = db.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at)
       VALUES (?, ?, ?, 'has_email', '{}', 1, ?)`
    );
    const insertSuggestion = db.prepare(
      `INSERT INTO ai_suggestions (id, suggestion_type, payload, confidence, status, source_context, created_at, updated_at)
       VALUES (?, 'contact', ?, 0.6, ?, 'gmail_scan', ?, ?)`
    );
    const insertBlocked = db.prepare(
      `INSERT INTO dismissed_email_blocklist (email, reason, dismissed_by) VALUES (?, 'user_dismissed', 'seed')`
    );
    const now = new Date('2026-01-01T00:00:00Z').toISOString();
    db.transaction(() => {
      for (let i = 0; i < QUEUED; i++) {
        for (const status of ['pending', 'dismissed'] as const) {
          insertSuggestion.run(
            randomUUID(),
            JSON.stringify({ email: queued(status, i) }),
            status,
            now,
            now
          );
        }
        insertBlocked.run(queued('blocked', i));
      }
      for (let i = 0; i < CONTACTS; i++) {
        const first = FIRST[i % FIRST.length];
        const last = surname(i);
        const email = `${first.toLowerCase()}.${last.toLowerCase()}${i}@corp${i % 400}.test`;
        const id = randomUUID();
        insertEntity.run(
          id,
          'Contact',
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
        if (i < OWNED) {
          const emailId = randomUUID();
          insertEntity.run(
            emailId,
            'Email',
            owned(i),
            JSON.stringify({ address: owned(i) }),
            now,
            now
          );
          insertRelation.run(randomUUID(), id, emailId, now);
        }
      }
    })();
  } finally {
    db.close();
  }
}

/**
 * `count` people: {@link PER_PATH} each already a contact, already pending,
 * dismissed and blocklisted, the rest new (sharing the seeded surnames, so
 * duplicate scoring has candidates to score). `offset` keeps two batches on
 * different queued addresses.
 */
function people(count: number, tag: string, offset: number) {
  const refusedPaths = [
    ...Array.from({ length: PER_PATH }, (_, i) => ({
      email: owned(offset + i),
    })),
    ...(['pending', 'dismissed', 'blocked'] as const).flatMap((kind) =>
      Array.from({ length: PER_PATH }, (_, i) => ({
        email: queued(kind, offset + i),
      }))
    ),
  ];
  return [...refusedPaths, ...newPeople(count - refusedPaths.length, tag)];
}

/** New people, sharing the seeded surnames, never a seeded email. */
function newPeople(count: number, tag: string) {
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
    let endpoint: ReturnType<typeof resolveLedgerEndpoint>;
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

    /** Every refusal path answered as expected, everyone else proposed. */
    function expectMix(
      body: { results: unknown[]; counts: Record<string, unknown> },
      size: number
    ): void {
      expect(body.results).toHaveLength(size);
      expect(body.counts).toEqual({
        proposed: size - 4 * PER_PATH,
        refused_by_reason: {
          already_contact: PER_PATH,
          already_pending: PER_PATH,
          dismissed: 2 * PER_PATH,
        },
        errors: 0,
      });
    }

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
      const { body, elapsed, p95, max } = await timedBatch(
        people(BATCH, 'a', 0)
      );
      console.log(
        `[propose-batch-bench] ${BATCH} items in ${elapsed.toFixed(0)} ms; event-loop lag p95 ${p95.toFixed(1)} ms, max ${max.toFixed(1)} ms; counts ${JSON.stringify(body.counts)}`
      );
      expectMix(body, BATCH);
      expect(elapsed).toBeLessThan(BATCH_BUDGET_MS);
      expect(p95).toBeLessThanOrEqual(LAG_P95_BUDGET_MS);
    }, 120_000);

    it(`proposes ${LIMIT_BATCH} people well inside the 30 s proxy timeout`, async () => {
      const { body, elapsed, p95, max } = await timedBatch(
        people(LIMIT_BATCH, 'b', PER_PATH)
      );
      console.log(
        `[propose-batch-bench] ${LIMIT_BATCH} items in ${elapsed.toFixed(0)} ms; event-loop lag p95 ${p95.toFixed(1)} ms, max ${max.toFixed(1)} ms`
      );
      expectMix(body, LIMIT_BATCH);
      expect(p95).toBeLessThanOrEqual(LAG_P95_BUDGET_MS);
      // Well inside: half the proxy's timeout at most.
      expect(elapsed).toBeLessThan(PROXY_TIMEOUT_MS / 2);
    }, 120_000);
  }
);
