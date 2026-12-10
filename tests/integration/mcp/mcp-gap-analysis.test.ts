/**
 * gap-analysis (Story 32.8) against real SQLite, through the real composition
 * root and an in-memory MCP client.
 *
 * Seeded through CoreServiceRegistry, with one `missing_phone` dismissed on
 * the writer the way the app records it (49.4). The server then boots while
 * another process holds the writer lock, so it runs on the read-only
 * connection (AD-2): any hidden write fails, and the row counts catch one that
 * slips through.
 *
 * Also the 49.5 AC6 / Task 4.2 parity: the graph-wide list is exactly the
 * contacts per-contact `gap-analysis` reports gaps for.
 *
 * Story 89.4 (AD-31): while LinkedIn is hidden, an assistant never sees
 * `missing_linkedin` — not per contact, not in the counts, not in the list
 * (a contact whose only open gap it is is neither listed nor counted).
 * Since Story 89.6 the app's own gap surfaces drop it too.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('fs');
vi.unmock('node:fs');

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

import { CoreServiceRegistry } from '../../../src/core/composition/CoreServiceRegistry';
import { InsightsService } from '../../../src/services/kg/intelligence/InsightsService';
import { headlessInit } from '../../../src/mcp/headlessInit';
import { setMcpWriterLockDbPath } from '../../../src/mcp/consent';
import { headlessGate, seedLegacyGrant } from './legacyHostGrant';
import { registerCatalog } from '../../../src/mcp/catalog/registerCatalog';
import { writerLockPath } from '../../../src/database/dbWriterLock';
import type { ServiceContainer } from '../../../src/mcp/types';

const ENV_KEYS = [
  'PERSONALFLOW_MCP',
  'DATABASE_ENCRYPTION',
  'PERSONALFLOW_NOTES_DIR',
] as const;

interface Seeded {
  /** Role + company link, no phone (dismissed) and no LinkedIn. */
  ada: string;
  /** No relations, no role: orphan, incomplete_role, missing_linkedin. */
  grace: string;
  /** Name only: every field gap plus orphan. */
  alan: string;
  /** Only open gap is missing_linkedin, with no role or typed company. */
  linkedinOnly: string;
  /** Role without a company link: missing_company_relation. */
  barbara: string;
  /** Nothing missing. */
  complete: string;
  company: string;
  deleted: string;
}

type ToolResult = { isError?: boolean; content: Array<{ text: string }> };
type Gap = { gap_type: string };

function rowCounts(dbPath: string): Record<string, number> {
  const raw = new Database(dbPath, { readonly: true });
  try {
    const count = (table: string) =>
      (raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number })
        .n;
    return {
      entities: count('entities'),
      relations: count('relations'),
      observations: count('observations'),
    };
  } finally {
    raw.close();
  }
}

function currentContactIds(dbPath: string): string[] {
  const raw = new Database(dbPath, { readonly: true });
  try {
    return (
      raw
        .prepare(
          `SELECT id FROM entities
           WHERE type = 'Contact' AND is_current = 1 AND deleted_at IS NULL`
        )
        .all() as Array<{ id: string }>
    ).map((r) => r.id);
  } finally {
    raw.close();
  }
}

async function seed(dbPath: string): Promise<Seeded> {
  const registry = new CoreServiceRegistry();
  const shared = await registry.bootstrap({ dbPath });
  const entities = shared.kgCore.entityService;
  const relations = shared.kgCore.relationshipService;

  const create = async (type: string, name: string, data: object) => {
    const result = await entities.createEntity({ type, name, data } as any);
    expect(result.success).toBe(true);
    return result.data!.id;
  };
  const link = async (from: string, to: string, type: string) => {
    const result = await relations.createRelation({ from, to, type });
    expect(result.success).toBe(true);
  };

  const company = await create('Company', 'Analytical Engines', {
    name: 'Analytical Engines',
  });
  const ada = await create('Contact', 'Ada Lovelace', {
    first_name: 'Ada',
    last_name: 'Lovelace',
    email: 'ada@analytical.example',
    job_title: 'Engineer',
  });
  const grace = await create('Contact', 'Grace Hopper', {
    first_name: 'Grace',
    last_name: 'Hopper',
    email: 'grace@navy.example',
    phone: '+1 555 0100',
  });
  const alan = await create('Contact', 'Alan Turing', {
    first_name: 'Alan',
    last_name: 'Turing',
  });
  const linkedinOnly = await create('Contact', 'Linus Only', {
    first_name: 'Linus',
    last_name: 'Only',
    email: 'linus@analytical.example',
    phone: '+1 555 0101',
  });
  const barbara = await create('Contact', 'Barbara Liskov', {
    first_name: 'Barbara',
    last_name: 'Liskov',
    email: 'barbara@mit.example',
    phone: '+1 555 0102',
    linkedin_url: 'https://www.linkedin.com/in/barbara',
    job_title: 'Professor',
  });
  const complete = await create('Contact', 'Katherine Johnson', {
    first_name: 'Katherine',
    last_name: 'Johnson',
    email: 'katherine@nasa.example',
    phone: '+1 555 0103',
    linkedin_url: 'https://www.linkedin.com/in/katherine',
    job_title: 'Mathematician',
  });
  const deleted = await create('Contact', 'Gone Contact', {
    first_name: 'Gone',
  });

  await link(ada, company, 'works_at');
  await link(linkedinOnly, company, 'works_at');
  await link(complete, company, 'works_at');
  await link(barbara, complete, 'knows');
  expect((await entities.deleteEntity(deleted)).success).toBe(true);

  // Dismissed in the app (49.4): an immutable gap_disposition observation.
  const insights = new InsightsService(
    shared.infrastructure.db as any,
    entities,
    shared.kgCore.searchService,
    relations
  );
  await insights.initialize();
  const dismissed = await insights.recordGapDisposition({
    entity_id: ada,
    gap_type: 'missing_phone',
    action: 'dismiss',
  });
  expect(dismissed.success, dismissed.error).toBe(true);

  await seedLegacyGrant(shared);
  await registry.shutdown();
  return {
    ada,
    grace,
    alan,
    linkedinOnly,
    barbara,
    complete,
    company,
    deleted,
  };
}

