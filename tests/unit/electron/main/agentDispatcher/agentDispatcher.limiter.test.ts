// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.8 through the dispatcher pipeline: the real per-host limiter, the
 * real 71.3 gate and the real AD-25 auditor on one injected clock. Every row
 * of the I/O matrix that touches the audit, the reconnect or the tool run;
 * the limiter's own arithmetic is in `agentRateLimiter.test.ts`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  createAgentDispatcher,
  type AgentHandlerFactory,
} from '../../../../../src/electron/main/agentDispatcher/agentDispatcher';
import {
  createAgentRateLimiter,
  createMemoryRateLimitStore,
  type AgentRateLimitStore,
} from '../../../../../src/electron/main/agentDispatcher/agentRateLimiter';
import { AGENT_RATE_LIMITS } from '../../../../../src/electron/main/agentDispatcher/agentRateLimits';
import { MAX_RETURNED_ENTITY_IDS } from '../../../../../src/electron/main/agentDispatcher/returnedEntityIds';
import { createHostGrantGate } from '../../../../../src/electron/main/agentDispatcher/hostGrantGate';
import type { AgentLedgerCallContext } from '../../../../../src/electron/main/agentLedger';
import type { AgentLedgerCallHandler } from '../../../../../src/electron/main/agentLedger';
import type { AgentToolResult } from '../../../../../src/mcp/catalog/handlerTypes';
import { readAgentErrorCode } from '../../../../../src/shared/agentSurface/agentSurfaceTypes';
import {
  fakeGrants,
  fakeSettings,
  manualScheduler,
  parseText,
  recordingAuditSink,
  stubPack,
  testAuditor,
} from './dispatcherTestKit';

const MINUTE = 60_000;

function session(
  host: AgentLedgerCallContext['host_id'],
  session_id: string
): AgentLedgerCallContext {
  return { host_id: host, session_id, profile: 'full' };
}

const A1 = session('claude-code', 'a1');
const A2 = session('claude-code', 'a2');
const B1 = session('codex-cli', 'b1');

function uuid(n: number): string {
  return `00000000-0000-4000-8000-${n.toString().padStart(12, '0')}`;
}

function text(body: unknown): AgentToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(body) }] };
}

const FIND = { name: 'find-contacts', arguments: { query: 'Ann' } };

