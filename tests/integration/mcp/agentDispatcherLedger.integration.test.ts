// SPDX-License-Identifier: EUPL-1.2
/**
 * The dispatcher behind a real ledger (Story 70.2): a proxy-shaped client on
 * a real Unix socket runs `hello`, then `catalog` and read `call`s against a
 * seeded SQLite database through real services. A read returns exactly what
 * the in-process handler returns on the same services (FR-1 read).
 *
 * The services come from the real composition root (`headlessInit`, the
 * same pack type the Electron builder produces); nothing here is mocked
 * below the dispatcher except the audit sink, which records.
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
import { CoreServiceRegistry } from '../../../src/core/composition/CoreServiceRegistry';
import { headlessInit } from '../../../src/mcp/headlessInit';
import type { ServiceContainer } from '../../../src/mcp/types';
import { AgentLedgerServer } from '../../../src/electron/main/agentLedger/agentLedgerServer';
import { resolveLedgerEndpoint } from '../../../src/electron/main/agentLedger/endpointPath';
import { createAgentDispatcher } from '../../../src/electron/main/agentDispatcher/agentDispatcher';
import { createHostGrantGate } from '../../../src/electron/main/agentDispatcher/hostGrantGate';
import { createGrantResponseFilter } from '../../../src/electron/main/agentDispatcher/dispatcherSeams';
import { createHostGrantSnapshots } from '../../../src/electron/main/agentDispatcher/hostGrantSnapshots';
import { createAgentRateLimiter } from '../../../src/electron/main/agentDispatcher/agentRateLimiter';
import { applyResponseFilter } from '../../../src/mcp/catalog/responseFilter';
import { DEFAULT_REDACTED_FIELDS } from '../../../src/shared/agentSurface/agentHostGrant';
import type { AgentHostGrantService } from '../../../src/services/kg/privacy/AgentHostGrantService';
import { grantServiceFor } from './legacyHostGrant';
import { createFindContactsHandler } from '../../../src/mcp/plugins/contacts/tools/findContacts';
import { createCrmSummaryHandler } from '../../../src/mcp/plugins/maintenance/tools/crmSummary';
import { readAgentErrorCode } from '../../../src/shared/agentSurface/agentSurfaceTypes';
import {
  LedgerTestClient,
  readKey,
} from '../../unit/electron/main/agentLedger/ledgerTestClient';
import {
  recordingAuditSink,
  testAuditor,
} from '../../unit/electron/main/agentDispatcher/dispatcherTestKit';

/** A new grant's redaction settings (Story 72.4). */
const DEFAULT_SETTINGS = {
  redacted_fields: DEFAULT_REDACTED_FIELDS,
  summaries_only: false,
};

const ENV_KEYS = [
  'PERSONALFLOW_MCP',
  'DATABASE_ENCRYPTION',
  'PERSONALFLOW_NOTES_DIR',
] as const;

async function seed(dbPath: string): Promise<void> {
  const registry = new CoreServiceRegistry();
  const shared = await registry.bootstrap({ dbPath });
  const entities = shared.kgCore.entityService;
  for (const [first, last] of [
    ['Ada', 'Lovelace'],
    ['Grace', 'Hopper'],
    ['Alan', 'Turing'],
  ]) {
    const result = await entities.createEntity({
      type: 'Contact',
      name: `${first} ${last}`,
      data: { first_name: first, last_name: last },
    } as never);
    expect(result.success, result.error).toBe(true);
  }
  const enabled = await shared.userSettings.settingsService.setSetting({
    key: 'mcp_enabled',
    value: true,
  });
  expect(enabled.success, enabled.error).toBe(true);
  // Story 71.3: the user enabled this host in the app.
  const host = await grantServiceFor(shared).enableHost('claude-code');
  expect(host.success, host.error).toBe(true);
  // Story 71.8: a second enabled host, to show one host's limits never
  // touch another's.
  const other = await grantServiceFor(shared).enableHost('codex-cli');
  expect(other.success, other.error).toBe(true);
  await registry.shutdown();
}

