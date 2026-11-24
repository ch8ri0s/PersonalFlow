// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 70.4 — `refuseBusy`: a call the ledger's full call queue refuses is
 * answered `RATE_LIMITED` with a retry hint, carries the marker, is audited
 * `refused` / `queue_full` (coalesced per host in the 10 s window), and no
 * seam or tool runs.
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
  agentErrorResult,
  QUEUE_FULL_MESSAGE,
  queueFullResult,
} from '../../../../../src/shared/agentSurface/agentSurfaceTypes';
import type { AgentLedgerCallHandler } from '../../../../../src/electron/main/agentLedger';
import type {
  AgentCallGate,
  AgentRateLimiter,
} from '../../../../../src/electron/main/agentDispatcher/dispatcherSeams';
import {
  FULL_CONTEXT,
  manualScheduler,
  marked,
  parseText,
  recordingAuditSink,
  stubPack,
  testAuditor,
} from './dispatcherTestKit';

const HEX_64 = /^[0-9a-f]{64}$/;

describe('agent dispatcher refuseBusy (Story 70.4)', () => {
  let audit: ReturnType<typeof recordingAuditSink>;
  let timers: ReturnType<typeof manualScheduler>;
  let now: number;
  let createHandler: ReturnType<typeof vi.fn>;
  let gate: { check: ReturnType<typeof vi.fn<AgentCallGate['check']>> };
  let limiter: { check: ReturnType<typeof vi.fn<AgentRateLimiter['check']>> };
  let dispatcher: AgentLedgerCallHandler;

  beforeEach(() => {
    audit = recordingAuditSink();
    timers = manualScheduler();
    now = 0;
    createHandler = vi.fn(() => vi.fn());
    gate = { check: vi.fn<AgentCallGate['check']>(async () => null) };
    limiter = { check: vi.fn<AgentRateLimiter['check']>(async () => null) };
    dispatcher = createAgentDispatcher({
      services: stubPack(audit.sink),
      gate,
      limiter,
      createHandler: createHandler as unknown as AgentHandlerFactory,
      auditor: testAuditor(audit.sink, {
        now: () => now,
        schedule: timers.schedule,
      }),
    });
  });

  it('answers RATE_LIMITED with the retry hint and the marker; nothing runs', async () => {
    const result = await dispatcher.refuseBusy!(FULL_CONTEXT, {
      name: 'find-contacts',
      arguments: { query: 'Ann' },
    });
    expect(result).toEqual(marked(queueFullResult()));
    expect(parseText(result)).toEqual({
      error: {
        code: 'RATE_LIMITED',
        message: QUEUE_FULL_MESSAGE,
        retry_after_ms: 1000,
      },
    });
    expect(limiter.check).not.toHaveBeenCalled();
    expect(gate.check).not.toHaveBeenCalled();
    expect(createHandler).not.toHaveBeenCalled();
  });

  it('audits refused / queue_full with the served tool name', async () => {
    await dispatcher.refuseBusy!(FULL_CONTEXT, {
      name: 'find-contacts',
      arguments: { query: 'Ann' },
    });
    expect(audit.records).toHaveLength(1);
    expect(audit.records[0].meta).toMatchObject({
      action: 'agent_call',
      host_id: 'claude-code',
      session_id: 'session-1',
      tool: 'find-contacts',
      outcome: 'refused',
      reason: 'queue_full',
      entity_ids_returned: [],
    });
    expect(audit.records[0].meta.params_hash).toMatch(HEX_64);
    expect(audit.records[0].raw).not.toContain('Ann');
  });

  it('records tool: null for an unserved name, a malformed envelope or no params', async () => {
    for (const params of [
      { name: 'not-a-tool' },
      { name: 42 },
      'garbage',
      null,
    ]) {
      now += 20_000; // a fresh coalescing window per call
      await dispatcher.refuseBusy!(FULL_CONTEXT, params);
    }
    expect(audit.records.map((record) => record.meta.tool)).toEqual([
      null,
      null,
      null,
      null,
    ]);
    expect(
      audit.records.every((record) => record.meta.reason === 'queue_full')
    ).toBe(true);
  });

  it('hashes params exactly as the non-busy path hashes the same call', async () => {
    const hashOf = (index: number) => audit.records[index].meta.params_hash;
    const pairs: unknown[] = [
      // unserved name → the `unavailable` record
      { name: 'not-a-tool', arguments: { q: 1 } },
      { name: 'not-a-tool' },
      // malformed envelope → the `invalid_envelope` record
      'garbage',
      { name: 42 },
    ];
    for (const params of pairs) {
      now += 20_000;
      await dispatcher.refuseBusy!(FULL_CONTEXT, params);
      now += 20_000;
      await dispatcher.call(FULL_CONTEXT, params);
    }
    // served tool → a gate refusal of the same call
    gate.check.mockResolvedValueOnce(agentErrorResult('TOOL_OFF', 'off'));
    const served = { name: 'find-contacts', arguments: { query: 'Ann' } };
    now += 20_000;
    await dispatcher.refuseBusy!(FULL_CONTEXT, served);
    now += 20_000;
    await dispatcher.call(FULL_CONTEXT, served);

    expect(audit.records).toHaveLength(10);
    for (let i = 0; i < 10; i += 2) {
      expect(audit.records[i].meta.reason).toBe('queue_full');
      expect(audit.records[i + 1].meta.reason).not.toBe('queue_full');
      expect(hashOf(i)).toMatch(HEX_64);
      expect(hashOf(i)).toBe(hashOf(i + 1));
    }
    expect(audit.records[0].meta.tool).toBeNull();
    expect(audit.records[8].meta.tool).toBe('find-contacts');
  });

  it('coalesces busy refusals per host: one record, then one summary count', async () => {
    const call = { name: 'find-contacts', arguments: {} };
    for (let i = 0; i < 5; i++) {
      now = i * 1_000;
      await dispatcher.refuseBusy!(FULL_CONTEXT, call);
    }
    await dispatcher.refuseBusy!({ ...FULL_CONTEXT, host_id: 'cursor' }, call);
    expect(audit.records).toHaveLength(2);

    timers.fire();
    await vi.waitFor(() => expect(audit.records).toHaveLength(3));
    expect(audit.records[2].meta).toMatchObject({
      host_id: 'claude-code',
      reason: 'queue_full',
      coalesced: 4,
      tool: null,
    });
  });
});