describe('MCP gap-analysis — read-only (another process holds the lock)', () => {
  let tmpDir: string;
  let dbPath: string;
  let ids: Seeded;
  let services: ServiceContainer;
  let client: Client;
  const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string>> = {};

  const callRaw = async (name: string, args: Record<string, unknown>) =>
    (await client.callTool({ name, arguments: args })) as ToolResult;

  const call = async (name: string, args: Record<string, unknown>) => {
    const result = await callRaw(name, args);
    expect(result.isError, result.content[0]?.text).toBeFalsy();
    return JSON.parse(result.content[0].text);
  };

  const gapTypes = async (contact_id: string): Promise<string[]> =>
    (await call('gap-analysis', { contact_id })).gaps.map(
      (g: Gap) => g.gap_type
    );

  beforeAll(async () => {
    for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-mcp-gap-analysis-'));
    dbPath = path.join(tmpDir, 'database.db');
    process.env.DATABASE_ENCRYPTION = 'false';
    process.env.PERSONALFLOW_NOTES_DIR = path.join(tmpDir, 'notes');

    delete process.env.PERSONALFLOW_MCP;
    ids = await seed(dbPath);

    fs.writeFileSync(
      writerLockPath(dbPath),
      JSON.stringify({
        pid: process.ppid,
        holder: 'electron',
        started_at: new Date().toISOString(),
      })
    );

    process.env.PERSONALFLOW_MCP = '1';
    vi.spyOn(console, 'error').mockImplementation(() => {});
    services = await headlessInit(dbPath);
    expect(services.db.isReadOnly()).toBe(true);
    expect(services.insightsService).toBeDefined();
    setMcpWriterLockDbPath(services.db.getDbPath());

    const server = new McpServer({ name: 'personalflow', version: 'test' });
    const gate = headlessGate(services);
    registerCatalog(server, services, gate, 'full');
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: 'test-agent', version: 'test' });
    await server.connect(serverSide);
    await client.connect(clientSide);
  });

  afterAll(async () => {
    await client?.close();
    await services?.db.close();
    vi.restoreAllMocks();
    setMcpWriterLockDbPath(null);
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

  it('is listed with read consent and no AI provider', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toContain('gap-analysis');
  });

  describe('per contact', () => {
    it('returns the seeded gap types in severity order', async () => {
      expect(await gapTypes(ids.alan)).toEqual([
        'orphan',
        'missing_email',
        'incomplete_role',
        'missing_phone',
      ]);
      expect(await gapTypes(ids.grace)).toEqual(['orphan', 'incomplete_role']);
      expect(await gapTypes(ids.barbara)).toEqual(['missing_company_relation']);
      // Story 89.4: the missing LinkedIn profile is never reported.
      expect(await gapTypes(ids.linkedinOnly)).toEqual([]);
    });

    it('returns full signals with the contact id', async () => {
      const result = await call('gap-analysis', { contact_id: ids.barbara });
      expect(result).toEqual({
        contact_id: ids.barbara,
        gaps: [
          expect.objectContaining({
            entity_id: ids.barbara,
            gap_type: 'missing_company_relation',
            severity: 'medium',
            confidence: 1,
            days_since: null,
            description: expect.any(String),
            recommended_action: expect.any(String),
          }),
        ],
        // Story 72.4: the envelope of the default legacy grant.
        via: 'PersonalFLOW',
        entity_refs: [{ id: ids.barbara, type: 'Contact' }],
        omitted_fields: ['email', 'phone', 'notes', 'observations'],
        summaries_only: false,
      });
    });

    it('returns an empty list for a contact with nothing missing', async () => {
      expect(await call('gap-analysis', { contact_id: ids.complete })).toEqual({
        contact_id: ids.complete,
        gaps: [],
        via: 'PersonalFLOW',
        entity_refs: [{ id: ids.complete, type: 'Contact' }],
        omitted_fields: ['email', 'phone', 'notes', 'observations'],
        summaries_only: false,
      });
    });

    it('hides the gap the user dismissed in the app', async () => {
      // Phone dismissed; LinkedIn is a hidden source (Story 89.4).
      expect(await gapTypes(ids.ada)).toEqual([]);
    });

    it.each([
      ['unknown', () => 'no-such-contact'],
      ['soft-deleted', () => ids.deleted],
      ['non-Contact', () => ids.company],
    ])('reports an %s id as an error naming it', async (_label, id) => {
      const result = await callRaw('gap-analysis', { contact_id: id() });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain(id());
      // The server keeps serving.
      expect(await gapTypes(ids.barbara)).toEqual(['missing_company_relation']);
    });
  });

  describe('graph-wide', () => {
    it('counts a dismissed gap in total but not in open', async () => {
      const result = await call('gap-analysis', {});

      // ada (dismissed), grace has a phone, alan has none.
      expect(result.counts.missing_phone).toEqual({ total: 2, open: 1 });
      // Story 89.4: no key for a gap tied to a hidden source.
      expect(result.counts).not.toHaveProperty('missing_linkedin');
      expect(result.counts.orphan).toEqual({ total: 2, open: 2 });
      expect(result.counts.missing_company_relation).toEqual({
        total: 1,
        open: 1,
      });
      expect(result).not.toHaveProperty('relation_provenance');
      expect(result).not.toHaveProperty('contacts_missing_info');
    });

    it('matches crm-summary orphan_contacts', async () => {
      const gaps = await call('gap-analysis', {});
      const summary = await call('crm-summary', {});

      expect(gaps.counts.orphan.total).toBe(summary.orphan_contacts);
    });

    it('pages the list and reports has_more', async () => {
      const first = await call('gap-analysis', { page: 1, page_size: 2 });
      expect(first).toMatchObject({
        page: 1,
        page_size: 2,
        // alan, grace, barbara; ada's only open gap is missing_linkedin.
        total_contacts: 3,
        has_more: true,
      });
      expect(first.contacts).toHaveLength(2);

      const last = await call('gap-analysis', { page: 2, page_size: 2 });
      expect(last).toMatchObject({ page: 2, has_more: false });
      expect(last.contacts).toHaveLength(1);
    });

    it('rejects paging out of range', async () => {
      for (const args of [{ page: 0 }, { page_size: 51 }, { page: 1.5 }]) {
        const result = await callRaw('gap-analysis', args);
        expect(result.isError, JSON.stringify(args)).toBe(true);
      }
    });
  });

  // 49.5 AC6 / Task 4.2: the agent and the app's What to Fix list agree.
  it('lists exactly the contacts per-contact analysis reports', async () => {
    const perContact = new Map<string, string[]>();
    for (const id of currentContactIds(dbPath)) {
      const types = await gapTypes(id);
      if (types.length > 0) perContact.set(id, types);
    }

    const listed = new Map<string, string[]>();
    for (let page = 1; ; page++) {
      const result = await call('gap-analysis', { page, page_size: 2 });
      for (const contact of result.contacts) {
        expect(contact.gaps[0]).not.toHaveProperty('entity_id');
        listed.set(
          contact.entity_id,
          contact.gaps.map((g: Gap) => g.gap_type)
        );
      }
      if (!result.has_more) break;
    }

    expect([...perContact.keys()].sort()).toEqual([...listed.keys()].sort());
    // ids.complete (no gaps) and ids.ada's dismissed phone keep them honest.
    expect(perContact.has(ids.complete)).toBe(false);
    expect(perContact.has(ids.ada)).toBe(false);
    // Story 89.4: no listed contact carries a hidden-source gap.
    for (const [id, types] of listed) {
      expect(types, id).toEqual(perContact.get(id));
      expect(types, id).not.toContain('missing_linkedin');
    }
  });

  it('wrote nothing', async () => {
    const before = rowCounts(dbPath);
    await call('gap-analysis', {});
    await call('gap-analysis', { contact_id: ids.ada });
    expect(rowCounts(dbPath)).toEqual(before);
  });
});
