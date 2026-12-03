// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.4 on the headless path, through a real McpServer + Client: the
 * `legacy-unnamed` grant's redaction settings, read fresh by the gate on
 * every call, drive the response filter, and every result (refusals and
 * errors included) carries the `_meta` marker end to end.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.unmock('fs');

import { createHeadlessHostGate } from '../../../../src/mcp/hostGrantGate';
import { getCatalogEntry } from '../../../../src/mcp/catalog';
import { registerCatalogEntry } from '../../../../src/mcp/catalog/registerCatalog';
import { DEFAULT_REDACTED_FIELDS } from '../../../../src/shared/agentSurface/agentHostGrant';
import {
  HANDLER_FAILED_MESSAGE,
  readAgentErrorCode,
} from '../../../../src/shared/agentSurface/agentSurfaceTypes';
import { withLegacyAgentReads } from '../plugins/legacyAgentReads';
import {
  startCatalogServer,
  type CatalogTestServer,
} from './catalogTestServer';

type Json = Record<string, any>;

const ALEX = {
  id: '11111111-1111-4111-8111-111111111111',
  type: 'Contact',
  properties: {
    first_name: 'Alex',
    last_name: 'Rivera',
    company: 'Acme Corp',
    job_title: 'VP Engineering',
    tags: [],
    emails: [{ address: 'alex@acme.example' }],
    phones: [{ number: '+41 79 000 00 01' }],
  },
};

/** The live `legacy-unnamed` row: tests mutate it between calls. */
function grantRow() {
  return {
    host_id: 'legacy-unnamed',
    display_name: null,
    tool_modes: {} as Record<string, string>,
    merge_mode: 'off' as const,
    redacted_fields: [...DEFAULT_REDACTED_FIELDS] as string[] | null,
    summaries_only: false as boolean | null,
    created_at: 't',
    updated_at: 't',
  };
}

describe('headless response filter (Story 72.4)', () => {
  let running: CatalogTestServer | null = null;
  let row: ReturnType<typeof grantRow>;

  afterEach(async () => {
    await running?.close();
    running = null;
  });

  async function start(extra: Record<string, unknown> = {}) {
    row = grantRow();
    running = await startCatalogServer({
      gate: createHeadlessHostGate({
        readState: async () => ({ state: 'enabled', row: { ...row } }),
      }),
      services: {
        searchService: {
          search: vi.fn(async () => ({ success: true, data: [ALEX] })),
        },
        contactWorkflowService: {
          createContact: vi.fn(async () => ({
            success: true,
            data: { contact: ALEX, was_merged: false, created_relations: [] },
          })),
          addNote: vi.fn(),
        },
        ...extra,
      },
    });
    return running;
  }

  const body = (result: any): Json => JSON.parse(result.content[0].text);
  const findContacts = () =>
    running!.client.callTool({
      name: 'find-contacts',
      arguments: { query: 'Alex' },
    });

  it('default legacy grant: no email crosses; envelope and _meta marker', async () => {
    await start();
    const result = await findContacts();
    expect(result._meta).toEqual({ via: 'PersonalFLOW' });
    const payload = body(result);
    expect(payload.contacts[0]).toEqual({
      id: ALEX.id,
      first_name: 'Alex',
      last_name: 'Rivera',
      company: 'Acme Corp',
      job_title: 'VP Engineering',
      tags: [],
    });
    expect(payload.omitted_fields).toEqual([
      'email',
      'phone',
      'notes',
      'observations',
    ]);
    expect(payload.entity_refs).toEqual([{ id: ALEX.id, type: 'Contact' }]);
    expect(payload.via).toBe('PersonalFLOW');
  });

  it('add-contact: an already_contact echo is redacted like a read (Story 77.4)', async () => {
    await start({
      searchService: {
        search: vi.fn(async () => ({ success: true, data: [ALEX] })),
        findByEmail: vi.fn(async () => ({
          success: true,
          data: [{ id: 'email-1', type: 'Email' }],
        })),
      },
      relationshipService: {
        queryRelations: vi.fn(async () => ({
          success: true,
          data: [{ from_entity_id: ALEX.id, to_entity_id: 'email-1' }],
        })),
      },
      entityService: {
        getEntity: vi.fn(async () => ({ success: true, data: ALEX })),
      },
      aiSuggestionRepository: {
        findWithOptions: vi.fn(async () => []),
        create: vi.fn(),
        createWithinPendingCap: vi.fn(),
      },
      suggestionBlocklist: {
        findBlockedEmails: vi.fn(async () => new Set<string>()),
      },
      proposalDuplicateMatcher: {
        findPossibleDuplicate: vi.fn(async () => null),
      },
    });
    const result = await running!.client.callTool({
      name: 'add-contact',
      arguments: {
        first_name: 'Alex',
        last_name: 'Rivera',
        emails: ['alex@acme.example'],
        phones: ['+41 79 000 00 01'],
        duplicate_handling: 'create_anyway',
      },
    });
    expect(result.isError).toBeFalsy();
    const text = (result.content as { text: string }[])[0].text;
    expect(text).not.toContain('alex@acme.example');
    expect(text).not.toContain('+41 79 000 00 01');
    expect(body(result)).toMatchObject({
      result: 'refused',
      reason: 'already_contact',
      contact: { id: ALEX.id, first_name: 'Alex' },
    });
  });

  it('a change in the app applies to the next call (fresh read)', async () => {
    await start();
    expect(body(await findContacts()).summaries_only).toBe(false);
    row.summaries_only = true;
    row.redacted_fields = [];
    const projected = body(await findContacts());
    expect(projected.summaries_only).toBe(true);
    expect(projected.omitted_fields).toEqual([]);
    expect(projected.contacts[0]).toEqual({
      id: ALEX.id,
      type: 'Contact',
      name: 'Alex Rivera',
      company: 'Acme Corp',
      summary: 'VP Engineering at Acme Corp',
    });
  });

  it('malformed stored values: strict settings, call served, logged once on stderr', async () => {
    const stderr = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await start();
      row.redacted_fields = null;
      row.summaries_only = null;
      const first = await findContacts();
      await findContacts();
      expect(first.isError).toBeFalsy();
      expect(body(first).summaries_only).toBe(true);
      expect(body(first).omitted_fields).toEqual([
        'email',
        'phone',
        'notes',
        'observations',
      ]);
      const lines = stderr.mock.calls
        .map((call) => call.join(' '))
        .filter((line) => line.includes('[agent-filter]'));
      expect(lines).toHaveLength(2);
    } finally {
      stderr.mockRestore();
    }
  });

  it('refusals and unavailable tools carry the marker and keep their text', async () => {
    await start();
    row.tool_modes['find-contacts'] = 'off';
    const off = await findContacts();
    expect(readAgentErrorCode(off)).toBe('TOOL_OFF');
    expect(off._meta).toEqual({ via: 'PersonalFLOW' });
    const retired = await running!.client.callTool({
      name: 'delete-contact',
      arguments: {},
    });
    expect(readAgentErrorCode(retired)).toBe('NOT_AVAILABLE_TO_HOSTS');
    expect(retired._meta).toEqual({ via: 'PersonalFLOW' });
  });

  it('a gate without admit gets the strictest settings (fail closed)', async () => {
    row = grantRow();
    running = await startCatalogServer({
      gate: { check: async () => null },
      services: {
        searchService: {
          search: vi.fn(async () => ({ success: true, data: [ALEX] })),
        },
      },
    });
    const payload = body(await findContacts());
    expect(payload.summaries_only).toBe(true);
    expect(payload.omitted_fields).toEqual([
      'email',
      'phone',
      'notes',
      'observations',
    ]);
  });
});

