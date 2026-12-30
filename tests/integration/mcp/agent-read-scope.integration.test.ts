// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.5 — Sensitive and system entities are invisible to agents, against
 * real SQLite through both agent paths:
 *
 * - headless: `headlessInit` (the `ServiceContainer` pack) behind
 *   `registerCatalog` on a real MCP server + client;
 * - ledger: `buildAgentSurfaceServices` (the Electron pack builder, fed the
 *   same live services) behind `createAgentDispatcher`, audited by the real
 *   AD-25 auditor.
 *
 * Every read row runs on both paths and the two answers must be identical.
 * Write rows run headless only (the ledger serves read tools only).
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
import { PRIVACY_UNCONFIRMED_MESSAGE } from '../../../src/mcp/catalog/registerCatalog';
import { buildAgentSurfaceServices } from '../../../src/core/composition/agentSurface/buildAgentSurfaceServices';
import { createAgentDispatcher } from '../../../src/electron/main/agentDispatcher/agentDispatcher';
import { HANDLER_FAILED_MESSAGE } from '../../../src/shared/agentSurface/agentSurfaceTypes';
import { applyResponseFilter } from '../../../src/mcp/catalog/responseFilter';
import type { ServiceContainer, ToolGate } from '../../../src/mcp/types';
import type { ElectronServices } from '../../../src/core/composition/types';
import type { AgentLedgerCallHandler } from '../../../src/electron/main/agentLedger';
import {
  FULL_CONTEXT,
  recordingAuditSink,
  testAuditor,
} from '../../unit/electron/main/agentDispatcher/dispatcherTestKit';

const ENV_KEYS = [
  'PERSONALFLOW_MCP',
  'DATABASE_ENCRYPTION',
  'PERSONALFLOW_NOTES_DIR',
] as const;

/**
 * Story 72.4: both paths admit with a grant that redacts nothing, so these
 * scope tests see each tool's full payload (plus the envelope); the
 * response filter has its own integration test.
 */
const OPEN_GRANT = {
  host_id: 'legacy-unnamed',
  redacted_fields: [] as string[],
  summaries_only: false,
};
const ALLOW_ALL: ToolGate = {
  check: async () => null,
  admit: async () => ({ refusal: null, grant: OPEN_GRANT }),
};
const OPEN_FILTER = {
  apply: async (_ctx: unknown, entry: { name: string }, result: never) =>
    applyResponseFilter(entry, result, {
      redacted_fields: [],
      summaries_only: false,
    }),
};

type ToolResult = { isError?: boolean; content: Array<{ text: string }> };

interface Seeded {
  ada: string;
  bob: string;
  carl: string;
  dora: string;
  eve: string;
  vera: string;
  lea: string;
  val1: string;
  val2: string;
  walt: string;
  acme: string;
  socgen: string;
  openCo: string;
  carlNote: string;
  sharedNote: string;
  carlEmail: string;
  auditLog: string;
  setting: string;
  adaCarl: string;
  /** The User entity: the "I know them" origin (Story 95.3). */
  user: string;
}

/**
 * Story 72.4: a success payload without the response filter's envelope
 * (checked present), so the scope assertions pin the tool's own keys.
 */
function payloadOf(result: ToolResult): Record<string, any> {
  const {
    via,
    entity_refs: _refs,
    omitted_fields: _omitted,
    summaries_only: _summaries,
    ...payload
  } = JSON.parse(result.content[0].text);
  expect(via).toBe('PersonalFLOW');
  return payload;
}

