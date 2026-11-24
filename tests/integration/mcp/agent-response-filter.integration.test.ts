// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.4 — what agents never see, against real SQLite through both
 * agent paths and both pack builders, with the real grants:
 *
 * - headless: `headlessInit` (the `ServiceContainer` pack) behind
 *   `registerCatalog` and the real `legacy-unnamed` host gate;
 * - ledger: `buildAgentSurfaceServices` behind `createAgentDispatcher`, the
 *   real host-grant gate and `createGrantResponseFilter` sharing one
 *   snapshot store, as `installAgentDispatcher` wires them.
 *
 * A new grant redacts email, phone, notes and observations; then the user
 * turns Summaries Only on (an audited `consent_change`) and the next call on
 * each path is projected.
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
import Database from 'better-sqlite3';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

import { CoreServiceRegistry } from '../../../src/core/composition/CoreServiceRegistry';
import { headlessInit } from '../../../src/mcp/headlessInit';
import { registerCatalog } from '../../../src/mcp/catalog/registerCatalog';
import { buildAgentSurfaceServices } from '../../../src/core/composition/agentSurface/buildAgentSurfaceServices';
import { createAgentDispatcher } from '../../../src/electron/main/agentDispatcher/agentDispatcher';
import { createGrantResponseFilter } from '../../../src/electron/main/agentDispatcher/dispatcherSeams';
import { createHostGrantGate } from '../../../src/electron/main/agentDispatcher/hostGrantGate';
import { createHostGrantSnapshots } from '../../../src/electron/main/agentDispatcher/hostGrantSnapshots';
import type { AgentHostGrantService } from '../../../src/services/kg/privacy/AgentHostGrantService';
import type { ServiceContainer } from '../../../src/mcp/types';
import type { ElectronServices } from '../../../src/core/composition/types';
import type { AgentLedgerCallHandler } from '../../../src/electron/main/agentLedger';
import {
  FULL_CONTEXT,
  recordingAuditSink,
  testAuditor,
} from '../../unit/electron/main/agentDispatcher/dispatcherTestKit';
import {
  grantServiceFor,
  headlessGate,
  seedLegacyGrant,
} from './legacyHostGrant';

const ENV_KEYS = [
  'PERSONALFLOW_MCP',
  'DATABASE_ENCRYPTION',
  'PERSONALFLOW_NOTES_DIR',
] as const;

type ToolResult = {
  isError?: boolean;
  content: Array<{ text: string }>;
  _meta?: Record<string, unknown>;
};
type Json = Record<string, any>;

interface Seeded {
  ada: string;
  acme: string;
  email: string;
  phone: string;
  note: string;
}

const ADA_EMAIL = 'ada@analytical.example';
const ADA_PHONE = '+44 20 7946 0000';
const NOTE_TITLE = 'Quokka engine memo';

async function seed(dbPath: string): Promise<Seeded> {
  const registry = new CoreServiceRegistry();
  const shared = await registry.bootstrap({ dbPath });
  const entities = shared.kgCore.entityService;
  const relations = shared.kgCore.relationshipService;
  const create = async (type: string, name: string, data: object) => {
    const result = await entities.createEntity({ type, name, data } as never);
    expect(result.success, result.error).toBe(true);
    return result.data!.id;
  };
  const link = async (from: string, to: string, type: string) => {
    const result = await relations.createRelation({ from, to, type });
    expect(result.success, result.error).toBe(true);
  };

  const ada = await create('Contact', 'Ada Lovelace', {
    first_name: 'Ada',
    last_name: 'Lovelace',
    company: 'Analytical Engines',
    job_title: 'Mathematician',
  });
  const acme = await create('Company', 'Analytical Engines', {
    name: 'Analytical Engines',
  });
  const email = await create('Email', ADA_EMAIL, { address: ADA_EMAIL });
  const phone = await create('Phone', ADA_PHONE, { number: ADA_PHONE });
  const note = await create('Note', NOTE_TITLE, {
    content: 'Quokka engine memo: the difference engine budget',
  });
  await link(ada, acme, 'works_at');
  await link(ada, email, 'has_email');
  await link(ada, phone, 'has_phone');
  await link(ada, note, 'has_note');

  const enabled = await shared.userSettings.settingsService.setSetting({
    key: 'mcp_enabled',
    value: true,
  });
  expect(enabled.success, enabled.error).toBe(true);
  // The user enabled a named host, and turned agent access on (legacy grant).
  const host = await grantServiceFor(shared).enableHost('claude-code');
  expect(host.success, host.error).toBe(true);
  await seedLegacyGrant(shared);

  await registry.shutdown();
  return { ada, acme, email, phone, note };
}