describe('agent dispatcher over the ledger socket (seeded DB)', () => {
  let tmpDir: string;
  let services: ServiceContainer;
  let server: AgentLedgerServer;
  let client: LedgerTestClient;
  let audit: ReturnType<typeof recordingAuditSink>;
  let grants: AgentHostGrantService;
  const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string>> = {};

  beforeAll(async () => {
    for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-dispatch-'));
    const dbPath = path.join(tmpDir, 'database.db');
    process.env.DATABASE_ENCRYPTION = 'false';
    process.env.PERSONALFLOW_NOTES_DIR = path.join(tmpDir, 'notes');
    delete process.env.PERSONALFLOW_MCP;
    await seed(dbPath);

    process.env.PERSONALFLOW_MCP = '1';
    vi.spyOn(console, 'error').mockImplementation(() => {});
    services = await headlessInit(dbPath);

    audit = recordingAuditSink();
    grants = grantServiceFor(services);
    // Story 72.4: wired as installAgentDispatcher wires it (shared snapshots).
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
    server = new AgentLedgerServer({
      endpoint,
      audit: () => audit.sink,
      callHandler: () => dispatcher,
    });
    await server.start();
    client = await LedgerTestClient.connect(endpoint.socketPath);
    await client.hello(readKey(endpoint.descriptorPath));
  }, 60_000);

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

  it('lists the served read tools in catalog', async () => {
    const frame = await client.request('catalog');
    const names = (frame.result?.tools as { name: string }[]).map(
      (t) => t.name
    );
    expect(names).toContain('find-contacts');
    expect(names).toContain('crm-summary');
    expect(names).not.toContain('add-contact');
  });

  it('a read call returns live data, the same as the in-process handler', async () => {
    const frame = await client.request('call', {
      name: 'find-contacts',
      arguments: { query: 'Ada' },
    });
    const inProcess = await createFindContactsHandler(services)(
      { query: 'Ada' },
      { scope: services.agentReadService.buildScope() }
    );
    // Story 72.4: the enabled host's default grant filters the payload, and
    // the `_meta` marker survives the ledger hop.
    expect(frame.result).toEqual(
      applyResponseFilter(
        { name: 'find-contacts' },
        inProcess,
        DEFAULT_SETTINGS
      )
    );
    expect(frame.result?._meta).toEqual({ via: 'PersonalFLOW' });
    const body = JSON.parse(
      (frame.result?.content as { text: string }[])[0].text
    );
    expect(
      body.contacts.map((c: { first_name: string }) => c.first_name)
    ).toContain('Ada');

    const entry = audit.records.at(-1)!;
    expect(entry.meta).toMatchObject({
      action: 'agent_call',
      tool: 'find-contacts',
      outcome: 'succeeded',
      reason: null,
      host_id: 'claude-code',
      profile: 'full',
    });
    // The entities the agent saw, by id: the same ids the payload carried.
    const shown = body.contacts.map((c: { id: string }) => c.id);
    expect(shown.length).toBeGreaterThan(0);
    expect(entry.meta.entity_ids_returned).toEqual(shown);
    expect(entry.meta.params_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(entry.raw).not.toContain('Ada');
  });

  it('crm-summary runs its counts through the service, not raw SQL in the tool', async () => {
    const frame = await client.request('call', { name: 'crm-summary' });
    const inProcess = await createCrmSummaryHandler(services)(
      {},
      { scope: services.agentReadService.buildScope() }
    );
    expect(frame.result).toEqual(
      applyResponseFilter({ name: 'crm-summary' }, inProcess, DEFAULT_SETTINGS)
    );
    const body = JSON.parse(
      (frame.result?.content as { text: string }[])[0].text
    );
    expect(body.total_contacts).toBe(3);
    expect(body.orphan_contacts).toBe(3);
  });

  it('refuses a write-class tool and keeps the connection open', async () => {
    const frame = await client.request('call', {
      name: 'add-contact',
      arguments: { first_name: 'Mallory' },
    });
    expect(readAgentErrorCode(frame.result)).toBe('NOT_AVAILABLE_TO_HOSTS');
    const again = await client.request('call', { name: 'crm-summary' });
    expect(again.result?.isError).toBeUndefined();
  });

  it('turning mcp_enabled off refuses the next call on the open session', async () => {
    await services.settingsService.setSetting({
      key: 'mcp_enabled',
      value: false,
    });
    try {
      const frame = await client.request('call', {
        name: 'find-contacts',
        arguments: { query: 'Ada' },
      });
      expect(readAgentErrorCode(frame.result)).toBe('MCP_DISABLED');
      expect(client.closed).toBe(false);
    } finally {
      await services.settingsService.setSetting({
        key: 'mcp_enabled',
        value: true,
      });
    }
  });

  it('Story 71.3: a tool turned off, then the host revoked, apply to the next call without a restart', async () => {
    const call = () =>
      client.request('call', {
        name: 'find-contacts',
        arguments: { query: 'Ada' },
      });
    expect((await call()).result?.isError).toBeUndefined();

    const off = await grants.updateGrant({
      host_id: 'claude-code',
      tool_modes: [{ tool: 'find-contacts', mode: 'off' }],
    });
    expect(off.success, off.error).toBe(true);
    expect(readAgentErrorCode((await call()).result)).toBe('TOOL_OFF');
    await grants.updateGrant({
      host_id: 'claude-code',
      tool_modes: [{ tool: 'find-contacts', mode: 'on' }],
    });
    expect((await call()).result?.isError).toBeUndefined();

    await grants.revokeHost('claude-code');
    try {
      expect(readAgentErrorCode((await call()).result)).toBe('CONSENT_REVOKED');
      expect(audit.records.at(-1)!.meta).toMatchObject({
        outcome: 'refused',
        reason: 'CONSENT_REVOKED',
        host_id: 'claude-code',
      });
      expect(client.closed).toBe(false);
    } finally {
      await grants.enableHost('claude-code');
    }
    expect((await call()).result?.isError).toBeUndefined();
  });
  /**
   * Story 71.8: the real per-host limiter behind its own ledger on the same
   * seeded services. The clock is injected; the entity ceiling is lowered to
   * the seeded graph's three contacts so a real payload can reach it.
   */
  describe('per-host limits through the ledger (Story 71.8)', () => {
    let limitServer: AgentLedgerServer;
    let limitAudit: ReturnType<typeof recordingAuditSink>;
    let socketPath: string;
    let key: Buffer;
    let clock: number;
    const open: LedgerTestClient[] = [];

    async function connect(host: string): Promise<LedgerTestClient> {
      const next = await LedgerTestClient.connect(socketPath);
      open.push(next);
      await next.hello(key, { host });
      return next;
    }

    beforeAll(async () => {
      clock = 1_000_000;
      limitAudit = recordingAuditSink();
      const snapshots = createHostGrantSnapshots();
      const dispatcher = createAgentDispatcher({
        services: { ...services, auditLogService: limitAudit.sink },
        limiter: createAgentRateLimiter({
          now: () => clock,
          limits: { max_distinct_entities: 3 },
        }),
        gate: createHostGrantGate({
          getSettingsService: () => services.settingsService,
          getGrantService: () => grants,
          snapshots,
        }),
        filter: createGrantResponseFilter({ snapshots, report: () => {} }),
        auditor: testAuditor(limitAudit.sink),
      });
      const endpoint = resolveLedgerEndpoint({
        userDataPath: path.join(tmpDir, 'ud-limits'),
      });
      limitServer = new AgentLedgerServer({
        endpoint,
        audit: () => limitAudit.sink,
        callHandler: () => dispatcher,
      });
      await limitServer.start();
      socketPath = endpoint.socketPath;
      key = readKey(endpoint.descriptorPath);
    });

    afterAll(async () => {
      for (const c of open) c.close();
      await limitServer?.stop();
    });

    const refusedRows = (reason: string) =>
      limitAudit.records.filter(
        (r) => r.meta.outcome === 'refused' && r.meta.reason === reason
      );

    it('a host flooding reads is refused after 60 in a minute with a retry hint; one RATE_LIMITED row; another host still runs; a reconnect resets nothing', async () => {
      const flooding = await connect('claude-code');
      // Matches nothing, so no entity ids count towards the lowered ceiling.
      const NOBODY = {
        name: 'find-contacts',
        arguments: { query: 'zz-nobody-zz' },
      };
      const summary = () => flooding.request('call', NOBODY);
      for (let i = 0; i < 60; i += 1) {
        expect((await summary()).result?.isError).toBeUndefined();
      }
      for (let i = 0; i < 3; i += 1) {
        const refused = (await summary()).result;
        expect(readAgentErrorCode(refused)).toBe('RATE_LIMITED');
        const body = JSON.parse(
          (refused?.content as { text: string }[])[0].text
        );
        expect(body.error.retry_after_ms).toBe(60_000);
      }
      expect(refusedRows('RATE_LIMITED')).toHaveLength(1);
      expect(refusedRows('RATE_LIMITED')[0].meta).toMatchObject({
        host_id: 'claude-code',
        tool: 'find-contacts',
      });

      const other = await connect('codex-cli');
      expect(
        (await other.request('call', NOBODY)).result?.isError
      ).toBeUndefined();

      // Reconnect: a new proxy connection is a new session of the same host.
      flooding.close();
      const again = await connect('claude-code');
      expect(
        readAgentErrorCode((await again.request('call', NOBODY)).result)
      ).toBe('RATE_LIMITED');
      expect(refusedRows('RATE_LIMITED')).toHaveLength(1);

      // The window frees a minute after the oldest counted call.
      clock += 60_000;
      expect(
        (await again.request('call', NOBODY)).result?.isError
      ).toBeUndefined();
    });

    it('a host that pulled the entity ceiling is still refused session_ceiling after it reconnects', async () => {
      clock += 60_000;
      const reader = await connect('codex-cli');
      // The crossing call completes: the three seeded contacts come back.
      const crossing = await reader.request('call', {
        name: 'find-contacts',
        arguments: { query: '' },
      });
      expect(crossing.result?.isError).toBeUndefined();
      const succeeded = limitAudit.records.at(-1)!;
      expect(succeeded.meta.outcome).toBe('succeeded');
      expect(
        (succeeded.meta.entity_ids_returned as string[]).length
      ).toBeGreaterThanOrEqual(3);

      reader.close();
      const back = await connect('codex-cli');
      const refused = await back.request('call', { name: 'crm-summary' });
      expect(readAgentErrorCode(refused.result)).toBe('RATE_LIMITED');
      expect(limitAudit.records.at(-1)!.meta).toMatchObject({
        host_id: 'codex-cli',
        outcome: 'refused',
        reason: 'session_ceiling',
      });
      expect(back.closed).toBe(false);
    });
  });
});