describe('headless failures and SDK answers carry the marker (Story 72.4 review)', () => {
  let running: CatalogTestServer | null = null;

  afterEach(async () => {
    await running?.close();
    running = null;
  });

  it('a throwing gate gives the generic failure, never the raw text', async () => {
    const stderr = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      running = await startCatalogServer({
        gate: {
          check: async () => null,
          admit: async () => {
            throw new Error('SQLITE_SECRET /Users/x/db.sqlite');
          },
        },
      });
      const result = await running.client.callTool({
        name: 'crm-summary',
        arguments: {},
      });
      expect(result).toMatchObject({
        isError: true,
        content: [{ type: 'text', text: HANDLER_FAILED_MESSAGE }],
        _meta: { via: 'PersonalFLOW' },
      });
      expect(JSON.stringify(result)).not.toContain('SQLITE_SECRET');
      const logged = stderr.mock.calls.map((c) => c.join(' ')).join('\n');
      expect(logged).toContain('crm-summary failed');
      expect(logged).not.toContain('SQLITE_SECRET');
    } finally {
      stderr.mockRestore();
    }
  });

  it('a throwing handler factory or handler gives the generic failure', async () => {
    const stderr = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const factories = [
        () => {
          throw new TypeError('factory SECRET');
        },
        () => async () => {
          throw new Error('handler SECRET');
        },
      ];
      for (const createHandler of factories) {
        let handler: ((args: unknown) => Promise<unknown>) | undefined;
        registerCatalogEntry(
          {
            registerTool: (_name: string, _config: unknown, fn: never) => {
              handler = fn;
            },
          } as never,
          {
            entry: getCatalogEntry('crm-summary'),
            services: withLegacyAgentReads({}) as never,
            gate: { check: async () => null },
            createHandler: createHandler as never,
          }
        );
        expect(await handler!({})).toEqual({
          content: [{ type: 'text', text: HANDLER_FAILED_MESSAGE }],
          isError: true,
          _meta: { via: 'PersonalFLOW' },
        });
      }
    } finally {
      stderr.mockRestore();
    }
  });

  it("the SDK's own argument-validation answer is marked", async () => {
    running = await startCatalogServer();
    // `id` is required: the SDK refuses before any of our wrappers run.
    const result = await running.client.callTool({
      name: 'get-contact',
      arguments: {},
    });
    expect(result.isError).toBe(true);
    expect(result._meta).toEqual({ via: 'PersonalFLOW' });
  });
});
