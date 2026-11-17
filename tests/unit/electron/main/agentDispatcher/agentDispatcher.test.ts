// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent dispatcher (Story 70.2): every row of the spec's I/O matrix, the
 * fixed pipeline order, and one fail-closed test per guard.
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
import { LEDGER_SERVED_CLASSES } from '../../../../../src/electron/main/agentDispatcher/ledgerCatalog';
import {
  AGENT_CATALOG,
  type AgentCatalogEntry,
} from '../../../../../src/mcp/catalog';
import {
  agentErrorResult,
  readAgentErrorCode,
} from '../../../../../src/shared/agentSurface/agentSurfaceTypes';
import type { AgentLedgerCallHandler } from '../../../../../src/electron/main/agentLedger';
import {
  FULL_CONTEXT,
  fakeSettings,
  parseText,
  recordingAuditSink,
  stubPack,
} from './dispatcherTestKit';

const OK = { content: [{ type: 'text' as const, text: '{"ok":true}' }] };

describe('createAgentDispatcher', () => {
  let audit: ReturnType<typeof recordingAuditSink>;
  let settings: ReturnType<typeof fakeSettings>;
  let handler: ReturnType<typeof vi.fn>;
  let createHandler: ReturnType<typeof vi.fn>;
  let dispatcher: AgentLedgerCallHandler;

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
      getSettingsService: () => settings.service,
      createHandler: createHandler as unknown as AgentHandlerFactory,
      ...overrides,
    });
  }

  beforeEach(() => {
    audit = recordingAuditSink();
    settings = fakeSettings({ mcp_enabled: true });
    handler = vi.fn().mockResolvedValue(OK);
    createHandler = vi.fn(() => handler);
    dispatcher = build();
  });

  describe('happy read', () => {
    it('returns the handler result and audits one success with host, session and profile', async () => {
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'find-contacts',
        arguments: { query: 'Ann' },
      });

      expect(result).toEqual(OK);
      expect(handler).toHaveBeenCalledWith({ query: 'Ann' });
      expect(audit.records).toHaveLength(1);
      expect(audit.records[0].meta).toMatchObject({
        tool: 'find-contacts',
        class: 'read',
        outcome: 'succeeded',
        arg_shape: { query: 'string(3)' },
        host_id: 'claude-code',
        session_id: 'session-1',
        profile: 'full',
      });
      expect(new Date(audit.records[0].meta.at as string).toISOString()).toBe(
        audit.records[0].meta.at
      );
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
      expect(handler).toHaveBeenCalledWith({});
    });
  });

  describe('catalog', () => {
    it('lists only served classes for the full profile', async () => {
      const { tools } = (await dispatcher.catalog(FULL_CONTEXT)) as {
        tools: { name: string }[];
      };
      const expected = AGENT_CATALOG.filter((e) => e.class === 'read').map(
        (e) => e.name
      );
      expect(tools.map((t) => t.name)).toEqual(expected);
      expect(tools.length).toBeGreaterThan(0);
    });

    it('serves read only (77.6 widens it)', () => {
      expect(LEDGER_SERVED_CLASSES).toEqual(['read']);
    });

    it('is empty for the slim profile, and every call is not available', async () => {
      const slim = { ...FULL_CONTEXT, profile: 'slim' as const };
      expect(await dispatcher.catalog(slim)).toEqual({ tools: [] });

      const result = await dispatcher.call(slim, {
        name: 'find-contacts',
        arguments: { query: 'Ann' },
      });
      expect(readAgentErrorCode(result)).toBe('NOT_AVAILABLE_TO_HOSTS');
      expect(handler).not.toHaveBeenCalled();
      expect(audit.records[0].meta).toMatchObject({
        outcome: 'refused',
        error_code: 'NOT_AVAILABLE_TO_HOSTS',
        tool_name_shape: 'string(13)',
        profile: 'slim',
      });
    });
  });

  describe('unknown and write-class names', () => {
    it('refuses an unknown name and audits its shape only', async () => {
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'delete-contact',
        arguments: { id: 'c-1' },
      });
      expect(readAgentErrorCode(result)).toBe('NOT_AVAILABLE_TO_HOSTS');
      expect(audit.records).toHaveLength(1);
      expect(audit.records[0].raw).not.toContain('delete-contact');
      expect(audit.records[0].meta).toMatchObject({
        tool_name_shape: 'string(14)',
        arg_shape: { id: 'string(3)' },
      });
    });

    const nonRead = AGENT_CATALOG.filter((e) => e.class !== 'read');

    it('has write and propose-only entries to test against', () => {
      expect(nonRead.map((e) => e.class)).toEqual(
        expect.arrayContaining(['write', 'propose-only'])
      );
    });

    it.each(nonRead.map((e) => [e.name, e.class]))(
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
        expect(audit.records[0].raw).not.toContain(name);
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
        outcome: 'invalid',
        error_code: 'INVALID_INPUT',
        result_bytes: 0,
      });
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
      expect(handler).toHaveBeenCalledWith({ query: 'Ann' });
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
        outcome: 'invalid',
        error_code: 'INVALID_INPUT',
        session_id: 'session-1',
      });
      expect(audit.records[0].meta).not.toHaveProperty('tool');
    });
  });

  describe('interim gate', () => {
    it('refuses MCP_DISABLED when mcp_enabled is off', async () => {
      settings.values.mcp_enabled = false;
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'find-contacts',
        arguments: { query: 'Ann' },
      });
      expect(readAgentErrorCode(result)).toBe('MCP_DISABLED');
      expect(handler).not.toHaveBeenCalled();
      expect(audit.records[0].meta).toMatchObject({
        outcome: 'failed',
        error_code: 'MCP_DISABLED',
      });
    });

    it('re-reads mcp_enabled on every call: off, then unreadable, after a call that ran', async () => {
      const call = { name: 'find-contacts', arguments: { query: 'Ann' } };
      expect(await dispatcher.call(FULL_CONTEXT, call)).toEqual(OK);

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
        createHandler: createHandler as unknown as AgentHandlerFactory,
      });
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'crm-summary',
      });
      expect(readAgentErrorCode(result)).toBe('MCP_DISABLED');
      expect(handler).not.toHaveBeenCalled();
    });

    it('refuses TOOL_OFF when read consent is off', async () => {
      settings.values.mcp_allow_read = false;
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'find-contacts',
        arguments: { query: 'Ann' },
      });
      expect(readAgentErrorCode(result)).toBe('TOOL_OFF');
      expect(handler).not.toHaveBeenCalled();
      expect(audit.records[0].meta).toMatchObject({ error_code: 'TOOL_OFF' });
    });
  });

  describe('a throwing pre-tool seam fails closed', () => {
    const SECRET = 'SEAM_SECRET_91c2';

    it.each(['limiter', 'gate'] as const)(
      'a throwing %s: generic result, tool never runs, one audit entry',
      async (seam) => {
        const throwing = {
          check: vi.fn().mockRejectedValue(new Error(SECRET)),
        };
        dispatcher = build(
          seam === 'limiter' ? { limiter: throwing } : { gate: throwing }
        );
        const result = await dispatcher.call(FULL_CONTEXT, {
          name: 'crm-summary',
        });
        expect(result).toEqual({
          content: [{ type: 'text', text: HANDLER_FAILED_MESSAGE }],
          isError: true,
        });
        expect(JSON.stringify(result)).not.toContain(SECRET);
        expect(createHandler).not.toHaveBeenCalled();
        expect(handler).not.toHaveBeenCalled();
        expect(audit.records).toHaveLength(1);
        expect(audit.records[0].meta).toMatchObject({
          tool: 'crm-summary',
          outcome: 'failed',
        });
        expect(audit.records[0].raw).not.toContain(SECRET);
      }
    );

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
          check: vi
            .fn()
            .mockResolvedValue(agentErrorResult('RATE_LIMITED', 'slow down')),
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
        error_code: 'RATE_LIMITED',
        outcome: 'failed',
      });
    });
  });

  describe('handler throws', () => {
    it('returns a generic isError result with no error text and audits failed', async () => {
      handler.mockRejectedValue(new Error('SQLITE_SECRET /Users/x/db.sqlite'));
      const result = await dispatcher.call(FULL_CONTEXT, {
        name: 'crm-summary',
      });
      expect(result).toEqual({
        content: [{ type: 'text', text: HANDLER_FAILED_MESSAGE }],
        isError: true,
      });
      expect(JSON.stringify(result)).not.toContain('SQLITE_SECRET');
      expect(audit.records[0].meta).toMatchObject({
        tool: 'crm-summary',
        outcome: 'failed',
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
    });

    it('keeps serving after a throw', async () => {
      handler.mockRejectedValueOnce(new Error('once'));
      await dispatcher.call(FULL_CONTEXT, { name: 'crm-summary' });
      expect(
        await dispatcher.call(FULL_CONTEXT, { name: 'crm-summary' })
      ).toEqual(OK);
    });

    it('audits an isError handler result as failed', async () => {
      handler.mockResolvedValue({
        content: [{ type: 'text', text: 'Error: nope' }],
        isError: true,
      });
      await dispatcher.call(FULL_CONTEXT, { name: 'crm-summary' });
      expect(audit.records[0].meta.outcome).toBe('failed');
    });
  });

  describe('auditor seam', () => {
    it('never throws into the pipeline', async () => {
      dispatcher = build({
        auditor: { record: vi.fn().mockRejectedValue(new Error('disk full')) },
      });
      expect(
        await dispatcher.call(FULL_CONTEXT, { name: 'crm-summary' })
      ).toEqual(OK);
      expect(readAgentErrorCode(await dispatcher.call(FULL_CONTEXT, 42))).toBe(
        'INVALID_INPUT'
      );
    });

    it('defaults to the pack audit sink', async () => {
      await dispatcher.call(FULL_CONTEXT, { name: 'crm-summary' });
      expect(audit.sink.logEvent).toHaveBeenCalledTimes(1);
    });
  });

  describe('pipeline order', () => {
    it('runs limiter → gate → tool → filter → audit, exactly once each', async () => {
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
          record: async () => {
            order.push('audit');
          },
        },
      });
      await dispatcher.call(FULL_CONTEXT, { name: 'crm-summary' });
      expect(order).toEqual(['limit', 'gate', 'tool', 'filter', 'audit']);
    });

    it('validates before the limiter: an invalid call never reaches it', async () => {
      const limiter = { check: vi.fn().mockResolvedValue(null) };
      dispatcher = build({ limiter });
      await dispatcher.call(FULL_CONTEXT, 42);
      await dispatcher.call(FULL_CONTEXT, { name: 'add-note' });
      await dispatcher.call(FULL_CONTEXT, {
        name: 'find-contacts',
        arguments: {},
      });
      expect(limiter.check).not.toHaveBeenCalled();
      expect(audit.records).toHaveLength(3);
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
    });

    it('returns what the filter returns', async () => {
      const filtered = {
        content: [{ type: 'text' as const, text: 'redacted' }],
      };
      dispatcher = build({ filter: { apply: async () => filtered } });
      expect(
        await dispatcher.call(FULL_CONTEXT, { name: 'crm-summary' })
      ).toEqual(filtered);
    });
  });

  describe('audit never stores argument values', () => {
    const SENTINEL = 'SENTINEL_7f3a';

    it('across every outcome, no entry contains a sentinel', async () => {
      const args = {
        query: `${SENTINEL}-q`,
        tag: `${SENTINEL}-t`,
        company: `${SENTINEL}-c`,
      };
      // success
      await dispatcher.call(FULL_CONTEXT, {
        name: 'find-contacts',
        arguments: args,
      });
      // invalid args (bad type alongside sentinels)
      await dispatcher.call(FULL_CONTEXT, {
        name: 'find-contacts',
        arguments: { ...args, limit: `${SENTINEL}-l` },
      });
      // unavailable name carrying sentinels
      await dispatcher.call(FULL_CONTEXT, {
        name: `${SENTINEL}-name`,
        arguments: args,
      });
      // write-class name
      await dispatcher.call(FULL_CONTEXT, {
        name: 'add-note',
        arguments: { contact_id: `${SENTINEL}-id`, content: `${SENTINEL}-x` },
      });
      // bad envelope carrying sentinels
      await dispatcher.call(FULL_CONTEXT, {
        name: `${SENTINEL}-n`,
        bad: SENTINEL,
      });
      await dispatcher.call(FULL_CONTEXT, `${SENTINEL}-raw`);
      // gate refusal
      settings.values.mcp_enabled = false;
      await dispatcher.call(FULL_CONTEXT, {
        name: 'find-contacts',
        arguments: args,
      });
      settings.values.mcp_enabled = true;
      // handler throw with the sentinel in its message
      handler.mockRejectedValueOnce(new Error(SENTINEL));
      await dispatcher.call(FULL_CONTEXT, {
        name: 'find-contacts',
        arguments: args,
      });

      expect(audit.records).toHaveLength(8);
      for (const record of audit.records) {
        expect(record.raw).not.toContain(SENTINEL);
        expect(record.description).not.toContain(SENTINEL);
      }
    });
  });

  describe('default handler factory', () => {
    it('binds the 69.3 factory for the entry', () => {
      const entry = AGENT_CATALOG.find((e) => e.name === 'crm-summary')!;
      const bound = defaultAgentHandlerFactory(entry, stubPack(audit.sink));
      expect(typeof bound).toBe('function');
    });
  });
});
