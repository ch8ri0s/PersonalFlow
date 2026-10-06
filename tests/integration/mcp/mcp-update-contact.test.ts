/**
 * update-contact against real SQLite.
 *
 * The tool advertised "Replace all emails" but wrote `properties.emails`
 * through `updateEntity`. Production stores emails on `has_email` relations
 * and hydrates them at read time, so the write reported success while the
 * live CRM kept the old address. These tests drive the real composition
 * root so a property-only write fails here.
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
import { loadToolGate, setMcpWriterLockDbPath } from '../../../src/mcp/consent';
import { ContactsPlugin } from '../../../src/mcp/plugins/contacts/contacts.plugin';
import type { ServiceContainer } from '../../../src/mcp/types';

const ENV_KEYS = [
  'PERSONALFLOW_MCP',
  'DATABASE_ENCRYPTION',
  'PERSONALFLOW_NOTES_DIR',
] as const;

type ToolResult = { isError?: boolean; content: Array<{ text: string }> };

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

describe('MCP update-contact email replace', () => {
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
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-mcp-update-contact-'));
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

    const server = new McpServer({ name: 'personalflow', version: 'test' });
    const gate = await loadToolGate(services.settingsService);
    const plugin = new ContactsPlugin();
    await plugin.initialize(services);
    plugin.register(server, gate);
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
});