const notFound = (id: string) =>
  `No PersonalFLOW record with id \`${id}\` was found.`;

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
    return result.data!.id;
  };
  const contact = (first: string, last: string, extra: object = {}) =>
    create('Contact', `${first} ${last}`, {
      first_name: first,
      last_name: last,
      ...extra,
    });

  const ada = await contact('Ada', 'Visible', { tags: ['vip'] });
  const bob = await contact('Bob', 'Visible');
  const carl = await contact('Carl', 'Secret', {
    tags: ['vip'],
    email: 'carl@secret.example',
    job_title: 'Zanzibar envoy',
  });
  const dora = await contact('Dora', 'Visible');
  const eve = await contact('Eve', 'Behind');
  const vera = await contact('Vera', 'Employed', {
    company: 'Acme',
    job_title: 'Engineer',
    // D8: the private employer's name in other company-bearing keys.
    headline: 'Engineer at Acme',
    company_logo_url: 'https://cdn.example/acme-logo.png',
  });
  const lea = await contact('Lea', 'Legacy', { company: 'societe  generale' });
  const val1 = await contact('Valentin', 'Twin', {
    company: 'Acme',
    email: 'val1@twins.example',
  });
  const val2 = await contact('Valentin', 'Twin', {
    company: 'Acme',
    email: 'val2@twins.example',
  });
  const walt = await contact('Carl', 'Secret', {
    email: 'carl@secret.example',
  });

  const acme = await create('Company', 'Acme', { name: 'Acme' });
  const socgen = await create('Company', 'Société Générale', {
    name: 'Société Générale',
  });
  const openCo = await create('Company', 'Open Co', { name: 'Open Co' });

  const carlNote = await create('Note', 'Zanzibar memo', {
    content: 'Zanzibar memo about the secret deal',
  });
  const sharedNote = await create('Note', 'Quokka shared memo', {
    content: 'Quokka notes for Ada and Carl',
  });
  const carlEmail = await create('Email', 'carl.private@secret.example', {
    address: 'carl.private@secret.example',
  });
  const auditLog = await create('AuditLog', 'Zanzibar audit', {
    description: 'Zanzibar audit row',
  });
  const setting = await create('Setting', 'zanzibar_setting', {
    key: 'zanzibar_setting',
    value: 'x',
  });

  const adaCarl = await link(ada, carl, 'knows');
  await link(carl, bob, 'knows');
  await link(carl, eve, 'knows');
  await link(ada, dora, 'knows');
  await link(dora, bob, 'knows');
  await link(ada, openCo, 'works_at');
  await link(vera, acme, 'works_at');
  await link(carl, carlNote, 'has_note');
  await link(carl, sharedNote, 'has_note');
  await link(ada, sharedNote, 'has_note');
  await link(carl, carlEmail, 'has_email');
  // Story 95.3: the user knows Dora personally (User → Dora `knows`).
  const marked = await relations.setKnownPersonally(dora, true, '2026-12-28');
  expect(marked.success, marked.error).toBe(true);
  const user = (
    await shared.kgCore.entityService.queryEntities({ type: 'User', limit: 1 })
  ).data!.entities[0].id;

  const sensitivity =
    shared.infrastructure.repositoryManager.getEntitySensitivityRepository();
  const now = new Date().toISOString();
  sensitivity.mark(carl, now);
  sensitivity.mark(acme, now);
  sensitivity.mark(socgen, now);

  await registry.shutdown();
  return {
    ada,
    bob,
    carl,
    dora,
    eve,
    vera,
    lea,
    val1,
    val2,
    walt,
    acme,
    socgen,
    openCo,
    carlNote,
    sharedNote,
    carlEmail,
    auditLog,
    setting,
    adaCarl,
    user,
  };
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

