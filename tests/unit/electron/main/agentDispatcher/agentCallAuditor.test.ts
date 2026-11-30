// SPDX-License-Identifier: EUPL-1.2
/**
 * The AD-25 auditor in isolation (Story 71.2): outcome mapping, the reason
 * seam, readiness, and write failures that never reach the pipeline.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const log = vi.hoisted(() => ({
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
}));
vi.mock('../../../../../src/utils/logger', () => ({ logger: log }));

import type { AgentDispatchContext } from '../../../../../src/electron/main/agentDispatcher/dispatcherSeams';
import { getCatalogEntry } from '../../../../../src/mcp/catalog';
import { agentErrorResult } from '../../../../../src/shared/agentSurface/agentSurfaceTypes';
import {
  FULL_CONTEXT,
  manualScheduler,
  memoryKeychain,
  recordingAuditSink,
  testAuditor,
} from './dispatcherTestKit';

const CTX: AgentDispatchContext = {
  ...FULL_CONTEXT,
  at: '2026-11-18T10:00:00.000Z',
};
const ENTRY = getCatalogEntry('find-contacts');
const OK = { content: [{ type: 'text' as const, text: '{"contacts":[]}' }] };

describe('createAgentCallAuditor', () => {
  let audit: ReturnType<typeof recordingAuditSink>;

  beforeEach(() => {
    audit = recordingAuditSink();
    vi.clearAllMocks();
  });

  it('ready: needs both a sink and a key', async () => {
    expect(await testAuditor(audit.sink).ready()).toBe(true);
    expect(await testAuditor(null).ready()).toBe(false);
    const { keychain, state } = memoryKeychain();
    state.failSave = true;
    expect(await testAuditor(audit.sink, { keychain }).ready()).toBe(false);
  });

  it('a typed refusal takes the reason override (71.8 / 70.4 seam)', async () => {
    await testAuditor(audit.sink).record(CTX, {
      kind: 'tool',
      entry: ENTRY,
      args: {},
      result: agentErrorResult('RATE_LIMITED', 'ceiling'),
      status: 'failed',
      reason: 'session_ceiling',
    });
    expect(audit.records[0].meta).toMatchObject({
      outcome: 'refused',
      reason: 'session_ceiling',
    });
  });

  it.each([
    ['RATE_LIMITED', undefined, 60_000],
    ['session_ceiling', 'session_ceiling' as const, 60_000],
    ['TOOL_OFF', undefined, 10_000],
  ] as const)(
    'Story 71.8: %s refusals coalesce over their own window',
    async (expected, reason, windowMs) => {
      let clock = 0;
      const auditor = testAuditor(audit.sink, {
        now: () => clock,
        schedule: manualScheduler().schedule,
      });
      const code = expected === 'TOOL_OFF' ? 'TOOL_OFF' : 'RATE_LIMITED';
      const refuse = () =>
        auditor.record(CTX, {
          kind: 'tool',
          entry: ENTRY,
          args: {},
          result: agentErrorResult(code, 'no'),
          status: 'failed',
          ...(reason ? { reason } : {}),
        });
      const fresh = () =>
        audit.records.filter((r) => r.meta.coalesced === undefined);
      await refuse();
      clock = windowMs - 1;
      await refuse();
      expect(fresh()).toHaveLength(1);
      expect(fresh()[0].meta.reason).toBe(expected);
      clock = windowMs;
      await refuse();
      expect(fresh()).toHaveLength(2);
    }
  );

  it('the description holds tuple fields only', async () => {
    await testAuditor(audit.sink).record(CTX, {
      kind: 'tool',
      entry: ENTRY,
      args: { query: 'Ann' },
      result: OK,
      status: 'succeeded',
    });
    expect(audit.records[0].description).toBe(
      'Agent call by claude-code to find-contacts: succeeded'
    );
    await testAuditor(audit.sink).record(CTX, {
      kind: 'unavailable',
      name: 'whatever',
      args: {},
    });
    expect(audit.records[1].description).toBe(
      'Agent call by claude-code to an unserved tool: refused (NOT_AVAILABLE_TO_HOSTS)'
    );
  });

  it('a summary row says how many calls it folds', async () => {
    const timers = manualScheduler();
    const auditor = testAuditor(audit.sink, {
      now: () => 0,
      schedule: timers.schedule,
    });
    const refused = {
      kind: 'unavailable' as const,
      name: 'x',
      args: {},
    };
    await auditor.record(CTX, refused);
    await auditor.record({ ...CTX, at: '2026-11-18T10:00:05.000Z' }, refused);
    auditor.flush();
    await vi.waitFor(() => expect(audit.records).toHaveLength(2));
    expect(audit.records[1].description).toBe(
      'Agent call by claude-code to an unserved tool: refused (NOT_AVAILABLE_TO_HOSTS), 1 more'
    );
    expect(audit.records[1].meta.at).toBe('2026-11-18T10:00:05.000Z');
  });

  it('Story 70.6: flush resolves only once the summary write finished', async () => {
    const timers = manualScheduler();
    const auditor = testAuditor(audit.sink, {
      now: () => 0,
      schedule: timers.schedule,
    });
    const refused = { kind: 'unavailable' as const, name: 'x', args: {} };
    await auditor.record(CTX, refused);
    await auditor.record(CTX, refused);
    let finishWrite!: () => void;
    audit.sink.logEvent.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishWrite = () => resolve({ success: true });
        })
    );
    let flushed = false;
    const flushing = auditor.flush().then(() => {
      flushed = true;
    });
    await vi.waitFor(() => expect(finishWrite).toBeTypeOf('function'));
    await Promise.resolve();
    expect(flushed).toBe(false);
    finishWrite();
    await flushing;
    expect(flushed).toBe(true);
    // Nothing pending: a second flush resolves at once.
    await expect(auditor.flush()).resolves.toBeUndefined();
  });

  it('a window with no repeat writes no summary', async () => {
    const timers = manualScheduler();
    const auditor = testAuditor(audit.sink, {
      now: () => 0,
      schedule: timers.schedule,
    });
    await auditor.record(CTX, { kind: 'unavailable', name: 'x', args: {} });
    auditor.flush();
    timers.fire();
    await Promise.resolve();
    expect(audit.records).toHaveLength(1);
  });

  it('a failed or throwing write is logged, never thrown', async () => {
    const outcome = {
      kind: 'tool' as const,
      entry: ENTRY,
      args: {},
      result: OK,
      status: 'succeeded' as const,
    };
    audit.sink.logEvent.mockResolvedValueOnce({ success: false });
    await expect(
      testAuditor(audit.sink).record(CTX, outcome)
    ).resolves.toBeUndefined();
    audit.sink.logEvent.mockRejectedValueOnce(new Error('SECRET disk'));
    await expect(
      testAuditor(audit.sink).record(CTX, outcome)
    ).resolves.toBeUndefined();
    expect(log.error).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(log.error.mock.calls)).not.toContain('SECRET');
  });

  it('a sink gone after the tool ran: logged only', async () => {
    let sink: typeof audit.sink | null = audit.sink;
    const { keychain } = memoryKeychain();
    const { createAgentCallAuditor } =
      await import('../../../../../src/electron/main/agentDispatcher/agentCallAuditor');
    const { createParamsHasher } =
      await import('../../../../../src/electron/main/agentDispatcher/paramsHash');
    const auditor = createAgentCallAuditor({
      getAuditLog: () => sink,
      hasher: createParamsHasher({ keychain }),
    });
    expect(await auditor.ready()).toBe(true);
    sink = null;
    await auditor.record(CTX, {
      kind: 'tool',
      entry: ENTRY,
      args: {},
      result: OK,
      status: 'succeeded',
    });
    expect(audit.records).toHaveLength(0);
    expect(log.warn).toHaveBeenCalledWith(
      'Agent call not recorded: audit log unavailable',
      { tool: 'find-contacts', outcome: 'succeeded' }
    );
  });

  it('no key at record time: nothing written, logged', async () => {
    const { keychain, state } = memoryKeychain();
    state.failLoad = true;
    await testAuditor(audit.sink, { keychain }).record(CTX, {
      kind: 'invalid_envelope',
      params: 42,
    });
    expect(audit.records).toHaveLength(0);
    expect(log.warn).toHaveBeenCalledWith(
      'Agent call not recorded: params-hash key unavailable',
      { tool: null, outcome: 'refused' }
    );
  });
});
