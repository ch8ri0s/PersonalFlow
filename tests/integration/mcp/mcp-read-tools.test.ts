/**
 * find-duplicates, get-network, and get-contact against real SQLite.
 *
 * These read tools passed their unit tests while failing (or silently
 * returning empty data) on every real call: they invoked service methods
 * that do not exist (`scanForDuplicates`, `findDuplicatesForEntity`,
 * `relationshipService.getRelations`), and the unit tests mocked exactly
 * those methods. These tests drive the real composition root through an
 * in-memory MCP client, so a call to a method the services do not have
 * fails here.
 *
 * Both are `read` tools, so they also run with another process holding the
 * writer lock — the read-only connection turns any hidden write into an
 * error, and the row-count assertions catch a write that slips through.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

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
  ada: string;
  adaDuplicate: string;
  grace: string;
  alan: string;
  company: string;
}

type ToolResult = { isError?: boolean; content: Array<{ text: string }> };

function rowCounts(dbPath: string): Record<string, number> {
  const raw = new Database(dbPath, { readonly: true });
  try {
    const count = (table: string) =>
      (raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number })
        .n;
    return {
      entities: count('entities'),
      relations: count('relations'),
      duplicate_suggestions: count('duplicate_suggestions'),
    };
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

  const ada = await create('Contact', 'Ada Lovelace', {
    first_name: 'Ada',
    last_name: 'Lovelace',
    email: 'ada@analytical.example',
  });
  const adaDuplicate = await create('Contact', 'Ada Lovelace', {
    first_name: 'Ada',
    last_name: 'Lovelace',
    email: 'ada@analytical.example',
  });
  const grace = await create('Contact', 'Grace Hopper', {
    first_name: 'Grace',
    last_name: 'Hopper',
    email: 'grace@navy.example',
  });
  const alan = await create('Contact', 'Alan Turing', {
    first_name: 'Alan',
    last_name: 'Turing',
    email: 'alan@bletchley.example',
  });
  const company = await create('Company', 'Analytical Engines', {
    name: 'Analytical Engines',
  });

  // Attribute links, not connections — get-network must not list these.
  const adaEmail = await create('Email', 'ada@analytical.example', {
    address: 'ada@analytical.example',
  });
  const tag = await create('Tag', 'mathematics', { name: 'mathematics' });
  await link(ada, adaEmail, 'has_email');
  await link(ada, tag, 'tagged_with');

  await link(ada, grace, 'knows');
  await link(grace, alan, 'knows');
  await link(ada, company, 'works_at');

  // Story 72.4: these tests pin each tool's full payload (nothing redacted).
  await seedLegacyGrant(shared, { redacted_fields: [] });
  await registry.shutdown();
  return { ada, adaDuplicate, grace, alan, company };
}

describe.each([
  ['writable (MCP holds the lock)', false],
  ['read-only (another process holds the lock)', true],
])('MCP read tools — %s', (_label, otherProcessHoldsLock) => {
  let tmpDir: string;
  let dbPath: string;
  let ids: Seeded;
  let services: ServiceContainer;
  let client: Client;
  const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string>> = {};

  const call = async (name: string, args: Record<string, unknown>) => {
    const result = (await client.callTool({
      name,
      arguments: args,
    })) as ToolResult;
    expect(result.isError, result.content[0]?.text).toBeFalsy();
    return JSON.parse(result.content[0].text);
  };

  beforeEach(async () => {
    for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-mcp-read-tools-'));
    dbPath = path.join(tmpDir, 'database.db');
    process.env.DATABASE_ENCRYPTION = 'false';
    process.env.PERSONALFLOW_NOTES_DIR = path.join(tmpDir, 'notes');

    delete process.env.PERSONALFLOW_MCP;
    ids = await seed(dbPath);

    if (otherProcessHoldsLock) {
      fs.writeFileSync(
        writerLockPath(dbPath),
        JSON.stringify({
          pid: process.ppid,
          holder: 'electron',
          started_at: new Date().toISOString(),
        })
      );
    }

    process.env.PERSONALFLOW_MCP = '1';
    vi.spyOn(console, 'error').mockImplementation(() => {});
    services = await headlessInit(dbPath);
    expect(services.db.isReadOnly()).toBe(otherProcessHoldsLock);
    setMcpWriterLockDbPath(services.db.getDbPath());

    const server = new McpServer({ name: 'personalflow', version: 'test' });
    const gate = headlessGate(services);
    registerCatalog(server, services, gate, 'full');
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: 'test-agent', version: 'test' });
    await server.connect(serverSide);
    await client.connect(clientSide);
  });

  afterEach(async () => {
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

  describe('find-duplicates', () => {
    it('finds the duplicate pair across the whole graph without writing', async () => {
      const before = rowCounts(dbPath);

      const result = await call('find-duplicates', {});

      expect(result.total_pairs).toBe(1);
      expect(result.truncated).toBe(false);
      const [pair] = result.pairs;
      expect(pair.contacts.map((c: { id: string }) => c.id).sort()).toEqual(
        [ids.ada, ids.adaDuplicate].sort()
      );
      expect(pair.contacts[0]).toMatchObject({
        first_name: 'Ada',
        last_name: 'Lovelace',
      });
      expect(pair.confidence).toBeGreaterThanOrEqual(0.65);
      expect(pair.match_reasons.length).toBeGreaterThan(0);

      // A read tool: the scan must not persist into the review queue.
      expect(rowCounts(dbPath)).toEqual(before);
    });

    it('limits the result to pairs that involve the given contact', async () => {
      const forAda = await call('find-duplicates', { contact_id: ids.ada });
      expect(forAda.total_pairs).toBe(1);

      const forGrace = await call('find-duplicates', { contact_id: ids.grace });
      expect(forGrace).toMatchObject({ pairs: [], total_pairs: 0 });
    });

    it('reports an unknown contact instead of an empty result', async () => {
      const result = (await client.callTool({
        name: 'find-duplicates',
        arguments: { contact_id: 'no-such-contact' },
      })) as ToolResult;

      expect(result.isError).toBe(true);
      // Story 72.5: the pre-tool id check answers for every unknown id.
      expect(result.content[0].text).toBe(
        'No PersonalFLOW record with id `no-such-contact` was found.'
      );
    });
  });

  describe('get-contact', () => {
    it('returns emails from has_email and network ties, not attribute links', async () => {
      const before = rowCounts(dbPath);

      const result = await call('get-contact', { id: ids.ada });

      expect(result.contact).toMatchObject({
        id: ids.ada,
        first_name: 'Ada',
        last_name: 'Lovelace',
      });
      expect(result.contact.emails).toEqual(['ada@analytical.example']);
      const types = result.relationships.map((r: { type: string }) => r.type);
      expect(types).toContain('knows');
      expect(types).toContain('works_at');
      expect(types).not.toContain('has_email');
      expect(types).not.toContain('tagged_with');
      expect(result.stats.total_relationships).toBe(
        result.relationships.length
      );
      expect(rowCounts(dbPath)).toEqual(before);
    });
  });

  describe('get-network', () => {
    it('returns direct connections at depth 1 with their entity type', async () => {
      const before = rowCounts(dbPath);

      const result = await call('get-network', { contact_id: ids.ada });

      expect(result.center).toMatchObject({ id: ids.ada, first_name: 'Ada' });
      const byId = Object.fromEntries(
        result.connections.map((c: any) => [c.contact.id, c])
      );
      expect(Object.keys(byId).sort()).toEqual([ids.company, ids.grace].sort());
      expect(byId[ids.grace]).toMatchObject({
        degree: 1,
        relationship: { type: 'knows' },
        contact: { type: 'Contact', first_name: 'Grace', last_name: 'Hopper' },
      });
      expect(byId[ids.company]).toMatchObject({
        degree: 1,
        relationship: { type: 'works_at' },
        contact: { type: 'Company', name: 'Analytical Engines' },
      });
      expect(result.total).toBe(2);
      expect(rowCounts(dbPath)).toEqual(before);
    });

    it('adds friends-of-friends at depth 2 without repeating anyone', async () => {
      const result = await call('get-network', {
        contact_id: ids.ada,
        depth: 2,
      });

      const degrees = Object.fromEntries(
        result.connections.map((c: any) => [c.contact.id, c.degree])
      );
      expect(degrees).toEqual({
        [ids.grace]: 1,
        [ids.company]: 1,
        [ids.alan]: 2,
      });
      expect(degrees[ids.ada]).toBeUndefined();
    });

    it('reports an unknown contact', async () => {
      const result = (await client.callTool({
        name: 'get-network',
        arguments: { contact_id: 'no-such-contact' },
      })) as ToolResult;

      expect(result.isError).toBe(true);
      // Story 72.5: the pre-tool id check answers for every unknown id.
      expect(result.content[0].text).toBe(
        'No PersonalFLOW record with id `no-such-contact` was found.'
      );
    });
  });
});
