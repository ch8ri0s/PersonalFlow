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
import { SuggestionApprovalService } from '../../../src/services/kg/workflows/SuggestionApprovalService';
import { TagNormalizationService } from '../../../src/services/kg/workflows/TagNormalizationService';
import { KgContactEmailResolver } from '../../../src/services/kg/workflows/email-metadata/KgEmailMetadataAdapters';
import { AISuggestionRepository } from '../../../src/repositories/AISuggestionRepository';
import type { GraphChange } from '../../../src/services/kg/graphChange/GraphChangePort';
import { AGENT_PENDING_CAP } from '../../../src/shared/agentSurface/agentProposal';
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

/** Story 77.2: ids of the near-duplicate fixtures the seed creates. */
const seeded = { john: '', mary: '', brown: '', parker: '', taylor: '' };

async function seed(dbPath: string): Promise<void> {
  const registry = new CoreServiceRegistry();
  const shared = await registry.bootstrap({ dbPath });
  const entities = shared.kgCore.entityService;
  // Story 77.2: a visible near-duplicate target and a Sensitive one.
  for (const [key, first, last, company] of [
    ['john', 'John', 'Smith', 'Initrode'],
    ['mary', 'Mary', 'Jones', 'Vandelay'],
  ] as const) {
    const created = await entities.createEntity({
      type: 'Contact',
      name: `${first} ${last}`,
      data: { first_name: first, last_name: last, company },
    } as never);
    expect(created.success, created.error).toBe(true);
    seeded[key] = (created as any).data.id;
  }
  shared.infrastructure.repositoryManager
    .getEntitySensitivityRepository()
    .mark(seeded.mary, new Date().toISOString());
  // Widened recall (renegotiated 2026-11-27): John Brown works at Globex
  // (globex.example) through a current works_at; Peter Parker has no company.
  // John Taylor carries `properties.email`, as a contact born from an
  // approved suggestion does.
  for (const [key, first, last, extra] of [
    ['brown', 'John', 'Brown', {}],
    ['parker', 'Peter', 'Parker', {}],
    ['taylor', 'John', 'Taylor', { email: 'john.taylor@old.example' }],
  ] as const) {
    const created = await entities.createEntity({
      type: 'Contact',
      name: `${first} ${last}`,
      data: { first_name: first, last_name: last, ...extra },
    } as never);
    expect(created.success, created.error).toBe(true);
    seeded[key] = (created as any).data.id;
  }
  const globex = await entities.createEntity({
    type: 'Company',
    name: 'Globex',
    data: { name: 'Globex', domain: 'globex.example' },
  } as never);
  expect(globex.success, globex.error).toBe(true);
  const worksAt = await shared.kgCore.relationshipService.createRelation({
    from: seeded.brown,
    to: (globex as any).data.id,
    type: 'works_at',
    properties: { is_current: true },
  });
  expect(worksAt.success, worksAt.error).toBe(true);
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
  let endpointPaths: { socketPath: string; descriptorPath: string };
  /** Story 77.1: the suggestion repository the dispatcher writes through. */
  let suggestions: AISuggestionRepository;
  const changes: GraphChange[] = [];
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
    // Story 77.1: the same table, announcing through a recording port (the
    // Electron tree wires the live graph-change port here).
    suggestions = new AISuggestionRepository(
      (services.aiSuggestionRepository as any).db,
      { graphChangePort: { emit: (change) => changes.push(change) } as any }
    );
    const dispatcher = createAgentDispatcher({
      services: {
        ...services,
        auditLogService: audit.sink,
        aiSuggestionRepository: suggestions,
      },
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
    endpointPaths = endpoint;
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
    // Story 77.4: add-contact is served (it proposes); update-contact is not.
    expect(names).toContain('add-contact');
    expect(names).not.toContain('update-contact');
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
    // Three seeded people plus Story 77.2's visible John Smith, John Brown,
    // Peter Parker and John Taylor; the Sensitive Mary Jones is not counted. John Brown
    // works at Globex, so he is no orphan.
    expect(body.total_contacts).toBe(7);
    expect(body.orphan_contacts).toBe(6);
  });

  it('refuses a write-class tool and keeps the connection open', async () => {
    const frame = await client.request('call', {
      name: 'update-contact',
      arguments: { id: seeded.john, job_title: 'Mallory' },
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

  // ── Story 77.1: propose-contact through the ledger ─────────────────────────

  function bodyOf(frame: { result?: Record<string, unknown> }) {
    return JSON.parse((frame.result?.content as { text: string }[])[0].text);
  }

  it('lists propose-contact in catalog, but no write tool', async () => {
    const frame = await client.request('catalog');
    const names = (frame.result?.tools as { name: string }[]).map(
      (t) => t.name
    );
    expect(names).toContain('propose-contact');
    expect(names).not.toContain('update-contact');
  });

  it('files a proposal under agent:<host_id> with provenance, the fixed confidence, and a live change', async () => {
    changes.length = 0;
    const frame = await client.request('call', {
      name: 'propose-contact',
      arguments: {
        email: 'Linus@Kernel.example',
        name: 'Linus Torvalds',
        received_count: 3,
        origin: 'user_request',
      },
    });
    expect(frame.result?.isError).toBeUndefined();
    const body = bodyOf(frame);
    expect(body).toMatchObject({
      result: 'proposed',
      legacy_status: 'proposed',
    });

    const row = await suggestions.findByIdAsEntity(body.suggestion_id);
    expect(row).not.toBeNull();
    expect(row!.sourceContext).toBe('agent:claude-code');
    expect(row!.confidence).toBe(0.5);
    const entry = audit.records.at(-1)!;
    expect((row!.payload as any).provenance).toEqual({
      host_id: 'claude-code',
      session_id: entry.meta.session_id,
      tool: 'propose-contact',
      origin: 'user_request',
      at: entry.meta.at,
    });
    expect(typeof (row!.payload as any).agent_confidence).toBe('number');
    expect(entry.meta).toMatchObject({
      tool: 'propose-contact',
      outcome: 'succeeded',
      reason: null,
      entity_ids_returned: [],
    });
    // An open Inbox refetches on this change (Epic 80).
    expect(changes).toContainEqual({
      entity_type: 'suggestion',
      operation: 'created',
      entity_ids: [body.suggestion_id],
    });
  });

  // ── Story 77.2: a proposed person who may already be a contact ───────────

  // The recall step (DuplicateSearchService.findDuplicates) finds a name
  // candidate by `name LIKE '%First Last%'`, so the fixture is the same
  // person under a new address, the case the story is about.
  it('flags a near-duplicate possible_duplicate_of the existing contact id, never its name', async () => {
    const frame = await client.request('call', {
      name: 'propose-contact',
      arguments: {
        email: 'jsmith@other.example',
        name: 'John Smith',
        company_name: 'Initrode',
      },
    });
    const body = bodyOf(frame);
    expect(body).toMatchObject({
      result: 'proposed',
      possible_duplicate_of: seeded.john,
    });
    const row = await suggestions.findByIdAsEntity(body.suggestion_id);
    const payload = row!.payload as Record<string, unknown>;
    expect(payload.possible_duplicate_of).toBe(seeded.john);
    expect(payload.company).toMatchObject({ company_name: 'Initrode' });
    expect(payload).not.toHaveProperty('existing_name');
    // The returned id is audited and listed like any returned entity.
    expect(body.entity_refs).toContainEqual({
      id: seeded.john,
      type: 'Contact',
    });
    expect(audit.records.at(-1)!.meta.entity_ids_returned).toEqual([
      seeded.john,
    ]);
  });

  it('matrix: near-duplicate, same company — "Jon Brown" at globex.example flags John Brown', async () => {
    const frame = await client.request('call', {
      name: 'propose-contact',
      arguments: { email: 'jon@globex.example', name: 'Jon Brown' },
    });
    expect(bodyOf(frame)).toMatchObject({
      result: 'proposed',
      possible_duplicate_of: seeded.brown,
    });
  });

  it('matrix: same name, new address — "Peter Parker" at a new address flags the existing one', async () => {
    const frame = await client.request('call', {
      name: 'propose-contact',
      arguments: { email: 'peter@new.example', name: 'Peter Parker' },
    });
    expect(bodyOf(frame)).toMatchObject({
      result: 'proposed',
      possible_duplicate_of: seeded.parker,
    });
  });

  it('matrix: variant, no shared company — "Jon Taylor" on gmail is not flagged', async () => {
    const frame = await client.request('call', {
      name: 'propose-contact',
      arguments: { email: 'jon.taylor@gmail.com', name: 'Jon Taylor' },
    });
    const body = bodyOf(frame);
    expect(body.result).toBe('proposed');
    expect(body).not.toHaveProperty('possible_duplicate_of');
  });

  it('never flags or names a Sensitive best match', async () => {
    const frame = await client.request('call', {
      name: 'propose-contact',
      arguments: {
        email: 'mjones@other.example',
        name: 'Mary Jones',
        company_name: 'Vandelay',
      },
    });
    const body = bodyOf(frame);
    expect(body.result).toBe('proposed');
    expect(body).not.toHaveProperty('possible_duplicate_of');
    const row = await suggestions.findByIdAsEntity(body.suggestion_id);
    expect(row!.payload).not.toHaveProperty('possible_duplicate_of');
    expect(JSON.stringify(frame)).not.toContain(seeded.mary);
  });

  it('stores an unknown origin as pasted_content', async () => {
    const frame = await client.request('call', {
      name: 'propose-contact',
      arguments: { email: 'ken@unix.example', origin: 'foo' },
    });
    const body = bodyOf(frame);
    const row = await suggestions.findByIdAsEntity(body.suggestion_id);
    expect((row!.payload as any).provenance.origin).toBe('pasted_content');
  });

  it('refuses an address that is already pending', async () => {
    const frame = await client.request('call', {
      name: 'propose-contact',
      arguments: { email: 'linus@kernel.example' },
    });
    expect(bodyOf(frame)).toMatchObject({
      result: 'refused',
      reason: 'already_pending',
      legacy_status: 'already_pending_or_dismissed',
    });
  });

  // ── Story 77.4: add-contact proposes through the ledger ───────────────────

  function contactsNamed(first: string, last: string): number {
    return (
      services.db.prepare(
        `SELECT COUNT(*) AS n FROM entities
         WHERE type = 'Contact' AND is_current = 1
           AND json_extract(properties, '$.first_name') = ?
           AND json_extract(properties, '$.last_name') = ?`
      ) as { get: (...p: unknown[]) => { n: number } }
    ).get(first, last).n;
  }

  it('add-contact: proposes a new person with provenance, creates nothing; approving creates every field', async () => {
    changes.length = 0;
    const frame = await client.request('call', {
      name: 'add-contact',
      arguments: {
        first_name: 'Margaret',
        last_name: 'Hamilton',
        emails: ['margaret@apollo.example', 'mh@home.example'],
        phones: ['+1 617 555 0101'],
        job_title: 'Director',
        tags: ['apollo'],
        note: 'Wrote the onboard flight software.',
        how_we_met: 'MIT reunion',
      },
    });
    expect(frame.result?.isError).toBeUndefined();
    const body = bodyOf(frame);
    expect(body).toMatchObject({ result: 'proposed' });
    expect(typeof body.suggestion_id).toBe('string');
    expect(contactsNamed('Margaret', 'Hamilton')).toBe(0);

    const row = await suggestions.findByIdAsEntity(body.suggestion_id);
    expect(row!.sourceContext).toBe('agent:claude-code');
    expect(row!.suggestionType).toBe('contact');
    const entry = audit.records.at(-1)!;
    expect(row!.payload).toMatchObject({
      email: 'margaret@apollo.example',
      emails: ['margaret@apollo.example', 'mh@home.example'],
      phones: ['+1 617 555 0101'],
      note: 'Wrote the onboard flight software.',
      how_we_met: 'MIT reunion',
      provenance: {
        host_id: 'claude-code',
        session_id: entry.meta.session_id,
        tool: 'add-contact',
        origin: 'pasted_content',
      },
    });
    expect(entry.meta).toMatchObject({
      tool: 'add-contact',
      outcome: 'succeeded',
    });
    expect(changes).toContainEqual({
      entity_type: 'suggestion',
      operation: 'created',
      entity_ids: [body.suggestion_id],
    });

    // The user approves it in the Inbox.
    const approval = new SuggestionApprovalService(services.db, {
      entityService: services.entityService as never,
      relationshipService: services.relationshipService as never,
      tagNormalizer: new TagNormalizationService(
        services.db,
        services.entityService as never,
        services.relationshipService as never
      ),
      noteWriter: services.contactWorkflowService as never,
      emailOwnership: {
        resolveContactIdByEmail: (address: string) =>
          new KgContactEmailResolver(
            services.searchService as never,
            services.relationshipService as never
          ).resolveContactIdByEmail(address),
        findByEmail: (address: string) =>
          services.searchService.findByEmail(address) as never,
      },
    });
    const approved = await approval.approveSuggestion(
      body.suggestion_id,
      'user-1'
    );
    expect(approved.error).toBeUndefined();
    expect(contactsNamed('Margaret', 'Hamilton')).toBe(1);
    const contactId = approved.data!.entity!.id;
    const linked = (
      services.db.prepare(
        `SELECT r.relation_type AS type, e.properties AS props
         FROM relations r JOIN entities e ON e.id = r.to_entity_id
         WHERE r.from_entity_id = ? AND r.is_current = 1`
      ) as { all: (...p: unknown[]) => Array<{ type: string; props: string }> }
    ).all(contactId);
    const ofType = (type: string) =>
      linked.filter((l) => l.type === type).map((l) => JSON.parse(l.props));
    expect(
      ofType('has_email')
        .map((p) => p.address)
        .sort()
    ).toEqual(['margaret@apollo.example', 'mh@home.example']);
    expect(ofType('has_phone')).toHaveLength(1);
    expect(ofType('tagged_with')).toHaveLength(1);
    expect(ofType('has_note')).toHaveLength(1);
  });

  it('add-contact: an email that belongs to a visible contact is refused already_contact with its id', async () => {
    const frances = await contactOwning(
      'Frances',
      'Allen',
      'frances@ibm.example'
    );
    for (const duplicate_handling of ['check', 'create_anyway']) {
      const frame = await client.request('call', {
        name: 'add-contact',
        arguments: {
          first_name: 'Frances',
          last_name: 'Allen',
          emails: ['Frances@IBM.example'],
          duplicate_handling,
        },
      });
      expect(bodyOf(frame)).toMatchObject({
        result: 'refused',
        reason: 'already_contact',
        contact: { id: frances },
      });
    }
    expect(contactsNamed('Frances', 'Allen')).toBe(1);
    expect(audit.records.at(-1)!.meta.entity_ids_returned).toEqual([frances]);
  });

  it('add-contact: without an email, the duplicate check runs by name and company', async () => {
    const frame = await client.request('call', {
      name: 'add-contact',
      // "Jon Brown" is already pending from propose-contact above; the
      // email-less name check would answer already_pending for him.
      arguments: { first_name: 'John', last_name: 'Brown', company: 'Globex' },
    });
    const body = bodyOf(frame);
    expect(body).toMatchObject({
      result: 'proposed',
      possible_duplicate_of: seeded.brown,
    });
    const row = await suggestions.findByIdAsEntity(body.suggestion_id);
    expect(row!.payload).not.toHaveProperty('email');
  });

  it('add-contact: "Jon Brown" at Globex is proposed flagged possible_duplicate_of John Brown', async () => {
    const frame = await client.request('call', {
      name: 'add-contact',
      arguments: {
        first_name: 'Jon',
        last_name: 'Brown',
        emails: ['jon.brown@globex.example'],
        company: 'Globex',
      },
    });
    expect(bodyOf(frame)).toMatchObject({
      result: 'proposed',
      possible_duplicate_of: seeded.brown,
    });
  });

  it('add-contact: without an email, the same name already pending is refused already_pending', async () => {
    const frame = await client.request('call', {
      name: 'add-contact',
      arguments: { first_name: 'John', last_name: 'Brown', company: 'Globex' },
    });
    expect(bodyOf(frame)).toMatchObject({
      result: 'refused',
      reason: 'already_pending',
    });
  });

  it('add-contact: an email already pending is refused already_pending with its id', async () => {
    const frame = await client.request('call', {
      name: 'add-contact',
      arguments: { first_name: 'Linus', emails: ['linus@kernel.example'] },
    });
    expect(bodyOf(frame)).toMatchObject({
      result: 'refused',
      reason: 'already_pending',
    });
    expect(typeof bodyOf(frame).suggestion_id).toBe('string');
  });

  it('add-contact: TOOL_OFF when the host grant turns it off', async () => {
    await grants.updateGrant({
      host_id: 'claude-code',
      tool_modes: [{ tool: 'add-contact', mode: 'off' }],
    });
    try {
      const frame = await client.request('call', {
        name: 'add-contact',
        arguments: { first_name: 'Mallory' },
      });
      expect(readAgentErrorCode(frame.result)).toBe('TOOL_OFF');
    } finally {
      await grants.updateGrant({
        host_id: 'claude-code',
        tool_modes: [{ tool: 'add-contact', mode: 'propose' }],
      });
    }
  });

  // ── Story 77.3: propose-batch through the ledger ───────────────────────────

  /** A contact that owns `address` through an Email entity (has_email). */
  async function contactOwning(
    first: string,
    last: string,
    address: string
  ): Promise<string> {
    const contact = await services.entityService.createEntity({
      type: 'Contact',
      name: `${first} ${last}`,
      data: { first_name: first, last_name: last },
    } as never);
    expect(contact.success, contact.error).toBe(true);
    const email = await services.entityService.createEntity({
      type: 'Email',
      name: address,
      data: { address },
    } as never);
    expect(email.success, email.error).toBe(true);
    const link = await services.relationshipService.createRelation({
      from: (contact as any).data.id,
      to: (email as any).data.id,
      type: 'has_email',
    });
    expect(link.success, link.error).toBe(true);
    return (contact as any).data.id;
  }

  it('propose-batch: a mixed batch answers one result per item, in order, and writes only the proposals', async () => {
    const rosalind = await contactOwning(
      'Rosalind',
      'Franklin',
      'rosalind@kings.example'
    );
    // Dismissed earlier: the dismissed row may be archived; the blocklist
    // (FR-25) still refuses the address.
    await services.suggestionBlocklist.addToBlocklist('gone@spam.example');
    const before = (await suggestions.findWithOptions({ limit: 1000 })).length;

    const frame = await client.request('call', {
      name: 'propose-batch',
      arguments: {
        origin: 'host_connector',
        items: [
          { email: 'barbara@liskov.example', name: 'Barbara Liskov' },
          { email: 'Rosalind@Kings.example' },
          { email: 'linus@kernel.example' },
          { email: 'gone@spam.example' },
          { email: 'jon.b@globex.example', name: 'Jon Brown' },
          { name: 'No Email' },
          { email: 'barbara@liskov.example' },
          { email: 'not-an-address', received_count: -1 },
          'not an object',
        ],
      },
    });
    expect(frame.result?.isError).toBeUndefined();
    const body = bodyOf(frame);
    const brief = body.results.map((r: Record<string, unknown>) => [
      r.index,
      r.result,
      r.reason ?? null,
    ]);
    expect(brief).toEqual([
      [0, 'proposed', null],
      [1, 'refused', 'already_contact'],
      [2, 'refused', 'already_pending'],
      [3, 'refused', 'dismissed'],
      [4, 'proposed', null],
      [5, 'refused', 'invalid'],
      [6, 'refused', 'already_pending'],
      [7, 'refused', 'invalid'],
      [8, 'refused', 'invalid'],
    ]);
    // Malformed items never sink the call: each is refused with its issue.
    expect(body.results[5].error).toMatch(/^email: /);
    expect(body.results[7].error).toEqual(expect.any(String));
    expect(body.results[8].error).toEqual(expect.any(String));
    expect(body.results[1].contact.id).toBe(rosalind);
    expect(body.results[2].suggestion_id).toEqual(expect.any(String));
    expect(body.results[4].possible_duplicate_of).toBe(seeded.brown);
    expect(body.results[6].suggestion_id).toBe(body.results[0].suggestion_id);
    // The default grant omits email addresses: items are matched by index.
    for (const item of body.results) expect(item).not.toHaveProperty('email');
    expect(body.counts).toEqual({
      proposed: 2,
      refused_by_reason: {
        already_contact: 1,
        already_pending: 2,
        dismissed: 1,
        invalid: 3,
      },
      errors: 3,
    });

    // Only the two proposals were written, each stamped propose-batch.
    expect((await suggestions.findWithOptions({ limit: 1000 })).length).toBe(
      before + 2
    );
    const entry = audit.records.at(-1)!;
    for (const index of [0, 4]) {
      const row = await suggestions.findByIdAsEntity(
        body.results[index].suggestion_id
      );
      expect(row!.sourceContext).toBe('agent:claude-code');
      expect((row!.payload as any).provenance).toEqual({
        host_id: 'claude-code',
        session_id: entry.meta.session_id,
        tool: 'propose-batch',
        origin: 'host_connector',
        at: entry.meta.at,
      });
    }
    // One call: one audit row, returned contact and duplicate ids recorded.
    expect(entry.meta).toMatchObject({
      tool: 'propose-batch',
      outcome: 'succeeded',
      reason: null,
    });
    expect(
      [...(entry.meta.entity_ids_returned as string[])].sort((a, b) =>
        a.localeCompare(b)
      )
    ).toEqual([rosalind, seeded.brown].sort((a, b) => a.localeCompare(b)));
  });

  it('propose-batch: an address owned by a Sensitive contact reads dismissed and is never named', async () => {
    // Mary Jones is Sensitive (seed); give her an address.
    const email = await services.entityService.createEntity({
      type: 'Email',
      name: 'mary@vandelay.example',
      data: { address: 'mary@vandelay.example' },
    } as never);
    await services.relationshipService.createRelation({
      from: seeded.mary,
      to: (email as any).data.id,
      type: 'has_email',
    });
    const frame = await client.request('call', {
      name: 'propose-batch',
      arguments: { items: [{ email: 'mary@vandelay.example' }] },
    });
    const body = bodyOf(frame);
    expect(body.results).toEqual([
      { index: 0, result: 'refused', reason: 'dismissed' },
    ]);
    expect(JSON.stringify(frame)).not.toContain(seeded.mary);
    expect(JSON.stringify(frame)).not.toContain('Mary');
  });

  it('propose-batch: 501 items refuse the whole call over_limit and write nothing', async () => {
    const before = (await suggestions.findWithOptions({ limit: 1000 })).length;
    const frame = await client.request('call', {
      name: 'propose-batch',
      arguments: {
        items: Array.from({ length: 501 }, (_, i) => ({
          email: `over-${i}@x.example`,
        })),
      },
    });
    expect(bodyOf(frame)).toMatchObject({
      result: 'refused',
      reason: 'over_limit',
      results: [],
      counts: { proposed: 0, refused_by_reason: {}, errors: 0 },
    });
    expect(audit.records.at(-1)!.meta).toMatchObject({
      tool: 'propose-batch',
      outcome: 'refused',
      reason: 'over_limit',
    });
    expect((await suggestions.findWithOptions({ limit: 1000 })).length).toBe(
      before
    );
  });

  it('propose-batch: an empty batch is INVALID_INPUT', async () => {
    const frame = await client.request('call', {
      name: 'propose-batch',
      arguments: { items: [] },
    });
    expect(readAgentErrorCode(frame.result)).toBe('INVALID_INPUT');
  });

  it('propose-batch: TOOL_OFF when the host grant turns it off', async () => {
    await grants.updateGrant({
      host_id: 'claude-code',
      tool_modes: [{ tool: 'propose-batch', mode: 'off' }],
    });
    try {
      const frame = await client.request('call', {
        name: 'propose-batch',
        arguments: { items: [{ email: 'brian@unix.example' }] },
      });
      expect(readAgentErrorCode(frame.result)).toBe('TOOL_OFF');
    } finally {
      await grants.updateGrant({
        host_id: 'claude-code',
        tool_modes: [{ tool: 'propose-batch', mode: 'propose' }],
      });
    }
  });

  it('refuses pending_cap at the cap and audits it; another session is accepted', async () => {
    const session_id = audit.records.at(-1)!.meta.session_id as string;
    const pending = await suggestions.findWithOptions({
      status: 'pending',
      sourceContext: 'agent:claude-code',
      limit: 1000,
    });
    // Fill this session up to the cap.
    for (let i = pending.length; i < AGENT_PENDING_CAP; i++) {
      await suggestions.createWithinPendingCap(
        {
          suggestionType: 'contact',
          payload: {
            email: `filler-${i}@x.example`,
            provenance: { host_id: 'claude-code', session_id },
          },
          confidence: 0.5,
          sourceContext: 'agent:claude-code',
        },
        {
          sourceContext: 'agent:claude-code',
          sessionId: session_id,
          limit: 1000,
        }
      );
    }

    const before = (await suggestions.findWithOptions({ limit: 1000 })).length;
    const frame = await client.request('call', {
      name: 'propose-contact',
      arguments: { email: 'dennis@unix.example' },
    });
    expect(frame.result?.isError).toBeUndefined();
    expect(bodyOf(frame)).toMatchObject({
      result: 'refused',
      reason: 'pending_cap',
    });
    expect((await suggestions.findWithOptions({ limit: 1000 })).length).toBe(
      before
    );
    expect(audit.records.at(-1)!.meta).toMatchObject({
      tool: 'propose-contact',
      outcome: 'refused',
      reason: 'pending_cap',
    });

    // Story 77.3: a batch at the cap refuses every item pending_cap. (Its
    // audit row is refused / pending_cap too, coalesced with the refusal just
    // above inside the auditor's per-(host, reason) window; the dispatcher
    // unit tests pin that classification.)
    const batch = await client.request('call', {
      name: 'propose-batch',
      arguments: {
        items: [
          { email: 'ritchie@unix.example' },
          { email: 'thompson@unix.example' },
        ],
      },
    });
    expect(
      bodyOf(batch).results.map((r: { reason?: string }) => r.reason)
    ).toEqual(['pending_cap', 'pending_cap']);
    expect((await suggestions.findWithOptions({ limit: 1000 })).length).toBe(
      before
    );

    // Story 77.4: add-contact at the cap writes nothing either.
    const added = await client.request('call', {
      name: 'add-contact',
      arguments: { first_name: 'Dennis', emails: ['dmr@bell.example'] },
    });
    expect(bodyOf(added)).toMatchObject({
      result: 'refused',
      reason: 'pending_cap',
    });
    expect((await suggestions.findWithOptions({ limit: 1000 })).length).toBe(
      before
    );

    // Same host, another session: its own cap.
    const other = await LedgerTestClient.connect(endpointPaths.socketPath);
    try {
      await other.hello(readKey(endpointPaths.descriptorPath));
      const accepted = await other.request('call', {
        name: 'propose-contact',
        arguments: { email: 'dennis@unix.example' },
      });
      expect(bodyOf(accepted)).toMatchObject({ result: 'proposed' });
    } finally {
      other.close();
    }
  });

  it('answers TOOL_OFF when the host grant turns propose-contact off', async () => {
    await grants.updateGrant({
      host_id: 'claude-code',
      tool_modes: [{ tool: 'propose-contact', mode: 'off' }],
    });
    try {
      const frame = await client.request('call', {
        name: 'propose-contact',
        arguments: { email: 'brian@unix.example' },
      });
      expect(readAgentErrorCode(frame.result)).toBe('TOOL_OFF');
    } finally {
      await grants.updateGrant({
        host_id: 'claude-code',
        tool_modes: [{ tool: 'propose-contact', mode: 'propose' }],
      });
    }
  });
});