/** The Electron pack builder, fed the headless container's live services. */
function electronTreeFrom(services: ServiceContainer): ElectronServices {
  return {
    infrastructure: {
      db: services.db,
      repositoryManager: services.repositoryManager,
      graphChangePort: undefined,
    },
    kgCore: {
      entityService: services.entityService,
      relationshipService: services.relationshipService,
      searchService: services.searchService,
    },
    workflows: {
      contactWorkflowService: services.contactWorkflowService,
      contactRelationService: services.contactRelationService,
    },
    csvImport: {
      duplicateDetectionService: services.duplicateDetectionService,
    },
    privacy: { auditLogService: services.auditLogService },
    noteFileService: services.noteFileService,
    suggestionRepository: services.aiSuggestionRepository,
  } as unknown as ElectronServices;
}

describe('agent response filter (Story 72.4) — both paths, real SQLite', () => {
  let tmpDir: string;
  let dbPath: string;
  let ids: Seeded;
  let services: ServiceContainer;
  let grants: AgentHostGrantService;
  let client: Client;
  let ledger: AgentLedgerCallHandler;
  const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string>> = {};

  const headless = async (name: string, args: Record<string, unknown>) =>
    (await client.callTool({ name, arguments: args })) as ToolResult;
  const viaLedger = async (name: string, args: Record<string, unknown>) =>
    (await ledger.call(FULL_CONTEXT, { name, arguments: args })) as ToolResult;

  /** A read on both paths: each marked, each a success; both bodies. */
  const both = async (name: string, args: Record<string, unknown>) => {
    const results = [await headless(name, args), await viaLedger(name, args)];
    return results.map((result) => {
      expect(result.isError, result.content[0]?.text).toBeFalsy();
      expect(result._meta).toEqual({ via: 'PersonalFLOW' });
      return {
        text: result.content[0].text,
        body: JSON.parse(result.content[0].text) as Json,
      };
    });
  };

  beforeAll(async () => {
    for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-agent-filter-'));
    dbPath = path.join(tmpDir, 'database.db');
    process.env.DATABASE_ENCRYPTION = 'false';
    process.env.PERSONALFLOW_NOTES_DIR = path.join(tmpDir, 'notes');
    delete process.env.PERSONALFLOW_MCP;
    ids = await seed(dbPath);

    process.env.PERSONALFLOW_MCP = '1';
    vi.spyOn(console, 'error').mockImplementation(() => {});
    services = await headlessInit(dbPath);
    expect(services.db.isReadOnly()).toBe(false);
    grants = grantServiceFor(services);

    const server = new McpServer({ name: 'personalflow', version: 'test' });
    registerCatalog(server, services, headlessGate(services), 'full');
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: 'filter-test', version: 'test' });
    await server.connect(serverSide);
    await client.connect(clientSide);

    const audit = recordingAuditSink();
    const pack = await buildAgentSurfaceServices(electronTreeFrom(services));
    const snapshots = createHostGrantSnapshots();
    ledger = createAgentDispatcher({
      services: { ...pack, auditLogService: audit.sink },
      gate: createHostGrantGate({
        getSettingsService: () => services.settingsService,
        getGrantService: () => grants,
        snapshots,
      }),
      filter: createGrantResponseFilter({ snapshots, report: () => {} }),
      auditor: testAuditor(audit.sink),
    });
  }, 120_000);

  afterAll(async () => {
    await client?.close();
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

  it('a new grant: get-contact returns no email, phone or notes; stats kept', async () => {
    for (const { text, body } of await both('get-contact', { id: ids.ada })) {
      expect(text).not.toContain(ADA_EMAIL);
      expect(text).not.toContain(ADA_PHONE);
      expect(text).not.toContain('difference engine budget');
      expect(body.contact.emails).toBeUndefined();
      expect(body.contact.phones).toBeUndefined();
      expect(body.notes).toBeUndefined();
      expect(body.contact).toMatchObject({
        id: ids.ada,
        first_name: 'Ada',
        company: 'Analytical Engines',
        job_title: 'Mathematician',
      });
      expect(body.stats.total_notes).toBe(1);
      expect(body.omitted_fields).toEqual([
        'email',
        'phone',
        'notes',
        'observations',
      ]);
      expect(body.entity_refs).toContainEqual({ id: ids.ada, type: 'Contact' });
      expect(body.summaries_only).toBe(false);
    }
  });

  it('a new grant: Email, Phone and Note records keep id and type only; total unchanged', async () => {
    for (const type of ['Email', 'Phone', 'Note']) {
      for (const { text, body } of await both('query-entities', { type })) {
        expect(body.total).toBe(1);
        expect(body.entities).toHaveLength(1);
        expect(Object.keys(body.entities[0]).sort()).toEqual(['id', 'type']);
        expect(text).not.toContain(ADA_EMAIL);
        expect(text).not.toContain(ADA_PHONE);
        expect(text).not.toContain(NOTE_TITLE);
      }
    }
  });

  it('a new grant: find-contacts returns no email addresses', async () => {
    for (const { text, body } of await both('find-contacts', {
      query: 'Ada',
    })) {
      expect(body.contacts.map((c: Json) => c.id)).toEqual([ids.ada]);
      expect(body.contacts[0].emails).toBeUndefined();
      expect(text).not.toContain(ADA_EMAIL);
    }
  });

  it('Summaries Only, saved in the app, applies to the next call on both paths and is audited', async () => {
    for (const host of ['claude-code', 'legacy-unnamed'] as const) {
      const saved = await grants.updateGrant({
        host_id: host,
        summaries_only: true,
      });
      expect(saved.success, saved.error).toBe(true);
    }
    const raw = new Database(dbPath, { readonly: true });
    try {
      const audits = raw
        .prepare(
          `SELECT properties FROM entities WHERE type = 'AuditLog' AND properties LIKE '%consent_change%' AND properties LIKE '%summaries_only%'`
        )
        .all();
      expect(audits.length).toBeGreaterThanOrEqual(2);
    } finally {
      raw.close();
    }

    for (const { body } of await both('get-contact', { id: ids.ada })) {
      expect(body.summaries_only).toBe(true);
      expect(body.contact).toEqual({
        id: ids.ada,
        type: 'Contact',
        name: 'Ada Lovelace',
        company: 'Analytical Engines',
        summary: 'Mathematician at Analytical Engines',
      });
      expect(body.notes).toBeUndefined();
      for (const rel of body.relationships) {
        expect(rel.context).toBeUndefined();
        expect(Object.keys(rel.contact).sort()).toEqual(
          ['company', 'id', 'name', 'summary', 'type'].sort()
        );
      }
    }
    for (const { body } of await both('search-graph', {
      query: 'Analytical',
    })) {
      for (const hit of body.results) {
        expect(
          Object.keys(hit).every((k) =>
            ['id', 'type', 'name', 'company', 'summary'].includes(k)
          )
        ).toBe(true);
      }
    }
  });
});
