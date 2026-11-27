/**
 * add-contact / update-contact against real SQLite.
 *
 * Story 77.4: add-contact on the headless server queues a contact proposal
 * (legacy `mcp-agent` source) and creates nothing; an email the graph
 * already has is refused `already_contact`. update-contact advertised
 * "Replace all emails" but wrote `properties.emails` through
 * `updateEntity`. Both share one composition-root harness so a mismatched
 * option or write path fails here.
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

import { headlessInit } from '../../../src/mcp/headlessInit';
import { setMcpWriterLockDbPath } from '../../../src/mcp/consent';
import { headlessGate, seedLegacyGrant } from './legacyHostGrant';
import { registerCatalog } from '../../../src/mcp/catalog/registerCatalog';
import type { ServiceContainer } from '../../../src/mcp/types';

const ENV_KEYS = [
  'PERSONALFLOW_MCP',
  'DATABASE_ENCRYPTION',
  'PERSONALFLOW_NOTES_DIR',
] as const;

type ToolResult = { isError?: boolean; content: Array<{ text: string }> };

function countContacts(dbPath: string): number {
  const raw = new Database(dbPath, { readonly: true });
  try {
    return (
      raw
        .prepare(
          `SELECT COUNT(*) AS n FROM entities
           WHERE type = 'Contact' AND is_current = 1`
        )
        .get() as { n: number }
    ).n;
  } finally {
    raw.close();
  }
}

function currentWorksAtNames(dbPath: string, contactId: string): string[] {
  const raw = new Database(dbPath, { readonly: true });
  try {
    const rows = raw
      .prepare(
        `SELECT COALESCE(e.name, json_extract(e.properties, '$.name')) AS name
         FROM relations r
         JOIN entities e ON e.id = r.to_entity_id
         WHERE r.from_entity_id = ?
           AND r.relation_type = 'works_at'
           AND r.is_current = 1
           AND e.is_current = 1
           AND COALESCE(json_extract(r.properties, '$.is_current'), 1) = 1`
      )
      .all(contactId) as Array<{ name: string | null }>;
    return rows
      .map((row) => row.name)
      .filter((name): name is string => Boolean(name));
  } finally {
    raw.close();
  }
}

function taggedWithNames(dbPath: string, contactId: string): string[] {
  const raw = new Database(dbPath, { readonly: true });
  try {
    const rows = raw
      .prepare(
        `SELECT COALESCE(e.name, json_extract(e.properties, '$.name')) AS name
         FROM relations r
         JOIN entities e ON e.id = r.to_entity_id
         WHERE r.from_entity_id = ?
           AND r.relation_type = 'tagged_with'
           AND r.is_current = 1
           AND e.is_current = 1`
      )
      .all(contactId) as Array<{ name: string | null }>;
    return rows
      .map((row) => row.name)
      .filter((name): name is string => Boolean(name));
  } finally {
    raw.close();
  }
}

function emailAddresses(dbPath: string, contactId: string): string[] {
  const raw = new Database(dbPath, { readonly: true });
  try {
    const rows = raw
      .prepare(
        `SELECT json_extract(e.properties, '$.address') AS address
         FROM relations r
         JOIN entities e ON e.id = r.to_entity_id
         WHERE r.from_entity_id = ?
           AND r.relation_type = 'has_email'
           AND r.is_current = 1
           AND e.is_current = 1`
      )
      .all(contactId) as Array<{ address: string | null }>;
    return rows
      .map((row) => row.address)
      .filter((address): address is string => Boolean(address));
  } finally {
    raw.close();
  }
}

describe('MCP contact write tools', () => {
  let tmpDir: string;
  let dbPath: string;
  let services: ServiceContainer;
  let client: Client;
  let existingId: string;
  const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string>> = {};

  const call = async (name: string, args: Record<string, unknown>) => {
    const result = (await client.callTool({
      name,
      arguments: args,
    })) as ToolResult;
    return {
      result,
      data: result.content[0]?.text ? JSON.parse(result.content[0].text) : null,
    };
  };

  beforeEach(async () => {
    for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-mcp-add-contact-'));
    dbPath = path.join(tmpDir, 'database.db');
    process.env.DATABASE_ENCRYPTION = 'false';
    process.env.PERSONALFLOW_NOTES_DIR = path.join(tmpDir, 'notes');
    process.env.PERSONALFLOW_MCP = '1';
    vi.spyOn(console, 'error').mockImplementation(() => {});

    services = await headlessInit(dbPath);
    expect(services.db.isReadOnly()).toBe(false);
    setMcpWriterLockDbPath(services.db.getDbPath());

    const seeded = await services.contactWorkflowService.createContact({
      contact_data: {
        first_name: 'Ada',
        last_name: 'Lovelace',
        entity_type: 'Contact',
        emails: [
          {
            address: 'ada@analytical.example',
            type: 'other',
            is_primary: true,
          },
        ],
      },
      auto_deduplicate: false,
      skip_deduplication: true,
      create_relations: true,
    });
    expect(seeded.success).toBe(true);
    existingId = seeded.data!.contact!.id;

    // Story 72.4: these tests pin each tool's full payload (nothing redacted).
    await seedLegacyGrant(services, { redacted_fields: [] });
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

  function suggestionRows(): Array<{
    id: string;
    source_context: string;
    payload: string;
  }> {
    const raw = new Database(dbPath, { readonly: true });
    try {
      return raw
        .prepare(
          `SELECT id, source_context, payload FROM ai_suggestions
           WHERE suggestion_type = 'contact' ORDER BY created_at`
        )
        .all() as Array<{
        id: string;
        source_context: string;
        payload: string;
      }>;
    } finally {
      raw.close();
    }
  }

  it('refuses already_contact for an email the graph already has, whatever duplicate_handling says (Story 77.4)', async () => {
    const before = countContacts(dbPath);

    for (const duplicate_handling of ['check', 'create_anyway']) {
      const { result, data } = await call('add-contact', {
        first_name: 'Ada',
        last_name: 'Lovelace',
        emails: ['ada@analytical.example'],
        duplicate_handling,
      });

      expect(result.isError, result.content[0]?.text).toBeFalsy();
      expect(data.result).toBe('refused');
      expect(data.reason).toBe('already_contact');
      expect(data.contact.id).toBe(existingId);
    }
    expect(countContacts(dbPath)).toBe(before);
    expect(suggestionRows()).toEqual([]);
  });

  it('headless propose: queues a proposal under mcp-agent and creates no contact (Story 77.4)', async () => {
    const before = countContacts(dbPath);

    const { result, data } = await call('add-contact', {
      first_name: 'Grace',
      last_name: 'Hopper',
      emails: ['grace@navy.example'],
      phones: ['+1 202 555 0100'],
      company: 'US Navy',
      note: 'Invented the first compiler.',
      duplicate_handling: 'create_anyway',
    });

    expect(result.isError, result.content[0]?.text).toBeFalsy();
    expect(data.result).toBe('proposed');
    expect(countContacts(dbPath)).toBe(before);

    const rows = suggestionRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(data.suggestion_id);
    expect(rows[0].source_context).toBe('mcp-agent');
    const payload = JSON.parse(rows[0].payload);
    expect(payload).toMatchObject({
      first_name: 'Grace',
      last_name: 'Hopper',
      email: 'grace@navy.example',
      phones: ['+1 202 555 0100'],
      company: { company_name: 'US Navy' },
      note: 'Invented the first compiler.',
    });
    expect(payload).not.toHaveProperty('provenance');

    // The same email again waits on the first proposal.
    const again = await call('add-contact', {
      first_name: 'Grace',
      emails: ['GRACE@navy.example'],
    });
    expect(again.data).toMatchObject({
      result: 'refused',
      reason: 'already_pending',
      suggestion_id: data.suggestion_id,
    });
    expect(suggestionRows()).toHaveLength(1);
  });

  it('headless: a near-duplicate without an email is proposed flagged, never refused (Story 77.4)', async () => {
    const { data } = await call('add-contact', {
      first_name: 'Ada',
      last_name: 'Lovelace',
    });

    expect(data.result).toBe('proposed');
    expect(data.possible_duplicate_of).toBe(existingId);
    expect(countContacts(dbPath)).toBe(1);
  });

  it('moves the live has_email relation to the new address', async () => {
    expect(emailAddresses(dbPath, existingId)).toEqual([
      'ada@analytical.example',
    ]);

    const { result, data } = await call('update-contact', {
      id: existingId,
      emails: ['ada@new.example'],
    });

    expect(result.isError, result.content[0]?.text).toBeFalsy();
    expect(data.contact.emails).toEqual(['ada@new.example']);
    expect(emailAddresses(dbPath, existingId)).toEqual(['ada@new.example']);

    const { data: profile } = await call('get-contact', { id: existingId });
    expect(profile.contact.emails).toEqual(['ada@new.example']);
  });

  it('rotates works_at when company is updated', async () => {
    expect(currentWorksAtNames(dbPath, existingId)).toEqual([]);

    const { result, data } = await call('update-contact', {
      id: existingId,
      company: 'Analytical Engines',
    });

    expect(result.isError, result.content[0]?.text).toBeFalsy();
    expect(data.contact.company).toBe('Analytical Engines');
    expect(currentWorksAtNames(dbPath, existingId)).toEqual([
      'Analytical Engines',
    ]);

    const { result: second, data: secondData } = await call('update-contact', {
      id: existingId,
      company: 'Royal Society',
    });
    expect(second.isError, second.content[0]?.text).toBeFalsy();
    expect(secondData.contact.company).toBe('Royal Society');
    expect(currentWorksAtNames(dbPath, existingId)).toEqual(['Royal Society']);
  });

  it('dual-writes tagged_with when tags are replaced', async () => {
    expect(taggedWithNames(dbPath, existingId)).toEqual([]);

    const { result, data } = await call('update-contact', {
      id: existingId,
      tags: ['vip', 'mathematician'],
    });

    expect(result.isError, result.content[0]?.text).toBeFalsy();
    expect(data.contact.tags).toEqual(['vip', 'mathematician']);
    expect(taggedWithNames(dbPath, existingId).sort()).toEqual([
      'mathematician',
      'vip',
    ]);
  });
});
