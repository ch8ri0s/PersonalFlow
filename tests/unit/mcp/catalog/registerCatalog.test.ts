// SPDX-License-Identifier: EUPL-1.2
/**
 * Catalog registration over a real MCP client/server pair (no database).
 *
 * Pins the I/O matrix of Story 69.3: registration lists the whole profile
 * whatever the consent; a revoked category is refused per call and audited;
 * retired and unknown names are refused with NOT_AVAILABLE_TO_HOSTS and
 * audited with the reason; `remove-relation` without `ended_on` is
 * INVALID_INPUT; and the server version comes from package.json.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

import { installAuditLogging } from '../../../../src/mcp/audit';
import {
  registerCatalog,
  notAvailableToHosts,
} from '../../../../src/mcp/registerCatalog';
import { catalogForProfile } from '../../../../src/mcp/catalog';
import { appVersion } from '../../../../src/mcp/appVersion';
import { setMcpWriterLockDbPath } from '../../../../src/mcp/consent';
import type { ToolGate } from '../../../../src/mcp/types';
import { asAgentSurface } from '../plugins/contacts/mcpToolTestHelpers';

const require_ = createRequire(import.meta.url);
const { readFileSync } = require_('node:fs');
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');

type ToolResult = {
  isError?: boolean;
  content: Array<{ type: string; text: string }>;
  structuredContent?: { error?: { code: string; message: string } };
};

function makeGate(allowed: Record<string, boolean>): ToolGate {
  return {
    allows: (c) => allowed[c] ?? false,
    check: vi.fn(async (c: string) => allowed[c] ?? false),
  };
}

function makeServices() {
  return asAgentSurface({
    entityService: {
      getEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'c-1',
          type: 'Contact',
          properties: { first_name: 'Ada', last_name: 'Lovelace' },
        },
      }),
    },
    relationshipService: {
      getEntityRelations: vi
        .fn()
        .mockResolvedValue({ success: true, data: [] }),
      queryRelations: vi.fn().mockResolvedValue({ success: true, data: [] }),
      endRelation: vi.fn().mockResolvedValue({ success: true, data: {} }),
      deleteRelation: vi.fn().mockResolvedValue({ success: true }),
    },
    contactWorkflowService: {
      addNote: vi.fn().mockResolvedValue({ success: true }),
    },
  });
}

describe('registerCatalog', () => {
  let client: Client | null;
  let audit: { logEvent: ReturnType<typeof vi.fn> };
  let services: ReturnType<typeof makeServices>;

  async function connect(
    gate: ToolGate,
    profile: 'full' | 'slim' = 'full'
  ): Promise<{ server: McpServer; names: readonly string[] }> {
    const server = new McpServer({ name: 'personalflow', version: 'test' });
    installAuditLogging(server, audit as any);
    const names = registerCatalog(server, {
      services,
      gate,
      profile,
      auditLog: audit as any,
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: 'test-agent', version: 'test' });
    await server.connect(serverSide);
    await client.connect(clientSide);
    return { server, names };
  }

  async function call(name: string, args: Record<string, unknown> = {}) {
    return (await client!.callTool({ name, arguments: args })) as ToolResult;
  }

  function auditMeta(index = 0): Record<string, unknown> {
    return JSON.parse(audit.logEvent.mock.calls[index][2].metadata_json);
  }

  beforeEach(() => {
    client = null;
    setMcpWriterLockDbPath(null);
    audit = { logEvent: vi.fn().mockResolvedValue({ success: true }) };
    services = makeServices();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(async () => {
    await client?.close();
    vi.restoreAllMocks();
  });

  it('lists the whole full profile with annotations, even with every category revoked', async () => {
    const { names } = await connect(makeGate({}));

    const { tools } = await client!.listTools();

    expect(tools.map((t) => t.name)).toEqual(
      catalogForProfile('full').map((e) => e.name)
    );
    expect(names).toEqual(tools.map((t) => t.name));
    const byName = new Map(tools.map((t) => [t.name, t]));
    expect(byName.get('get-contact')!.annotations).toEqual({
      readOnlyHint: true,
      openWorldHint: false,
    });
    expect(byName.get('remove-relation')!.annotations).toEqual({
      readOnlyHint: false,
      destructiveHint: true,
      openWorldHint: false,
    });
    expect(byName.get('add-note')!.annotations).toEqual({
      readOnlyHint: false,
      destructiveHint: false,
      openWorldHint: false,
    });
    expect(
      byName.get('remove-relation')!.inputSchema.properties
    ).toHaveProperty('ended_on');
  });

  it('serves a read call and audits it with class read', async () => {
    await connect(makeGate({ read: true, write: true }));

    const result = await call('get-contact', { id: 'c-1' });

    expect(result.isError).toBeFalsy();
    expect(JSON.parse(result.content[0].text).contact.id).toBe('c-1');
    expect(auditMeta()).toMatchObject({
      tool: 'get-contact',
      class: 'read',
      outcome: 'succeeded',
    });
  });

  it('checks consent per call: a revoked write is listed, refused and audited', async () => {
    const gate = makeGate({ read: true, write: false });
    await connect(gate);

    const result = await call('add-note', { contact_id: 'c-1', content: 'x' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(
      'disabled in PersonalFLOW Settings'
    );
    expect(gate.check).toHaveBeenCalledWith('write');
    expect(
      (services as any).contactWorkflowService.addNote
    ).not.toHaveBeenCalled();
    expect(auditMeta()).toMatchObject({
      tool: 'add-note',
      class: 'write',
      is_error: true,
    });
  });

  it('checks the read category per call too', async () => {
    await connect(makeGate({ read: false, write: true }));

    const result = await call('get-contact', { id: 'c-1' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('(read) was disabled');
    expect((services as any).entityService.getEntity).not.toHaveBeenCalled();
  });

  it.each(['delete-contact', 'merge-contacts', 'no-such-tool'])(
    'refuses %s with NOT_AVAILABLE_TO_HOSTS and audits the reason',
    async (name) => {
      await connect(makeGate({ read: true, write: true }));

      const result = await call(name, { contact_id: 'c-1', confirm: true });

      expect(result.isError).toBe(true);
      expect(result.structuredContent?.error?.code).toBe(
        'NOT_AVAILABLE_TO_HOSTS'
      );
      expect(result.content[0].text).toMatch(/^NOT_AVAILABLE_TO_HOSTS: /);
      expect(audit.logEvent).toHaveBeenCalledTimes(1);
      expect(audit.logEvent.mock.calls[0][1]).toContain(
        'not available to hosts'
      );
      expect(auditMeta()).toMatchObject({
        tool: name === 'no-such-tool' ? 'unrecognized' : name,
        class: null,
        outcome: 'refused',
        reason: 'not available to hosts',
      });
      expect(
        (services as any).relationshipService.deleteRelation
      ).not.toHaveBeenCalled();
    }
  );

  it('refuses a full-only tool in a slim session', async () => {
    const { names } = await connect(
      makeGate({ read: true, write: true }),
      'slim'
    );

    expect(names).not.toContain('add-contact');
    const result = await call('add-contact', { first_name: 'Ada' });

    expect(result.structuredContent?.error?.code).toBe(
      'NOT_AVAILABLE_TO_HOSTS'
    );
    expect(auditMeta()).toMatchObject({
      tool: 'add-contact',
      class: 'write',
      outcome: 'refused',
    });
  });

  it('ends a relation, and refuses remove-relation without ended_on as INVALID_INPUT', async () => {
    await connect(makeGate({ read: true, write: true }));

    const ended = await call('remove-relation', {
      relation_id: 'r-1',
      ended_on: '2026-06-30',
    });
    expect(JSON.parse(ended.content[0].text).mode).toBe('ended');

    const refused = await call('remove-relation', { relation_id: 'r-1' });
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent?.error?.code).toBe('INVALID_INPUT');
    expect(refused.content[0].text).toContain(
      'deleting a relation is done in the app'
    );
    const rel = (services as any).relationshipService;
    expect(rel.endRelation).toHaveBeenCalledTimes(1);
    expect(rel.deleteRelation).not.toHaveBeenCalled();
  });

  it('validates arguments against the entry schema before any handler runs', async () => {
    await connect(makeGate({ read: true, write: true }));

    const result = await call('get-contact', {});

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/Input validation error/);
    expect((services as any).entityService.getEntity).not.toHaveBeenCalled();
  });

  it('must be the first tool registration on the server', () => {
    const server = new McpServer({ name: 'personalflow', version: 'test' });
    server.registerTool('early', { description: 'x' }, async () => ({
      content: [],
    }));

    expect(() =>
      registerCatalog(server, {
        services,
        gate: makeGate({}),
        auditLog: audit as any,
      })
    ).toThrow(/first tool registration/);
  });

  it('builds the refusal from the shared agent error helper', () => {
    expect(notAvailableToHosts('x'.repeat(300)).content[0]).toMatchObject({
      type: 'text',
    });
    expect(
      (notAvailableToHosts('delete-contact') as any).structuredContent.error
        .message
    ).toContain('"delete-contact" is not available to hosts');
  });
});

describe('appVersion', () => {
  it('equals the version in package.json (serverInfo.version)', () => {
    const pkg = JSON.parse(
      readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')
    );
    expect(appVersion()).toBe(pkg.version);
    expect(appVersion()).not.toBe('0.1.0');
  });

  it('is what the server entry point stamps into serverInfo', () => {
    const server = readFileSync(join(REPO_ROOT, 'src/mcp/server.ts'), 'utf8');
    expect(server).toMatch(
      /new McpServer\(\{\s*name: 'personalflow',\s*version: appVersion\(\),/
    );
  });
});