describe('dispatcher with the per-host limiter (Story 71.8)', () => {
  let clock: number;
  let audit: ReturnType<typeof recordingAuditSink>;
  let scheduler: ReturnType<typeof manualScheduler>;
  let handler: ReturnType<typeof vi.fn>;
  let store: AgentRateLimitStore;
  let dispatcher: AgentLedgerCallHandler;

  function build(hidden: string[] = []): AgentLedgerCallHandler {
    const settings = fakeSettings({ mcp_enabled: true });
    const grants = fakeGrants();
    return createAgentDispatcher({
      services: stubPack(audit.sink, {}, { hidden }),
      limiter: createAgentRateLimiter({ store, now: () => clock }),
      gate: createHostGrantGate({
        getSettingsService: () => settings.service,
        getGrantService: () => grants.service as any,
      }),
      createHandler: (() => handler) as unknown as AgentHandlerFactory,
      auditor: testAuditor(audit.sink, {
        now: () => clock,
        schedule: scheduler.schedule,
      }),
    });
  }

  beforeEach(() => {
    clock = 1_000_000;
    audit = recordingAuditSink();
    scheduler = manualScheduler();
    handler = vi.fn().mockResolvedValue(text({ contacts: [] }));
    store = createMemoryRateLimitStore();
    dispatcher = build();
  });

  async function calls(
    context: AgentLedgerCallContext,
    params: unknown,
    times: number
  ): Promise<AgentToolResult[]> {
    const results: AgentToolResult[] = [];
    for (let i = 0; i < times; i += 1) {
      results.push(await dispatcher.call(context, params));
    }
    return results;
  }

  /**
   * Make `ids` the next reads' results, at most
   * {@link MAX_RETURNED_ENTITY_IDS} per response (the most one is counted
   * for), and run those reads. Returns the last one.
   */
  async function readAll(
    context: AgentLedgerCallContext,
    ids: string[]
  ): Promise<AgentToolResult> {
    let last: AgentToolResult = text({ contacts: [] });
    for (let i = 0; i < ids.length; i += MAX_RETURNED_ENTITY_IDS) {
      const page = ids.slice(i, i + MAX_RETURNED_ENTITY_IDS);
      handler.mockResolvedValueOnce(
        text({ contacts: page.map((id) => ({ id })) })
      );
      last = await dispatcher.call(context, FIND);
    }
    return last;
  }

  const refusedRows = () =>
    audit.records.filter((r) => r.meta.outcome === 'refused');

  it('under budget: 59 reads all run; no limiter audit row', async () => {
    const results = await calls(A1, FIND, 59);
    expect(results.every((r) => r.isError === undefined)).toBe(true);
    expect(handler).toHaveBeenCalledTimes(59);
    expect(refusedRows()).toHaveLength(0);
    // Successes are counted, never audited by the limiter: one row per call.
    expect(audit.records).toHaveLength(59);
  });

  it('read budget: the 61st read is RATE_LIMITED with a retry hint; one audit row per minute; another host still runs', async () => {
    await calls(A1, FIND, 60);
    const refused = await calls(A1, FIND, 5);
    for (const result of refused) {
      expect(readAgentErrorCode(result)).toBe('RATE_LIMITED');
      expect(
        (parseText(result) as { error: { retry_after_ms: number } }).error
          .retry_after_ms
      ).toBeGreaterThan(0);
    }
    expect(handler).toHaveBeenCalledTimes(60);
    expect(refusedRows()).toHaveLength(1);
    expect(refusedRows()[0].meta).toMatchObject({
      host_id: 'claude-code',
      tool: 'find-contacts',
      outcome: 'refused',
      reason: 'RATE_LIMITED',
    });

    // Still inside the 60 s audit window: coalesced, not a new row.
    clock += MINUTE - 1;
    // The budget has not freed either (oldest call at +0).
    expect(readAgentErrorCode(await dispatcher.call(A1, FIND))).toBe(
      'RATE_LIMITED'
    );
    expect(refusedRows()).toHaveLength(1);

    expect((await dispatcher.call(B1, FIND)).isError).toBeUndefined();

    // The window closes: one summary row for the coalesced hits.
    scheduler.fire();
    await vi.waitFor(() => expect(refusedRows()).toHaveLength(2));
    expect(refusedRows()[1].meta).toMatchObject({
      reason: 'RATE_LIMITED',
      coalesced: 5,
    });
  });

  it('a limiter hit a full minute after the first is audited again', async () => {
    await calls(A1, FIND, 61);
    expect(refusedRows()).toHaveLength(1);
    // Every counted call has left the budget window, and so has the audit
    // window the first refusal opened.
    clock += MINUTE;
    await calls(A1, FIND, 61);
    expect(refusedRows()).toHaveLength(2);
    expect(refusedRows()[1].meta.coalesced).toBeUndefined();
  });

  // The write budget is covered in agentRateLimiter.test.ts: write and
  // propose-only tools are not served to ledger hosts until 77.6
  // (`LEDGER_SERVED_CLASSES`), so a write never reaches the limiter here.

  it('61 concurrent calls from one host: exactly 60 run', async () => {
    const results = await Promise.all(
      Array.from({ length: 61 }, (_, i) =>
        dispatcher.call(i % 2 ? A1 : A2, FIND)
      )
    );
    expect(results.filter((r) => r.isError === undefined)).toHaveLength(60);
    expect(
      results.filter((r) => readAgentErrorCode(r) === 'RATE_LIMITED')
    ).toHaveLength(1);
    expect(handler).toHaveBeenCalledTimes(60);
  });

  it('shared budget: two sessions of one host, 40 reads each, are capped together at 60', async () => {
    const first = await calls(A1, FIND, 40);
    const second = await calls(A2, FIND, 40);
    const ran = [...first, ...second].filter((r) => r.isError === undefined);
    expect(ran).toHaveLength(60);
    expect(handler).toHaveBeenCalledTimes(60);
    expect((await dispatcher.call(B1, FIND)).isError).toBeUndefined();
  });

  it('reconnect: a host at 60 reads that reconnects is still refused until the window frees', async () => {
    await calls(A1, FIND, 60);
    // The ledger drops the session; the dispatcher install (and its store)
    // stays. A new session of the same host:
    const reconnected = session('claude-code', 'after-reconnect');
    expect(readAgentErrorCode(await dispatcher.call(reconnected, FIND))).toBe(
      'RATE_LIMITED'
    );
    clock += MINUTE;
    expect((await dispatcher.call(reconnected, FIND)).isError).toBeUndefined();
  });

  it('entity ceiling: the crossing call completes; after a reconnect the next call is session_ceiling', async () => {
    const max = AGENT_RATE_LIMITS.max_distinct_entities;
    const ids = Array.from({ length: max }, (_, i) => uuid(i));
    const crossing = await readAll(A1, ids);
    expect(crossing.isError).toBeUndefined();
    const pages = Math.ceil(max / MAX_RETURNED_ENTITY_IDS);
    expect(audit.records.at(-1)!.meta.entity_ids_returned).toHaveLength(
      MAX_RETURNED_ENTITY_IDS
    );

    const reconnected = session('claude-code', 'after-reconnect');
    const refused = await dispatcher.call(reconnected, { name: 'crm-summary' });
    expect(readAgentErrorCode(refused)).toBe('RATE_LIMITED');
    expect(handler).toHaveBeenCalledTimes(pages);
    expect(audit.records.at(-1)!.meta).toMatchObject({
      outcome: 'refused',
      reason: 'session_ceiling',
      tool: 'crm-summary',
    });
    expect((await dispatcher.call(B1, FIND)).isError).toBeUndefined();
  });

  it('bytes ceiling: cumulative filtered bytes ≥ 2 MB refuse the next call', async () => {
    handler.mockResolvedValueOnce({
      content: [
        {
          type: 'text',
          text: 'x'.repeat(AGENT_RATE_LIMITS.max_response_bytes),
        },
      ],
    });
    expect((await dispatcher.call(A1, FIND)).isError).toBeUndefined();
    await dispatcher.call(A1, FIND);
    expect(audit.records.at(-1)!.meta.reason).toBe('session_ceiling');
  });

  it('traversal ceiling: the 51st traversal is refused; a non-traversal read still runs', async () => {
    const relations = {
      name: 'get-relations',
      arguments: { entity_id: uuid(1) },
    };
    for (let i = 0; i < 50; i += 1) {
      expect((await dispatcher.call(A1, relations)).isError).toBeUndefined();
      clock += 2_000;
    }
    await dispatcher.call(A1, relations);
    expect(audit.records.at(-1)!.meta).toMatchObject({
      tool: 'get-relations',
      reason: 'session_ceiling',
    });
    expect((await dispatcher.call(A1, FIND)).isError).toBeUndefined();
  });

  it.each([
    ['find-duplicates', {}],
    ['find-path', { from_id: uuid(1), to_id: uuid(2) }],
    ['crm-summary', {}],
    ['gap-analysis', {}],
  ])(
    'heavy tool %s after the bytes ceiling is refused session_ceiling and never runs',
    async (name, args) => {
      handler.mockResolvedValueOnce({
        content: [
          {
            type: 'text',
            text: 'x'.repeat(AGENT_RATE_LIMITS.max_response_bytes),
          },
        ],
      });
      await dispatcher.call(A1, FIND);
      handler.mockClear();
      const result = await dispatcher.call(A1, { name, arguments: args });
      expect(readAgentErrorCode(result)).toBe('RATE_LIMITED');
      expect(handler).not.toHaveBeenCalled();
      expect(audit.records.at(-1)!.meta).toMatchObject({
        tool: name,
        outcome: 'refused',
        reason: 'session_ceiling',
      });
    }
  );

  it('session_ceiling hits are audited at most once per minute per host', async () => {
    handler.mockResolvedValueOnce({
      content: [
        {
          type: 'text',
          text: 'x'.repeat(AGENT_RATE_LIMITS.max_response_bytes),
        },
      ],
    });
    await dispatcher.call(A1, FIND);
    await calls(A1, FIND, 3);
    clock += MINUTE - 1;
    await calls(A1, FIND, 3);
    const ceiling = () =>
      audit.records.filter((r) => r.meta.reason === 'session_ceiling');
    expect(ceiling()).toHaveLength(1);
    clock += 1;
    await dispatcher.call(A1, FIND);
    // The minute is over: the pending summary and a fresh row.
    expect(ceiling()).toHaveLength(3);
    expect(ceiling()[1].meta.coalesced).toBe(5);
  });

  it('a gate refusal returns its budget unit: a pending host keeps getting HOST_NOT_ENABLED', async () => {
    const settings = fakeSettings({ mcp_enabled: true });
    const grants = fakeGrants();
    grants.states['claude-code'] = 'pending';
    dispatcher = createAgentDispatcher({
      services: stubPack(audit.sink),
      limiter: createAgentRateLimiter({ store, now: () => clock }),
      gate: createHostGrantGate({
        getSettingsService: () => settings.service,
        getGrantService: () => grants.service as any,
      }),
      createHandler: (() => handler) as unknown as AgentHandlerFactory,
      auditor: testAuditor(audit.sink, {
        now: () => clock,
        schedule: scheduler.schedule,
      }),
    });
    for (const result of await calls(A1, FIND, 65)) {
      expect(readAgentErrorCode(result)).toBe('HOST_NOT_ENABLED');
    }
    expect(store.usage('claude-code').reads).toHaveLength(0);
  });

  it('a scope refusal returns its budget unit', async () => {
    dispatcher = build([uuid(9)]);
    const outOfScope = {
      name: 'get-relations',
      arguments: { entity_id: uuid(9) },
    };
    for (let i = 0; i < 65; i += 1) {
      const result = await dispatcher.call(A1, outOfScope);
      expect(readAgentErrorCode(result)).toBeNull();
      expect(result.isError).toBe(true);
    }
    expect(handler).not.toHaveBeenCalled();
    expect(store.usage('claude-code').reads).toHaveLength(0);
  });

  it('store throws: RATE_LIMITED, audited RATE_LIMITED, the tool never runs', async () => {
    store = {
      usage: () => {
        throw new Error('limiter store corrupted');
      },
    };
    dispatcher = build();
    const result = await dispatcher.call(A1, FIND);
    expect(readAgentErrorCode(result)).toBe('RATE_LIMITED');
    expect(handler).not.toHaveBeenCalled();
    expect(audit.records).toHaveLength(1);
    expect(audit.records[0].meta).toMatchObject({
      outcome: 'refused',
      reason: 'RATE_LIMITED',
    });
    expect(audit.records[0].raw).not.toContain('corrupted');
  });

  it('window frees: 60 s after the oldest counted call the next read runs', async () => {
    await calls(A1, FIND, 60);
    clock += MINUTE;
    expect((await dispatcher.call(A1, FIND)).isError).toBeUndefined();
  });

  it('ceiling window: 24 h after the earliest counted entities, calls run again', async () => {
    await readAll(
      A1,
      Array.from({ length: AGENT_RATE_LIMITS.max_distinct_entities }, (_, i) =>
        uuid(i)
      )
    );
    expect(readAgentErrorCode(await dispatcher.call(A1, FIND))).toBe(
      'RATE_LIMITED'
    );
    clock += AGENT_RATE_LIMITS.ceiling_window_ms;
    expect((await dispatcher.call(A1, FIND)).isError).toBeUndefined();
  });
});