describe('agent read scope (Story 72.5) — both paths, real SQLite', () => {
  let tmpDir: string;
  let dbPath: string;
  let ids: Seeded;
  let services: ServiceContainer;
  let client: Client;
  let ledger: AgentLedgerCallHandler;
  let audit: ReturnType<typeof recordingAuditSink>;
  const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string>> = {};

  const headless = async (name: string, args: Record<string, unknown>) =>
    (await client.callTool({ name, arguments: args })) as ToolResult;

  const viaLedger = async (name: string, args: Record<string, unknown>) =>
    (await ledger.call(FULL_CONTEXT, { name, arguments: args })) as ToolResult;

  /** A read tool on both paths: identical answers, returned parsed. */
  const both = async (name: string, args: Record<string, unknown>) => {
    const a = await headless(name, args);
    const b = await viaLedger(name, args);
    expect(b).toEqual(a);
    return a;
  };
  const bothJson = async (name: string, args: Record<string, unknown>) => {
    const result = await both(name, args);
    expect(result.isError, result.content[0]?.text).toBeFalsy();
    return payloadOf(result);
  };

  const hiddenIds = () => [
    ids.carl,
    ids.carlNote,
    ids.sharedNote,
    ids.carlEmail,
    ids.acme,
    ids.socgen,
    ids.auditLog,
    ids.setting,
  ];

  const expectNoHiddenId = (payload: unknown) => {
    const text = JSON.stringify(payload);
    for (const id of hiddenIds()) expect(text).not.toContain(id);
  };

  const count = (sql: string, ...params: unknown[]) => {
    const raw = new Database(dbPath, { readonly: true });
    try {
      return (raw.prepare(sql).get(...params) as { n: number }).n;
    } finally {
      raw.close();
    }
  };

  beforeAll(async () => {
    for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-agent-scope-'));
    dbPath = path.join(tmpDir, 'database.db');
    process.env.DATABASE_ENCRYPTION = 'false';
    process.env.PERSONALFLOW_NOTES_DIR = path.join(tmpDir, 'notes');
    delete process.env.PERSONALFLOW_MCP;
    ids = await seed(dbPath);

    process.env.PERSONALFLOW_MCP = '1';
    vi.spyOn(console, 'error').mockImplementation(() => {});
    services = await headlessInit(dbPath);

    const server = new McpServer({ name: 'personalflow', version: 'test' });
    registerCatalog(server, services, ALLOW_ALL, 'full');
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: 'scope-test', version: 'test' });
    await server.connect(serverSide);
    await client.connect(clientSide);

    audit = recordingAuditSink();
    const pack = await buildAgentSurfaceServices(electronTreeFrom(services));
    ledger = createAgentDispatcher({
      services: { ...pack, auditLogService: audit.sink },
      gate: ALLOW_ALL as never,
      filter: OPEN_FILTER as never,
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

  it('search hits leave out a private contact; totals count without it', async () => {
    const found = await bothJson('find-contacts', { query: 'Carl' });
    expect(found.contacts.map((c: { id: string }) => c.id)).toEqual([ids.walt]);
    expect(found.total).toBe(1);

    const searched = await bothJson('search-graph', {
      query: 'Secret',
      limit: 25,
    });
    const hitIds = searched.results.map((r: { id: string }) => r.id);
    expect(hitIds).toContain(ids.walt);
    expect(hitIds).not.toContain(ids.carl);
    expect(searched.total).toBe(hitIds.length);
  });

  it('a private id gets exactly the answer a random id gets; the tool does not run', async () => {
    const random = '00000000-0000-4000-8000-000000000000';
    for (const [name, arg] of [
      ['get-contact', 'id'],
      ['get-relations', 'entity_id'],
      ['get-network', 'contact_id'],
      ['gap-analysis', 'contact_id'],
      ['find-duplicates', 'contact_id'],
    ] as const) {
      const hidden = await both(name, { [arg]: ids.carl });
      const unknown = await both(name, { [arg]: random });
      expect(hidden).toEqual({
        content: [{ type: 'text', text: notFound(ids.carl) }],
        isError: true,
        _meta: { via: 'PersonalFLOW' },
      });
      expect(unknown).toEqual({
        content: [{ type: 'text', text: notFound(random) }],
        isError: true,
        _meta: { via: 'PersonalFLOW' },
      });
    }
    const path2 = await both('find-path', {
      from_id: ids.ada,
      to_id: ids.carl,
    });
    expect(path2.content[0].text).toBe(notFound(ids.carl));
    const common = await both('common-connections', {
      entity_id_a: ids.carl,
      entity_id_b: ids.ada,
    });
    expect(common.content[0].text).toBe(notFound(ids.carl));
  });

  it('a note attached to a private contact is absent, even when shared with a visible one', async () => {
    const zanzibar = await bothJson('search-graph', { query: 'Zanzibar' });
    expect(zanzibar.results).toEqual([]);
    const quokka = await bothJson('search-graph', { query: 'Quokka' });
    expect(quokka.results).toEqual([]);

    const ada = await bothJson('get-contact', { id: ids.ada });
    expect(ada.notes).toBe('');
    expect(ada.stats.total_notes).toBe(0);
    expect(ada.relationships.map((r: any) => r.contact.id).sort()).toEqual(
      [ids.dora, ids.openCo].sort()
    );
    expectNoHiddenId(ada);
  });

  it('get-contact reports "I know them" as a flag, never the User (Story 95.3)', async () => {
    const dora = await bothJson('get-contact', { id: ids.dora });
    expect(dora.known_personally).toBe(true);
    expect(dora.relationships.map((r: any) => r.contact.id).sort()).toEqual(
      [ids.ada, ids.bob].sort()
    );
    expect(JSON.stringify(dora)).not.toContain(ids.user);

    const ada = await bothJson('get-contact', { id: ids.ada });
    expect(ada.known_personally).toBe(false);
  });

  it('find-path never routes through a private node (Story 95.6: intro paths)', async () => {
    // Eve is reachable only through the private Carl.
    const toEve = await bothJson('find-path', { to_id: ids.eve, max_depth: 4 });
    expect(toEve).toMatchObject({ paths: [], found: false, no_origins: false });
    expect(toEve.ask_first).toBeNull();
    expectNoHiddenId(toEve);

    // From the marked Dora (the only origin), never via Carl.
    const toBob = await bothJson('find-path', { to_id: ids.bob });
    expect(toBob.found).toBe(true);
    expect(toBob.ask_first).toBe(ids.dora);
    expect(toBob.paths.map((p: any) => p.entities)).toEqual([
      [ids.dora, ids.bob],
    ]);
    expectNoHiddenId(toBob);
    expect(JSON.stringify(toBob)).not.toContain(ids.user);

    // From Ada: Dora is marked (the user would ask her), Carl is private.
    const fromAda = await bothJson('find-path', {
      from_id: ids.ada,
      to_id: ids.bob,
    });
    expect(fromAda).toMatchObject({ paths: [], found: false });
    expectNoHiddenId(fromAda);
  });

  it('get-network at depth 2 never passes through a private node', async () => {
    const network = await bothJson('get-network', {
      contact_id: ids.ada,
      depth: 2,
    });
    const reached = network.connections.map((c: any) => c.contact.id).sort();
    expect(reached).toEqual([ids.bob, ids.dora, ids.openCo].sort());
    expect(network.total).toBe(3);
  });

  it('system types are never returned', async () => {
    for (const type of ['AuditLog', 'Setting', 'Consent']) {
      expect(await bothJson('query-entities', { type })).toEqual({
        entities: [],
        total: 0,
        truncated: false,
      });
    }
    const everything = await bothJson('query-entities', { limit: 50 });
    expectNoHiddenId(everything);
  });

  it('duplicate pairs with a private partner or a hidden company are absent', async () => {
    // The raw scan sees both pairs; the company pair rests on `company`.
    const raw = await services.duplicateDetectionService.runFullScan({
      persist: false,
      similarity_threshold: 0.3,
    });
    const rawPairs = raw.data!.suggestions.map((p) =>
      [p.contact1_id, p.contact2_id].sort().join('|')
    );
    expect(rawPairs).toContain([ids.carl, ids.walt].sort().join('|'));
    const twins = raw.data!.suggestions.find(
      (p) =>
        [p.contact1_id, p.contact2_id].sort().join('|') ===
        [ids.val1, ids.val2].sort().join('|')
    );
    expect(twins?.match_reasons.map((r) => r.field)).toContain('company');

    const scoped = await bothJson('find-duplicates', { threshold: 0.3 });
    const shown = scoped.pairs.map((p: any) =>
      p.contacts
        .map((c: any) => c.id)
        .sort()
        .join('|')
    );
    expect(shown).not.toContain([ids.carl, ids.walt].sort().join('|'));
    expect(shown).not.toContain([ids.val1, ids.val2].sort().join('|'));
    expect(scoped.total_pairs).toBe(shown.length);
    expectNoHiddenId(scoped);
  });

  it('crm-summary figures leave out the private contact', async () => {
    const summary = await bothJson('crm-summary', {});
    const visibleContacts = count(
      `SELECT COUNT(*) AS n FROM entities WHERE type = 'Contact' AND is_current = 1`
    );
    expect(summary.total_contacts).toBe(visibleContacts - 1);
    expect(summary.total_companies).toBe(1);
    expect(summary.top_tags).toEqual([{ tag: 'vip', count: 1 }]);
    expectNoHiddenId(summary);
  });

  it('a hidden employer: company is null and its name never matches', async () => {
    const vera = await bothJson('get-contact', { id: ids.vera });
    expect(vera.contact.company).toBeNull();
    expect(vera.contact.job_title).toBe('Engineer');
    expect(vera.relationships).toEqual([]);

    const byAcme = await bothJson('find-contacts', { query: 'Acme' });
    expect(byAcme.contacts).toEqual([]);
    const filtered = await bothJson('find-contacts', {
      query: 'Vera',
      company: 'Acme',
    });
    expect(filtered.contacts).toEqual([]);
    const queried = await bothJson('query-entities', {
      type: 'Contact',
      company: 'Acme',
    });
    expect(queried.entities).toEqual([]);
    const searched = await bothJson('search-graph', { query: 'Acme' });
    expect(searched.results).toEqual([]);
  });

  it('D8: a private employer named in headline or logo URL never matches', async () => {
    for (const query of ['Engineer at Acme', 'acme-logo']) {
      const found = await bothJson('find-contacts', { query });
      expect(found.contacts).toEqual([]);
      expect(found.total).toBe(0);
      const searched = await bothJson('search-graph', { query });
      expect(searched.results).toEqual([]);
    }
    // Vera is still found by her own name, without any company-bearing key.
    const byName = await bothJson('search-graph', { query: 'Vera' });
    expect(byName.results.map((r: { id: string }) => r.id)).toEqual([ids.vera]);
    expect(JSON.stringify(byName)).not.toMatch(/acme/i);
  });

  it('legacy company text with a hidden Company key (D7) is blanked and unmatched', async () => {
    const lea = await bothJson('get-contact', { id: ids.lea });
    expect(lea.contact.company).toBeNull();
    const byText = await bothJson('find-contacts', { query: 'generale' });
    expect(byText.contacts).toEqual([]);
    const byName = await bothJson('find-contacts', { query: 'Lea' });
    expect(byName.contacts.map((c: any) => c.id)).toEqual([ids.lea]);
    expect(byName.contacts[0].company).toBeNull();
  });

  it('gap-analysis counts only what an assistant may see', async () => {
    const gaps = await bothJson('gap-analysis', {});
    expect(gaps.total_contacts).toBeGreaterThan(0);
    expectNoHiddenId(gaps);
    const listed = gaps.contacts.map((c: any) => c.entity_id);
    expect(listed).not.toContain(ids.carl);
  });

  it('the audit row of a ledger call never holds a hidden id', async () => {
    await viaLedger('get-network', { contact_id: ids.ada, depth: 2 });
    await viaLedger('find-contacts', { query: 'Carl' });
    await viaLedger('get-contact', { id: ids.carl });
    const rows = audit.records.slice(-3);
    for (const row of rows) {
      for (const id of hiddenIds()) {
        expect(row.meta.entity_ids_returned as string[]).not.toContain(id);
      }
    }
    expect(rows[2].meta).toMatchObject({
      tool: 'get-contact',
      outcome: 'failed',
      reason: 'tool_error',
      entity_ids_returned: [],
    });
  });

  describe('headless writes', () => {
    it('create_anyway never reads the private duplicate (D6); Story 77.4: it proposes', async () => {
      const entities = () => count('SELECT COUNT(*) AS n FROM entities');
      const before = entities();
      const result = await headless('add-contact', {
        first_name: 'Carl',
        last_name: 'Secret',
        emails: ['carl@secret.example'],
        duplicate_handling: 'create_anyway',
      });
      expect(result.isError).toBeFalsy();
      const body = payloadOf(result);
      expect(body).toMatchObject({ result: 'proposed' });
      expect(body).not.toHaveProperty('possible_duplicate_of');
      expect(result.content[0].text).not.toContain(ids.carl);
      expect(entities()).toBe(before);
    });

    it('relation, write and system ids are not found and nothing is written', async () => {
      const relations = () =>
        count('SELECT COUNT(*) AS n FROM relations WHERE is_current = 1');
      const entities = () => count('SELECT COUNT(*) AS n FROM entities');
      const before = { relations: relations(), entities: entities() };

      const removal = await headless('remove-relation', {
        relation_id: ids.adaCarl,
        ended_on: '2026-01-01',
      });
      expect(removal).toEqual({
        content: [{ type: 'text', text: notFound(ids.adaCarl) }],
        isError: true,
        _meta: { via: 'PersonalFLOW' },
      });
      for (const [name, args, missing] of [
        ['update-contact', { id: ids.carl, job_title: 'x' }, ids.carl],
        ['add-note', { contact_id: ids.carl, content: 'x' }, ids.carl],
        ['add-note', { contact_id: ids.setting, content: 'x' }, ids.setting],
        [
          'record-interaction',
          {
            contact_id: ids.carl,
            occurred_at: '2026-01-01T00:00:00Z',
            source_ref: 'r1',
          },
          ids.carl,
        ],
        [
          'link-contacts',
          { from_id: ids.ada, to_id: ids.carl, type: 'knows' },
          ids.carl,
        ],
      ] as const) {
        const result = await headless(name, args);
        expect(result).toEqual({
          content: [{ type: 'text', text: notFound(missing) }],
          isError: true,
          _meta: { via: 'PersonalFLOW' },
        });
      }
      expect({ relations: relations(), entities: entities() }).toEqual(before);
    });

    it('write collisions answer with existing responses and write nothing (D3)', async () => {
      const entities = () => count('SELECT COUNT(*) AS n FROM entities');
      const before = entities();

      // Story 77.4: a private near-duplicate is never flagged or named.
      const dup = await headless('add-contact', {
        first_name: 'Carl',
        last_name: 'Secret',
        emails: ['carl.copy@secret.example'],
      });
      expect(payloadOf(dup)).toMatchObject({ result: 'proposed' });
      expect(payloadOf(dup)).not.toHaveProperty('possible_duplicate_of');
      expect(dup.content[0].text).not.toContain(ids.carl);

      // Story 77.4: an email a private contact owns reads like a dismissed one.
      const owned = await headless('add-contact', {
        first_name: 'Carl',
        emails: ['carl.private@secret.example'],
      });
      expect(payloadOf(owned)).toMatchObject({
        result: 'refused',
        reason: 'dismissed',
      });
      expect(owned.content[0].text).not.toContain(ids.carl);

      const company = await headless('add-contact', {
        first_name: 'Nina',
        last_name: 'New',
        company: '  ACME ',
        duplicate_handling: 'create_anyway',
      });
      expect(company.content[0].text).toBe(HANDLER_FAILED_MESSAGE);

      const update = await headless('update-contact', {
        id: ids.bob,
        company: 'Societe Generale',
        job_title: 'Banker',
      });
      expect(update).toEqual({
        content: [
          {
            type: 'text',
            text: 'Error updating company: Failed to find or create company',
          },
        ],
        isError: true,
        _meta: { via: 'PersonalFLOW' },
      });
      expect(
        count(
          `SELECT COUNT(*) AS n FROM entities WHERE id = ? AND json_extract(properties, '$.job_title') = 'Banker'`,
          ids.bob
        )
      ).toBe(0);

      const proposal = await headless('propose-contact', {
        email: 'carl.private@secret.example',
      });
      expect(payloadOf(proposal)).toEqual({
        result: 'refused',
        reason: 'dismissed',
        legacy_status: 'already_pending_or_dismissed',
        email: 'carl.private@secret.example',
        message:
          'A suggestion for this address is already pending, or the user dismissed one before. Not re-proposed.',
      });
      expect(entities()).toBe(before);
    });

    it('a new company for a contact whose employer is private ends nothing (review #6)', async () => {
      const currentAcme = () =>
        count(
          `SELECT COUNT(*) AS n FROM relations
           WHERE from_entity_id = ? AND to_entity_id = ? AND relation_type = 'works_at'
             AND is_current = 1 AND deleted_at IS NULL`,
          ids.vera,
          ids.acme
        );
      expect(currentAcme()).toBe(1);
      const update = await headless('update-contact', {
        id: ids.vera,
        company: 'Open Co',
        job_title: 'Founder',
      });
      expect(update).toEqual({
        content: [
          {
            type: 'text',
            text: 'Error updating company: Failed to find or create company',
          },
        ],
        isError: true,
        _meta: { via: 'PersonalFLOW' },
      });
      expect(currentAcme()).toBe(1);
      expect(
        count(
          `SELECT COUNT(*) AS n FROM entities WHERE id = ? AND json_extract(properties, '$.job_title') = 'Founder'`,
          ids.vera
        )
      ).toBe(0);
    });
  });

  it('an unmark applies on either path’s next call', async () => {
    services.repositoryManager
      .getEntitySensitivityRepository()
      .unmark(ids.carl);
    const carl = await bothJson('get-contact', { id: ids.carl });
    expect(carl.contact.id).toBe(ids.carl);
    services.repositoryManager
      .getEntitySensitivityRepository()
      .mark(ids.carl, new Date().toISOString());
    const again = await both('get-contact', { id: ids.carl });
    expect(again.content[0].text).toBe(notFound(ids.carl));
  });

  it('a database without entity_sensitivity refuses every tool, never unscoped', async () => {
    services.db.exec('DROP TABLE entity_sensitivity');
    for (const [name, args] of [
      ['find-contacts', { query: 'Ada' }],
      ['crm-summary', {}],
      ['add-note', { contact_id: ids.ada, content: 'x' }],
    ] as const) {
      const result = await headless(name, args);
      expect(result).toEqual({
        content: [{ type: 'text', text: PRIVACY_UNCONFIRMED_MESSAGE }],
        isError: true,
        _meta: { via: 'PersonalFLOW' },
      });
    }
    const ledgerResult = await viaLedger('find-contacts', { query: 'Ada' });
    expect(ledgerResult.content[0].text).toBe(HANDLER_FAILED_MESSAGE);
    expect(audit.records.at(-1)!.meta).toMatchObject({
      outcome: 'failed',
      reason: 'internal_error',
    });
  });
});
