// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent dispatcher (Stories 70.2, 71.2): every row of the I/O matrices, the
 * fixed pipeline order, one fail-closed test per guard, and the AD-25 record
 * each call leaves.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  createAgentDispatcher,
  defaultAgentHandlerFactory,
  HANDLER_FAILED_MESSAGE,
  type AgentHandlerFactory,
} from '../../../../../src/electron/main/agentDispatcher/agentDispatcher';
import type {
  AgentCallAuditor,
  AgentCallGate,
  AgentRateLimiter,
  AgentResponseFilter,
} from '../../../../../src/electron/main/agentDispatcher/dispatcherSeams';
import {
  LEDGER_SERVED_CLASSES,
  LEDGER_SERVED_WRITE_TOOLS,
  isLedgerServed,
  ledgerCatalog,
} from '../../../../../src/electron/main/agentDispatcher/ledgerCatalog';
import { renderServerInstructions } from '../../../../../src/mcp/catalog/serverInstructions';
import {
  AGENT_CATALOG,
  getCatalogEntry,
  type AgentCatalogEntry,
} from '../../../../../src/mcp/catalog';
import {
  agentErrorResult,
  readAgentErrorCode,
} from '../../../../../src/shared/agentSurface/agentSurfaceTypes';
import type { AgentLedgerCallHandler } from '../../../../../src/electron/main/agentLedger';
import { createHostGrantGate } from '../../../../../src/electron/main/agentDispatcher/hostGrantGate';
import {
  FULL_CONTEXT,
  fakeGrants,
  fakeSettings,
  manualScheduler,
  memoryKeychain,
  marked,
  parseText,
  recordingAuditSink,
  stubPack,
  testAuditor,
} from './dispatcherTestKit';

const OK = { content: [{ type: 'text' as const, text: '{"ok":true}' }] };
/** Story 77.1: what every tool call carries besides its arguments. */
const CALL_CONTEXT = {
  scope: expect.anything(),
  caller: {
    host_id: FULL_CONTEXT.host_id,
    session_id: FULL_CONTEXT.session_id,
    at: expect.any(String),
  },
  // Story 77.4: the tool's mode on the admitted grant (read tools: `on`).
  mode: 'on',
};
/** A propose-only or proposing write tool's call context (default grant). */
const PROPOSE_CALL_CONTEXT = { ...CALL_CONTEXT, mode: 'propose' };
const HEX_64 = /^[0-9a-f]{64}$/;
const TUPLE_KEYS = [
  'action',
  'at',
  'entity_ids_returned',
  'host_id',
  'outcome',
  'params_hash',
  'profile',
  'reason',
  'session_id',
  'tool',
];

describe('createAgentDispatcher', () => {
  let audit: ReturnType<typeof recordingAuditSink>;
  let settings: ReturnType<typeof fakeSettings>;
  let grants: ReturnType<typeof fakeGrants>;
  let handler: ReturnType<typeof vi.fn>;
  let createHandler: ReturnType<typeof vi.fn>;
  let dispatcher: AgentLedgerCallHandler;
  let clock: number;

  /** Every call lands in a fresh coalescing window unless a test pins it. */
  function steppingClock(): number {
    clock += 20_000;
    return clock;
  }

  function build(
    overrides: {
      limiter?: AgentRateLimiter;
      gate?: AgentCallGate;
      filter?: AgentResponseFilter;
      auditor?: AgentCallAuditor;
    } = {}
  ): AgentLedgerCallHandler {
    return createAgentDispatcher({
      services: stubPack(audit.sink),
      gate: hostGate(),
      createHandler: createHandler as unknown as AgentHandlerFactory,
      auditor: testAuditor(audit.sink, {
        now: steppingClock,
        schedule: manualScheduler().schedule,
      }),
      ...overrides,
    });
  }

  /** The real Story 71.3 gate over the fake settings and grants. */
  function hostGate(): AgentCallGate {
    return createHostGrantGate({
      getSettingsService: () => settings.service,
      getGrantService: () => grants.service as any,
    });
  }

  beforeEach(() => {
    clock = 0;
    audit = recordingAuditSink();
    settings = fakeSettings({ mcp_enabled: true });
    grants = fakeGrants();
    handler = vi.fn().mockResolvedValue(OK);
    createHandler = vi.fn(() => handler);
    dispatcher = build();
  });

  describe('happy read', () => {
    it('returns the handler result and writes one AD-25 row', async () => {
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'find-contacts',
        arguments: { query: 'Ann' },
      });

      expect(result).toEqual(marked(OK));
      expect(handler).toHaveBeenCalledWith({ query: 'Ann' }, CALL_CONTEXT);
      expect(audit.records).toHaveLength(1);
      const [row] = audit.records;
      expect(row.event_type).toBe('data_access');
      expect(row.integration).toBe('mcp');
      expect(Object.keys(row.meta).sort()).toEqual(TUPLE_KEYS);
      expect(row.meta).toMatchObject({
        action: 'agent_call',
        host_id: 'claude-code',
        session_id: 'session-1',
        profile: 'full',
        tool: 'find-contacts',
        outcome: 'succeeded',
        reason: null,
        entity_ids_returned: [],
      });
      expect(row.meta.params_hash).toMatch(HEX_64);
      expect(new Date(row.meta.at as string).toISOString()).toBe(row.meta.at);
    });

    it('records the entity ids the (filtered) payload returned', async () => {
      const ids = [
        '0b5c7e0a-1f2d-4c3b-9a8e-7d6c5b4a3f21',
        '1c6d8f1b-2e3f-4d4c-8b9f-8e7d6c5b4a32',
        '2d7e9a2c-3f4a-4e5d-9caf-9f8e7d6c5b43',
      ];
      handler.mockResolvedValue({
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              contacts: ids.map((id) => ({ id, first_name: 'Ann' })),
              total: 3,
            }),
          },
        ],
      });
      dispatcher = build({
        filter: {
          // The filter drops the last contact: it was never shown.
          apply: async (_ctx, _entry, raw) => {
            const body = JSON.parse(raw.content[0].text);
            body.contacts = body.contacts.slice(0, 2);
            return { content: [{ type: 'text', text: JSON.stringify(body) }] };
          },
        },
      });
      await dispatcher.call(FULL_CONTEXT, {
        name: 'find-contacts',
        arguments: { query: 'Ann' },
      });
      expect(audit.records[0].meta.entity_ids_returned).toEqual(
        ids.slice(0, 2)
      );
      expect(audit.records[0].raw).not.toContain('Ann');
    });

    it('binds each handler lazily, once per tool', async () => {
      expect(createHandler).not.toHaveBeenCalled();
      const call = { name: 'find-contacts', arguments: { query: 'a' } };
      await dispatcher.call(FULL_CONTEXT, call);
      await dispatcher.call(FULL_CONTEXT, call);
      await dispatcher.call(FULL_CONTEXT, {
        name: 'crm-summary',
        arguments: {},
      });
      expect(createHandler.mock.calls.map(([entry]) => entry.name)).toEqual([
        'find-contacts',
        'crm-summary',
      ]);
    });

    it('treats a missing arguments object as {}', async () => {
      await dispatcher.call(FULL_CONTEXT, { name: 'crm-summary' });
      expect(handler).toHaveBeenCalledWith({}, CALL_CONTEXT);
    });
  });

  describe('catalog', () => {
    it('lists only served classes for the full profile', async () => {
      const { tools } = (await dispatcher.catalog(FULL_CONTEXT)) as {
        tools: { name: string }[];
      };
      const expected = AGENT_CATALOG.filter(isLedgerServed).map((e) => e.name);
      expect(tools.map((t) => t.name)).toEqual(expected);
      expect(tools.length).toBeGreaterThan(0);
    });

    it('serves read and propose-only, and add-contact and link-contacts by name (Stories 77.4, 95.7)', () => {
      expect(LEDGER_SERVED_CLASSES).toEqual(['read', 'propose-only']);
      expect(LEDGER_SERVED_WRITE_TOOLS).toEqual([
        'add-contact',
        'link-contacts',
      ]);
    });

    it('lists propose-contact (Story 77.1)', async () => {
      const { tools } = (await dispatcher.catalog(FULL_CONTEXT)) as {
        tools: { name: string }[];
      };
      expect(tools.map((t) => t.name)).toContain('propose-contact');
    });

    it('is empty for the slim profile, and every call is not available', async () => {
      const slim = { ...FULL_CONTEXT, profile: 'slim' as const };
      expect(await dispatcher.catalog(slim)).toEqual({
        tools: [],
        instructions: renderServerInstructions('slim'),
      });

      const result = await dispatcher.call(slim, {
        name: 'find-contacts',
        arguments: { query: 'Ann' },
      });
      expect(readAgentErrorCode(result)).toBe('NOT_AVAILABLE_TO_HOSTS');
      expect(handler).not.toHaveBeenCalled();
      expect(audit.records[0].meta).toMatchObject({
        outcome: 'refused',
        reason: 'NOT_AVAILABLE_TO_HOSTS',
        tool: null,
        profile: 'slim',
      });
    });

    it('is never audited', async () => {
      await dispatcher.catalog(FULL_CONTEXT);
      expect(audit.records).toHaveLength(0);
    });
  });

  describe('unknown and write-class names', () => {
    it('refuses an unknown name and stores it as tool: null', async () => {
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'delete-contact',
        arguments: { id: 'c-1' },
      });
      expect(readAgentErrorCode(result)).toBe('NOT_AVAILABLE_TO_HOSTS');
      expect(audit.records).toHaveLength(1);
      expect(audit.records[0].raw).not.toContain('delete-contact');
      expect(audit.records[0].description).not.toContain('delete-contact');
      expect(audit.records[0].meta).toMatchObject({
        tool: null,
        outcome: 'refused',
        reason: 'NOT_AVAILABLE_TO_HOSTS',
        entity_ids_returned: [],
      });
      expect(audit.records[0].meta.params_hash).toMatch(HEX_64);
    });

    // Story 77.1 serves propose-only, 77.4 add-contact; the other write
    // tools wait for 77.5 and the update-contact follow-up.
    const unserved = AGENT_CATALOG.filter((e) => !isLedgerServed(e));

    it('has write entries to test against', () => {
      expect(unserved.map((e) => e.class)).toEqual(
        expect.arrayContaining(['write'])
      );
    });

    it.each(unserved.map((e) => [e.name, e.class]))(
      'never lists or runs %s (%s)',
      async (name) => {
        const { tools } = (await dispatcher.catalog(FULL_CONTEXT)) as {
          tools: { name: string }[];
        };
        expect(tools.map((t) => t.name)).not.toContain(name);

        const result = await dispatcher.call(FULL_CONTEXT, {
          name,
          arguments: {},
        });
        expect(readAgentErrorCode(result)).toBe('NOT_AVAILABLE_TO_HOSTS');
        expect(createHandler).not.toHaveBeenCalled();
        expect(handler).not.toHaveBeenCalled();
        expect(audit.records[0].meta.tool).toBeNull();
      }
    );
  });

  describe('validation', () => {
    it('refuses arguments that fail the entry schema without calling the handler', async () => {
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'find-contacts',
        arguments: { query: 'Ann', limit: 'x' },
      });
      expect(readAgentErrorCode(result)).toBe('INVALID_INPUT');
      expect((parseText(result) as any).error.message).toContain('limit');
      expect(handler).not.toHaveBeenCalled();
      expect(audit.records[0].meta).toMatchObject({
        tool: 'find-contacts',
        outcome: 'refused',
        reason: 'INVALID_INPUT',
        entity_ids_returned: [],
      });
      expect(audit.records[0].raw).not.toContain('limit');
    });

    it('re-validates per entry: a required argument missing is refused', async () => {
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'get-contact',
        arguments: {},
      });
      expect(readAgentErrorCode(result)).toBe('INVALID_INPUT');
      expect(handler).not.toHaveBeenCalled();
    });

    it('passes the parsed arguments, not the raw ones, to the handler', async () => {
      await dispatcher.call(FULL_CONTEXT, {
        name: 'find-contacts',
        arguments: { query: 'Ann', extra: 'dropped' },
      });
      expect(handler).toHaveBeenCalledWith({ query: 'Ann' }, CALL_CONTEXT);
    });

    it.each([
      ['a number', 42],
      ['null', null],
      ['no name', { arguments: {} }],
      ['a non-string name', { name: 7 }],
      ['non-object arguments', { name: 'crm-summary', arguments: 'x' }],
      ['an unknown envelope key', { name: 'crm-summary', extra: true }],
    ])('refuses a bad envelope (%s)', async (_label, params) => {
      const result = await dispatcher.call(FULL_CONTEXT, params);
      expect(readAgentErrorCode(result)).toBe('INVALID_INPUT');
      expect(handler).not.toHaveBeenCalled();
      expect(audit.records).toHaveLength(1);
      expect(audit.records[0].meta).toMatchObject({
        tool: null,
        outcome: 'refused',
        reason: 'INVALID_INPUT',
        session_id: 'session-1',
      });
      expect(audit.records[0].meta.params_hash).toMatch(HEX_64);
    });
  });

  describe('host grant gate (Story 71.3)', () => {
    it('refuses MCP_DISABLED when mcp_enabled is off', async () => {
      settings.values.mcp_enabled = false;
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'find-contacts',
        arguments: { query: 'Ann' },
      });
      expect(readAgentErrorCode(result)).toBe('MCP_DISABLED');
      expect(handler).not.toHaveBeenCalled();
      expect(audit.records[0].meta).toMatchObject({
        outcome: 'refused',
        reason: 'MCP_DISABLED',
        tool: 'find-contacts',
        entity_ids_returned: [],
      });
    });

    it('re-reads mcp_enabled on every call: off, then unreadable, after a call that ran', async () => {
      const call = { name: 'find-contacts', arguments: { query: 'Ann' } };
      expect(await dispatcher.call(FULL_CONTEXT, call)).toEqual(marked(OK));

      settings.values.mcp_enabled = false;
      expect(
        readAgentErrorCode(await dispatcher.call(FULL_CONTEXT, call))
      ).toBe('MCP_DISABLED');

      settings.values.mcp_enabled = true;
      settings.state.unreadable = true;
      expect(
        readAgentErrorCode(await dispatcher.call(FULL_CONTEXT, call))
      ).toBe('MCP_DISABLED');
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('fails closed when the settings read throws', async () => {
      (settings.service.getSetting as any).mockRejectedValue(new Error('boom'));
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'crm-summary',
      });
      expect(readAgentErrorCode(result)).toBe('MCP_DISABLED');
      expect(handler).not.toHaveBeenCalled();
    });

    it('fails closed with no settings service at all', async () => {
      dispatcher = createAgentDispatcher({
        services: stubPack(audit.sink),
        gate: createHostGrantGate({
          getSettingsService: () => null,
          getGrantService: () => grants.service as any,
        }),
        createHandler: createHandler as unknown as AgentHandlerFactory,
        auditor: testAuditor(audit.sink),
      });
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'crm-summary',
      });
      expect(readAgentErrorCode(result)).toBe('MCP_DISABLED');
      expect(handler).not.toHaveBeenCalled();
    });

    it('refuses TOOL_OFF when the tool is off in the host grant', async () => {
      grants.readOff(true);
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'find-contacts',
        arguments: { query: 'Ann' },
      });
      expect(readAgentErrorCode(result)).toBe('TOOL_OFF');
      expect(handler).not.toHaveBeenCalled();
      expect(audit.records[0].meta).toMatchObject({
        outcome: 'refused',
        reason: 'TOOL_OFF',
        entity_ids_returned: [],
      });
    });
  });

  describe('propose-contact (Story 77.1)', () => {
    const ARGS = { email: 'ada@example.com', origin: 'user_request' };

    function itemResult(body: Record<string, unknown>) {
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(body) }],
      };
    }

    it('runs propose-contact with the caller from the ledger session', async () => {
      handler.mockResolvedValue(
        itemResult({ result: 'proposed', suggestion_id: 'sug-1' })
      );
      await dispatcher.call(FULL_CONTEXT, {
        name: 'propose-contact',
        arguments: ARGS,
      });
      expect(handler).toHaveBeenCalledWith(ARGS, PROPOSE_CALL_CONTEXT);
      expect(audit.records[0].meta).toMatchObject({
        tool: 'propose-contact',
        outcome: 'succeeded',
        reason: null,
        entity_ids_returned: [],
      });
    });

    it('audits a pending-cap refusal refused / pending_cap and returns it', async () => {
      const capped = itemResult({ result: 'refused', reason: 'pending_cap' });
      handler.mockResolvedValue(capped);
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'propose-contact',
        arguments: ARGS,
      });
      expect(result).toEqual(marked(capped));
      expect(audit.records[0].meta).toMatchObject({
        tool: 'propose-contact',
        outcome: 'refused',
        reason: 'pending_cap',
      });
    });

    it('audits another item refusal as a call that succeeded', async () => {
      handler.mockResolvedValue(
        itemResult({ result: 'refused', reason: 'already_contact' })
      );
      await dispatcher.call(FULL_CONTEXT, {
        name: 'propose-contact',
        arguments: ARGS,
      });
      expect(audit.records[0].meta).toMatchObject({
        outcome: 'succeeded',
        reason: null,
      });
    });

    it('is refused TOOL_OFF by the gate when its grant mode is off', async () => {
      grants.service.loadState.mockResolvedValue({
        state: 'enabled',
        row: {
          host_id: FULL_CONTEXT.host_id,
          display_name: null,
          tool_modes: { 'propose-contact': 'off' },
          merge_mode: 'off',
          redacted_fields: [],
          summaries_only: false,
          created_at: 't',
          updated_at: 't',
        },
      } as any);
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'propose-contact',
        arguments: ARGS,
      });
      expect(readAgentErrorCode(result)).toBe('TOOL_OFF');
      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe('add-contact (Story 77.4)', () => {
    const ARGS = { first_name: 'Ada', emails: ['ada@example.com'] };
    const KNOWN = '11111111-1111-4111-8111-111111111111';
    const DUP = '22222222-2222-4222-8222-222222222222';

    function itemResult(body: Record<string, unknown>) {
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(body) }],
      };
    }

    function withModes(tool_modes: Record<string, string>) {
      grants.service.loadState.mockResolvedValue({
        state: 'enabled',
        row: {
          host_id: FULL_CONTEXT.host_id,
          display_name: null,
          tool_modes,
          merge_mode: 'off',
          redacted_fields: [],
          summaries_only: false,
          created_at: 't',
          updated_at: 't',
        },
      } as any);
    }

    it('is listed, runs with the caller and the propose mode, and audits the duplicate id', async () => {
      const { tools } = (await dispatcher.catalog(FULL_CONTEXT)) as {
        tools: { name: string }[];
      };
      expect(tools.map((t) => t.name)).toContain('add-contact');
      handler.mockResolvedValue(
        itemResult({
          result: 'proposed',
          suggestion_id: 'sug-1',
          possible_duplicate_of: DUP,
        })
      );
      await dispatcher.call(FULL_CONTEXT, {
        name: 'add-contact',
        arguments: ARGS,
      });
      expect(handler).toHaveBeenCalledWith(ARGS, PROPOSE_CALL_CONTEXT);
      expect(audit.records[0].meta).toMatchObject({
        tool: 'add-contact',
        outcome: 'succeeded',
        entity_ids_returned: [DUP],
      });
    });

    it('audits an already_contact answer with the existing contact id', async () => {
      handler.mockResolvedValue(
        itemResult({
          result: 'refused',
          reason: 'already_contact',
          contact: { id: KNOWN },
        })
      );
      await dispatcher.call(FULL_CONTEXT, {
        name: 'add-contact',
        arguments: ARGS,
      });
      expect(audit.records[0].meta.entity_ids_returned).toEqual([KNOWN]);
    });

    it('audits refused / pending_cap when the session is at the cap', async () => {
      handler.mockResolvedValue(
        itemResult({ result: 'refused', reason: 'pending_cap' })
      );
      await dispatcher.call(FULL_CONTEXT, {
        name: 'add-contact',
        arguments: ARGS,
      });
      expect(audit.records[0].meta).toMatchObject({
        tool: 'add-contact',
        outcome: 'refused',
        reason: 'pending_cap',
      });
    });

    it('hands a direct grant through as direct (the handler proposes anyway)', async () => {
      withModes({ 'add-contact': 'direct' });
      await dispatcher.call(FULL_CONTEXT, {
        name: 'add-contact',
        arguments: ARGS,
      });
      expect(handler).toHaveBeenCalledWith(ARGS, {
        ...CALL_CONTEXT,
        mode: 'direct',
      });
    });

    it('is refused TOOL_OFF by the gate when its grant mode is off', async () => {
      withModes({ 'add-contact': 'off' });
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'add-contact',
        arguments: ARGS,
      });
      expect(readAgentErrorCode(result)).toBe('TOOL_OFF');
      expect(handler).not.toHaveBeenCalled();
    });

    it('keeps update-contact unserved', async () => {
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'update-contact',
        arguments: { id: KNOWN, job_title: 'CTO' },
      });
      expect(readAgentErrorCode(result)).toBe('NOT_AVAILABLE_TO_HOSTS');
      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe('propose-batch (Story 77.3)', () => {
    const DUP = '0b5c7e0a-1f2d-4c3b-9a8e-7d6c5b4a3f21';
    const KNOWN = '1c6d8f1b-2e3f-4d4c-8b9f-8e7d6c5b4a32';
    const ARGS = {
      items: [{ email: 'a@x.example' }, { email: 'b@x.example' }],
      origin: 'host_connector',
    };

    function batchResult(results: Array<Record<string, unknown>>) {
      const refused_by_reason: Record<string, number> = {};
      for (const r of results) {
        if (r.result === 'refused') {
          const reason = String(r.reason);
          refused_by_reason[reason] = (refused_by_reason[reason] ?? 0) + 1;
        }
      }
      return {
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify({
              results,
              counts: {
                proposed: results.filter((r) => r.result === 'proposed').length,
                refused_by_reason,
                errors: 0,
              },
              message: 'm',
            }),
          },
        ],
      };
    }

    it('is served, runs with the caller, and audits returned contact and duplicate ids', async () => {
      const { tools } = (await dispatcher.catalog(FULL_CONTEXT)) as {
        tools: { name: string }[];
      };
      expect(tools.map((t) => t.name)).toContain('propose-batch');
      handler.mockResolvedValue(
        batchResult([
          {
            index: 0,
            result: 'proposed',
            suggestion_id: 'sug-1',
            possible_duplicate_of: DUP,
          },
          {
            index: 1,
            result: 'refused',
            reason: 'already_contact',
            contact: { id: KNOWN },
          },
        ])
      );
      await dispatcher.call(FULL_CONTEXT, {
        name: 'propose-batch',
        arguments: ARGS,
      });
      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith(ARGS, PROPOSE_CALL_CONTEXT);
      expect(audit.records).toHaveLength(1);
      expect(audit.records[0].meta).toMatchObject({
        tool: 'propose-batch',
        outcome: 'succeeded',
        reason: null,
        entity_ids_returned: [DUP, KNOWN],
      });
    });

    it('audits refused / pending_cap when any item was capped', async () => {
      handler.mockResolvedValue(
        batchResult([
          { index: 0, result: 'proposed', suggestion_id: 'sug-1' },
          { index: 1, result: 'refused', reason: 'pending_cap' },
        ])
      );
      await dispatcher.call(FULL_CONTEXT, {
        name: 'propose-batch',
        arguments: ARGS,
      });
      expect(audit.records[0].meta).toMatchObject({
        tool: 'propose-batch',
        outcome: 'refused',
        reason: 'pending_cap',
      });
    });

    it('counts as one call for the rate limiter', async () => {
      const limiter = { check: vi.fn().mockResolvedValue(null) };
      dispatcher = build({ limiter: limiter as unknown as AgentRateLimiter });
      handler.mockResolvedValue(
        batchResult([{ index: 0, result: 'proposed', suggestion_id: 's' }])
      );
      await dispatcher.call(FULL_CONTEXT, {
        name: 'propose-batch',
        arguments: {
          items: Array.from({ length: 200 }, (_, i) => ({
            email: `p${i}@x.example`,
          })),
        },
      });
      expect(limiter.check).toHaveBeenCalledTimes(1);
    });

    it('answers INVALID_INPUT for an empty batch', async () => {
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'propose-batch',
        arguments: { items: [] },
      });
      expect(readAgentErrorCode(result)).toBe('INVALID_INPUT');
      expect(handler).not.toHaveBeenCalled();
    });

    it('is refused TOOL_OFF by the gate when its grant mode is off', async () => {
      grants.service.loadState.mockResolvedValue({
        state: 'enabled',
        row: {
          host_id: FULL_CONTEXT.host_id,
          display_name: null,
          tool_modes: { 'propose-batch': 'off' },
          merge_mode: 'off',
          redacted_fields: [],
          summaries_only: false,
          created_at: 't',
          updated_at: 't',
        },
      } as any);
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'propose-batch',
        arguments: ARGS,
      });
      expect(readAgentErrorCode(result)).toBe('TOOL_OFF');
      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe('a throwing pre-tool seam fails closed', () => {
    const SECRET = 'SEAM_SECRET_91c2';

    it('a throwing gate: generic result, tool never runs, failed / internal_error', async () => {
      const throwing = {
        check: vi.fn().mockRejectedValue(new Error(SECRET)),
      };
      dispatcher = build({ gate: throwing });
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'crm-summary',
      });
      expect(result).toEqual(
        marked({
          content: [{ type: 'text', text: HANDLER_FAILED_MESSAGE }],
          isError: true,
        })
      );
      expect(JSON.stringify(result)).not.toContain(SECRET);
      expect(createHandler).not.toHaveBeenCalled();
      expect(handler).not.toHaveBeenCalled();
      expect(audit.records).toHaveLength(1);
      expect(audit.records[0].meta).toMatchObject({
        tool: 'crm-summary',
        outcome: 'failed',
        reason: 'internal_error',
      });
      expect(audit.records[0].raw).not.toContain(SECRET);
    });

    it('Story 71.8: a throwing limiter fails closed as RATE_LIMITED, audited RATE_LIMITED, tool never runs', async () => {
      dispatcher = build({
        limiter: { check: vi.fn().mockRejectedValue(new Error(SECRET)) },
      });
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'crm-summary',
      });
      expect(readAgentErrorCode(result)).toBe('RATE_LIMITED');
      expect(
        (parseText(result) as { error: { retry_after_ms: number } }).error
          .retry_after_ms
      ).toBe(60_000);
      expect(JSON.stringify(result)).not.toContain(SECRET);
      expect(createHandler).not.toHaveBeenCalled();
      expect(handler).not.toHaveBeenCalled();
      expect(audit.records).toHaveLength(1);
      expect(audit.records[0].meta).toMatchObject({
        tool: 'crm-summary',
        outcome: 'refused',
        reason: 'RATE_LIMITED',
      });
      expect(audit.records[0].raw).not.toContain(SECRET);
    });

    it('a throwing limiter never reaches the gate', async () => {
      const gate = { check: vi.fn().mockResolvedValue(null) };
      dispatcher = build({
        limiter: { check: vi.fn().mockRejectedValue(new Error('x')) },
        gate,
      });
      await dispatcher.call(FULL_CONTEXT, { name: 'crm-summary' });
      expect(gate.check).not.toHaveBeenCalled();
    });
  });

  describe('rate limiter seam', () => {
    it('a refusal returns RATE_LIMITED; gate and tool never run', async () => {
      const gate = { check: vi.fn().mockResolvedValue(null) };
      dispatcher = build({
        limiter: {
          check: vi.fn().mockResolvedValue({
            result: agentErrorResult('RATE_LIMITED', 'slow down'),
            reason: 'RATE_LIMITED',
          }),
        },
        gate,
      });
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'crm-summary',
      });
      expect(readAgentErrorCode(result)).toBe('RATE_LIMITED');
      expect(gate.check).not.toHaveBeenCalled();
      expect(handler).not.toHaveBeenCalled();
      expect(audit.records[0].meta).toMatchObject({
        reason: 'RATE_LIMITED',
        outcome: 'refused',
      });
    });

    it("Story 71.8: refuse() records the limiter's reason (session_ceiling)", async () => {
      dispatcher = build({
        limiter: {
          check: vi.fn().mockResolvedValue({
            result: agentErrorResult('RATE_LIMITED', 'ceiling'),
            reason: 'session_ceiling',
          }),
        },
      });
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'crm-summary',
      });
      expect(readAgentErrorCode(result)).toBe('RATE_LIMITED');
      expect(audit.records[0].meta).toMatchObject({
        outcome: 'refused',
        reason: 'session_ceiling',
      });
    });

    it('the limiter sees the validated arguments, and records the filtered result after the tool', async () => {
      const check = vi.fn().mockResolvedValue(null);
      const record = vi.fn().mockResolvedValue(undefined);
      const FILTERED = {
        content: [{ type: 'text' as const, text: '{"filtered":true}' }],
      };
      dispatcher = build({
        limiter: { check, record },
        filter: { apply: async () => FILTERED },
      });
      await dispatcher.call(FULL_CONTEXT, {
        name: 'find-contacts',
        arguments: { query: 'Ann' },
      });
      const entry = getCatalogEntry('find-contacts');
      expect(check).toHaveBeenCalledWith(
        expect.objectContaining({ host_id: 'claude-code' }),
        entry,
        expect.objectContaining({ query: 'Ann' })
      );
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({ host_id: 'claude-code' }),
        entry,
        { args: expect.objectContaining({ query: 'Ann' }), result: FILTERED }
      );
    });

    it('records nothing for a call refused before the tool', async () => {
      const record = vi.fn();
      grants.readOff(true);
      dispatcher = build({
        limiter: { check: vi.fn().mockResolvedValue(null), record },
      });
      await dispatcher.call(FULL_CONTEXT, {
        name: 'find-contacts',
        arguments: { query: 'Ann' },
      });
      expect(record).not.toHaveBeenCalled();
    });

    it('a throwing record is logged only: the result still returns, one audit row', async () => {
      dispatcher = build({
        limiter: {
          check: vi.fn().mockResolvedValue(null),
          record: vi.fn().mockRejectedValue(new Error('store broken')),
        },
      });
      expect(
        await dispatcher.call(FULL_CONTEXT, { name: 'crm-summary' })
      ).toEqual(marked(OK));
      expect(audit.records).toHaveLength(1);
      expect(audit.records[0].meta.outcome).toBe('succeeded');
    });
  });

  describe('handler throws or errors', () => {
    it('a throw: generic isError result, no error text, failed / internal_error', async () => {
      handler.mockRejectedValue(new Error('SQLITE_SECRET /Users/x/db.sqlite'));
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'crm-summary',
      });
      expect(result).toEqual(
        marked({
          content: [{ type: 'text', text: HANDLER_FAILED_MESSAGE }],
          isError: true,
        })
      );
      expect(JSON.stringify(result)).not.toContain('SQLITE_SECRET');
      expect(audit.records[0].meta).toMatchObject({
        tool: 'crm-summary',
        outcome: 'failed',
        reason: 'internal_error',
      });
      expect(audit.records[0].raw).not.toContain('SQLITE_SECRET');
    });

    it('treats a filter throw like a handler throw', async () => {
      dispatcher = build({
        filter: {
          apply: vi.fn().mockRejectedValue(new Error('FILTER_SECRET')),
        },
      });
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'crm-summary',
      });
      expect(JSON.stringify(result)).not.toContain('FILTER_SECRET');
      expect((result as { isError?: boolean }).isError).toBe(true);
      expect(audit.records[0].meta.reason).toBe('internal_error');
    });

    it('keeps serving after a throw', async () => {
      handler.mockRejectedValueOnce(new Error('once'));
      await dispatcher.call(FULL_CONTEXT, { name: 'crm-summary' });
      expect(
        await dispatcher.call(FULL_CONTEXT, { name: 'crm-summary' })
      ).toEqual(marked(OK));
    });

    it('an untyped isError result is failed / tool_error, never coalesced', async () => {
      const pinned = manualScheduler();
      dispatcher = build({
        auditor: testAuditor(audit.sink, {
          now: () => 1_000,
          schedule: pinned.schedule,
        }),
      });
      handler.mockResolvedValue({
        content: [{ type: 'text', text: 'Error: SECRET_TOOL_TEXT' }],
        isError: true,
      });
      for (let i = 0; i < 3; i += 1) {
        await dispatcher.call(FULL_CONTEXT, { name: 'crm-summary' });
      }
      expect(audit.records).toHaveLength(3);
      for (const record of audit.records) {
        expect(record.meta).toMatchObject({
          outcome: 'failed',
          reason: 'tool_error',
        });
        expect(record.raw).not.toContain('SECRET_TOOL_TEXT');
      }
      expect(pinned.pending.size).toBe(0);
    });
  });

  describe('auditor seam', () => {
    it('never throws into the pipeline', async () => {
      dispatcher = build({
        auditor: {
          ready: async () => true,
          record: vi.fn().mockRejectedValue(new Error('disk full')),
        },
      });
      expect(
        await dispatcher.call(FULL_CONTEXT, { name: 'crm-summary' })
      ).toEqual(marked(OK));
      expect(readAgentErrorCode(await dispatcher.call(FULL_CONTEXT, 42))).toBe(
        'INVALID_INPUT'
      );
    });

    it('passes flush through to the auditor', () => {
      const flush = vi.fn();
      dispatcher = build({
        auditor: { ready: async () => true, record: vi.fn(), flush },
      });
      dispatcher.flush?.();
      expect(flush).toHaveBeenCalledTimes(1);
    });
  });

  describe('fail closed when the call cannot be recorded', () => {
    async function expectRefusedBeforeTool(): Promise<void> {
      const limiter = { check: vi.fn().mockResolvedValue(null) };
      const gate = { check: vi.fn().mockResolvedValue(null) };
      const result = await createAgentDispatcher({
        services: stubPack(audit.sink),
        createHandler: createHandler as unknown as AgentHandlerFactory,
        limiter,
        gate,
        auditor: currentAuditor,
      }).call(FULL_CONTEXT, { name: 'crm-summary' });
      expect(result).toEqual(
        marked({
          content: [{ type: 'text', text: HANDLER_FAILED_MESSAGE }],
          isError: true,
        })
      );
      expect(limiter.check).not.toHaveBeenCalled();
      expect(gate.check).not.toHaveBeenCalled();
      expect(handler).not.toHaveBeenCalled();
    }

    let currentAuditor: AgentCallAuditor;

    it('no audit sink: the tool never runs, nothing is written', async () => {
      currentAuditor = testAuditor(null);
      await expectRefusedBeforeTool();
    });

    it('the key cannot be saved: the tool never runs, nothing is written', async () => {
      const { keychain, state } = memoryKeychain();
      state.failSave = true;
      currentAuditor = testAuditor(audit.sink, { keychain });
      await expectRefusedBeforeTool();
      expect(audit.records).toHaveLength(0);
    });

    it('the key cannot be loaded: the tool never runs, nothing is written', async () => {
      const { keychain, state } = memoryKeychain();
      state.failLoad = true;
      currentAuditor = testAuditor(audit.sink, { keychain });
      await expectRefusedBeforeTool();
      expect(audit.records).toHaveLength(0);
    });

    it('a throwing readiness check fails closed', async () => {
      currentAuditor = {
        record: vi.fn(),
        ready: vi.fn().mockRejectedValue(new Error('x')),
      };
      await expectRefusedBeforeTool();
      expect(currentAuditor.record).not.toHaveBeenCalled();
    });

    it('a validation refusal is still answered while the key is unavailable', async () => {
      const { keychain, state } = memoryKeychain();
      state.failSave = true;
      dispatcher = build({ auditor: testAuditor(audit.sink, { keychain }) });
      expect(readAgentErrorCode(await dispatcher.call(FULL_CONTEXT, 42))).toBe(
        'INVALID_INPUT'
      );
      expect(audit.records).toHaveLength(0);
    });

    it('recovers once the key becomes available', async () => {
      const { keychain, state } = memoryKeychain();
      state.failSave = true;
      dispatcher = build({ auditor: testAuditor(audit.sink, { keychain }) });
      await dispatcher.call(FULL_CONTEXT, { name: 'crm-summary' });
      state.failSave = false;
      expect(
        await dispatcher.call(FULL_CONTEXT, { name: 'crm-summary' })
      ).toEqual(marked(OK));
      expect(audit.records).toHaveLength(1);
    });
  });

  describe('pipeline order', () => {
    it('runs ready → limiter → gate → tool → filter → record → audit, exactly once each', async () => {
      const order: string[] = [];
      handler.mockImplementation(async () => {
        order.push('tool');
        return OK;
      });
      dispatcher = build({
        limiter: {
          check: async () => {
            order.push('limit');
            return null;
          },
          record: async () => {
            order.push('record');
          },
        },
        gate: {
          check: async () => {
            order.push('gate');
            return null;
          },
        },
        filter: {
          apply: async (_ctx, _entry, result) => {
            order.push('filter');
            return result;
          },
        },
        auditor: {
          ready: async () => {
            order.push('ready');
            return true;
          },
          record: async () => {
            order.push('audit');
          },
        },
      });
      await dispatcher.call(FULL_CONTEXT, { name: 'crm-summary' });
      expect(order).toEqual([
        'ready',
        'limit',
        'gate',
        'tool',
        'filter',
        'record',
        'audit',
      ]);
    });

    it('validates before the readiness check and the limiter', async () => {
      const limiter = { check: vi.fn().mockResolvedValue(null) };
      const ready = vi.fn().mockResolvedValue(true);
      const record = vi.fn().mockResolvedValue(undefined);
      dispatcher = build({ limiter, auditor: { ready, record } });
      await dispatcher.call(FULL_CONTEXT, 42);
      await dispatcher.call(FULL_CONTEXT, { name: 'add-note' });
      await dispatcher.call(FULL_CONTEXT, {
        name: 'find-contacts',
        arguments: {},
      });
      expect(ready).not.toHaveBeenCalled();
      expect(limiter.check).not.toHaveBeenCalled();
      expect(record).toHaveBeenCalledTimes(3);
    });

    it('gives the seams the session context and the served entry', async () => {
      const gate = { check: vi.fn().mockResolvedValue(null) };
      const filter = { apply: vi.fn(async (_c, _e, r) => r) };
      dispatcher = build({ gate, filter });
      await dispatcher.call(FULL_CONTEXT, { name: 'crm-summary' });
      const [ctx, entry] = gate.check.mock.calls[0] as [
        Record<string, unknown>,
        AgentCatalogEntry,
      ];
      expect(ctx).toMatchObject(FULL_CONTEXT);
      expect(typeof ctx.at).toBe('string');
      expect(entry.name).toBe('crm-summary');
      expect(filter.apply.mock.calls[0][2]).toEqual(OK);
      // Story 72.4: the filter sees the very context object the gate saw,
      // which is how it finds the grant snapshot the gate admitted.
      expect(filter.apply.mock.calls[0][0]).toBe(ctx);
    });

    it('returns what the filter returns', async () => {
      const filtered = {
        content: [{ type: 'text' as const, text: 'redacted' }],
      };
      dispatcher = build({ filter: { apply: async () => filtered } });
      expect(
        await dispatcher.call(FULL_CONTEXT, { name: 'crm-summary' })
      ).toEqual(marked(filtered));
    });
  });

  describe('refusal coalescing', () => {
    it('five same refusals in 10 s: one row now, one summary of 4 at window end', async () => {
      const timers = manualScheduler();
      let now = 0;
      dispatcher = build({
        auditor: testAuditor(audit.sink, {
          now: () => now,
          schedule: timers.schedule,
        }),
      });
      grants.readOff(true);
      const call = { name: 'find-contacts', arguments: { query: 'Ann' } };

      await dispatcher.call(FULL_CONTEXT, call);
      // Written before the call returned.
      expect(audit.records).toHaveLength(1);
      for (let i = 1; i < 5; i += 1) {
        now = i * 1_000;
        await dispatcher.call(FULL_CONTEXT, call);
      }
      expect(audit.records).toHaveLength(1);

      // Another reason and another host each get their own window.
      grants.readOff(false);
      settings.values.mcp_enabled = false;
      await dispatcher.call(FULL_CONTEXT, call);
      settings.values.mcp_enabled = true;
      grants.readOff(true);
      await dispatcher.call({ ...FULL_CONTEXT, host_id: 'cursor' }, call);
      expect(audit.records).toHaveLength(3);

      timers.fire();
      await vi.waitFor(() => expect(audit.records).toHaveLength(4));
      const summary = audit.records[3];
      expect(Object.keys(summary.meta).sort()).toEqual(
        [...TUPLE_KEYS, 'coalesced'].sort()
      );
      expect(summary.meta).toMatchObject({
        action: 'agent_call',
        host_id: 'claude-code',
        outcome: 'refused',
        reason: 'TOOL_OFF',
        coalesced: 4,
        session_id: null,
        tool: null,
        params_hash: null,
        profile: 'full',
        entity_ids_returned: [],
      });
      // The latest folded call's time, not the window's first.
      expect(
        Date.parse(summary.meta.at as string) >=
          Date.parse(audit.records[0].meta.at as string)
      ).toBe(true);
    });

    it('ledger stop: each pending summary is written once', async () => {
      const timers = manualScheduler();
      dispatcher = build({
        auditor: testAuditor(audit.sink, {
          now: () => 0,
          schedule: timers.schedule,
        }),
      });
      grants.readOff(true);
      const call = { name: 'find-contacts', arguments: { query: 'Ann' } };
      for (let i = 0; i < 3; i += 1) {
        await dispatcher.call(FULL_CONTEXT, call);
        await dispatcher.call({ ...FULL_CONTEXT, host_id: 'goose' }, call);
      }
      expect(audit.records).toHaveLength(2);

      dispatcher.flush?.();
      dispatcher.flush?.();
      timers.fire();
      await vi.waitFor(() => expect(audit.records).toHaveLength(4));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(audit.records).toHaveLength(4);
      expect(
        audit.records.slice(2).map((r) => [r.meta.host_id, r.meta.coalesced])
      ).toEqual([
        ['claude-code', 2],
        ['goose', 2],
      ]);
    });

    it('never coalesces successes or throws', async () => {
      dispatcher = build({
        auditor: testAuditor(audit.sink, { now: () => 0 }),
      });
      await dispatcher.call(FULL_CONTEXT, { name: 'crm-summary' });
      await dispatcher.call(FULL_CONTEXT, { name: 'crm-summary' });
      handler.mockRejectedValue(new Error('x'));
      await dispatcher.call(FULL_CONTEXT, { name: 'crm-summary' });
      await dispatcher.call(FULL_CONTEXT, { name: 'crm-summary' });
      expect(audit.records.map((r) => r.meta.outcome)).toEqual([
        'succeeded',
        'succeeded',
        'failed',
        'failed',
      ]);
    });
  });

  describe('no row ever holds caller text (NFR-6)', () => {
    const SENTINEL = 'SENTINEL_7f3a';

    /** A value for a JSON Schema node, with the sentinel in every string. */
    function sample(schema: Record<string, any>): unknown {
      if (Array.isArray(schema.enum)) return schema.enum[0];
      if (schema.format === 'email') return `${SENTINEL}@example.com`;
      switch (schema.type) {
        case 'string':
          return `${SENTINEL}-s`;
        case 'number':
        case 'integer':
          return schema.minimum ?? 1;
        case 'boolean':
          return true;
        case 'array':
          return [sample(schema.items ?? { type: 'string' })];
        default:
          return `${SENTINEL}-x`;
      }
    }

    function sentinelArgs(name: string): Record<string, unknown> {
      const tool = ledgerCatalog('full').tools.find((t) => t.name === name)!;
      const properties = (tool.inputSchema.properties ?? {}) as Record<
        string,
        Record<string, any>
      >;
      const args: Record<string, unknown> = {
        [`${SENTINEL}_key`]: `${SENTINEL}-v`,
      };
      for (const [key, schema] of Object.entries(properties)) {
        // eslint-disable-next-line security/detect-object-injection -- schema keys
        args[key] = sample(schema);
      }
      return args;
    }

    const served = ledgerCatalog('full').tools.map((t) => t.name);

    it('serves tools to test against', () => {
      expect(served.length).toBeGreaterThan(5);
    });

    it.each(served)(
      '%s: sentinel args, an echoing payload and every outcome leave no sentinel',
      async (name) => {
        const args = sentinelArgs(name);
        const entry = getCatalogEntry(name);
        expect(entry.input.safeParse(args).success).toBe(true);
        // The tool echoes caller text back, under the keys ids live in.
        handler.mockImplementation(async (parsed: Record<string, unknown>) => ({
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                id: SENTINEL,
                contact_id: SENTINEL,
                contacts: [{ id: SENTINEL }],
                results: [{ id: SENTINEL }],
                entities: [{ id: SENTINEL }],
                relations: [{ from: SENTINEL, to: SENTINEL }],
                echo: parsed,
              }),
            },
          ],
        }));

        await dispatcher.call(FULL_CONTEXT, { name, arguments: args });
        handler.mockResolvedValueOnce({
          content: [{ type: 'text', text: `Error: ${SENTINEL}` }],
          isError: true,
        });
        await dispatcher.call(FULL_CONTEXT, { name, arguments: args });
        handler.mockRejectedValueOnce(new Error(SENTINEL));
        await dispatcher.call(FULL_CONTEXT, { name, arguments: args });
        settings.values.mcp_enabled = false;
        await dispatcher.call(FULL_CONTEXT, { name, arguments: args });
        settings.values.mcp_enabled = true;
        await dispatcher.call(FULL_CONTEXT, {
          name,
          arguments: { ...args, limit: SENTINEL, id: 7 },
        });
        await dispatcher.call(FULL_CONTEXT, {
          name: `${SENTINEL}-name`,
          arguments: args,
        });
        await dispatcher.call(FULL_CONTEXT, { name: SENTINEL, bad: SENTINEL });
        await dispatcher.call(FULL_CONTEXT, `${SENTINEL}-raw`);

        expect(audit.records.length).toBeGreaterThanOrEqual(7);
        expect(audit.records[0].meta.outcome).toBe('succeeded');
        for (const record of audit.records) {
          expect(record.raw).not.toContain(SENTINEL);
          expect(record.description).not.toContain(SENTINEL);
        }
      }
    );
  });

  describe('default handler factory', () => {
    it('binds the 69.3 factory for the entry', () => {
      const entry = AGENT_CATALOG.find((e) => e.name === 'crm-summary')!;
      const bound = defaultAgentHandlerFactory(entry, stubPack(audit.sink));
      expect(typeof bound).toBe('function');
    });
  });
});
