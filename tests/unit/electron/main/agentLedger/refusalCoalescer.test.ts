// SPDX-License-Identifier: EUPL-1.2
/**
 * The refusal coalescer (Story 70.1): a flat 10 s default, and per-reason
 * windows when the caller gives them (Story 71.8: the agent call auditor's
 * `agentRefusalWindowMs` gives the limiter's reasons 60 s).
 */
import { describe, it, expect, vi } from 'vitest';
import {
  REFUSAL_COALESCE_WINDOW_MS,
  RefusalCoalescer,
  type RefusalSummary,
} from '../../../../../src/electron/main/agentLedger/refusalCoalescer';
import { AGENT_LIMITER_AUDIT_WINDOW_MS } from '../../../../../src/electron/main/agentDispatcher/agentRateLimits';
import { agentRefusalWindowMs } from '../../../../../src/electron/main/agentDispatcher/agentCallAuditor';
import { manualScheduler } from '../agentDispatcher/dispatcherTestKit';

function coalescer(
  options: { windowMs?: number | ((reason: string) => number) } = {}
) {
  let clock = 0;
  const summaries: RefusalSummary[] = [];
  const scheduler = manualScheduler();
  const schedule = vi.fn(scheduler.schedule);
  const instance = new RefusalCoalescer({
    onSummary: (summary) => summaries.push(summary),
    now: () => clock,
    schedule,
    ...options,
  });
  return {
    instance,
    summaries,
    schedule,
    scheduler,
    at(ms: number) {
      clock = ms;
    },
  };
}

describe('RefusalCoalescer', () => {
  it("the auditor's window map: 60 s for the limiter's reasons, 10 s otherwise", () => {
    expect(AGENT_LIMITER_AUDIT_WINDOW_MS).toBe(60_000);
    expect(agentRefusalWindowMs('RATE_LIMITED')).toBe(60_000);
    expect(agentRefusalWindowMs('session_ceiling')).toBe(60_000);
    expect(agentRefusalWindowMs('TOOL_OFF')).toBe(REFUSAL_COALESCE_WINDOW_MS);
    expect(agentRefusalWindowMs('queue_full')).toBe(10_000);
  });

  it('the default is a flat 10 s for every reason (the hello coalescer)', () => {
    const c = coalescer();
    expect(c.instance.admit('claude-code', 'RATE_LIMITED')).toBe(true);
    c.at(10_000);
    expect(c.instance.admit('claude-code', 'RATE_LIMITED')).toBe(true);
  });

  it.each(['RATE_LIMITED', 'session_ceiling'])(
    '%s: one admit per minute per host; repeats summarised',
    (reason) => {
      const c = coalescer({ windowMs: agentRefusalWindowMs });
      expect(c.instance.admit('claude-code', reason)).toBe(true);
      c.at(30_000);
      expect(c.instance.admit('claude-code', reason)).toBe(false);
      c.at(59_999);
      expect(c.instance.admit('claude-code', reason)).toBe(false);
      // The window timer is scheduled for the rest of the minute.
      expect(c.schedule).toHaveBeenCalledWith(expect.any(Function), 30_000);
      // Another host has its own window.
      expect(c.instance.admit('codex-cli', reason)).toBe(true);
      c.at(60_000);
      expect(c.instance.admit('claude-code', reason)).toBe(true);
      expect(c.summaries).toEqual([
        { host: 'claude-code', reason, suppressed: 2 },
      ]);
    }
  );

  it('other reasons keep the 10 s window', () => {
    const c = coalescer({ windowMs: agentRefusalWindowMs });
    expect(c.instance.admit('claude-code', 'TOOL_OFF')).toBe(true);
    c.at(9_999);
    expect(c.instance.admit('claude-code', 'TOOL_OFF')).toBe(false);
    c.at(10_000);
    expect(c.instance.admit('claude-code', 'TOOL_OFF')).toBe(true);
  });

  it('a fixed windowMs applies to every reason', () => {
    const c = coalescer({ windowMs: 1_000 });
    expect(c.instance.admit('claude-code', 'RATE_LIMITED')).toBe(true);
    c.at(1_000);
    expect(c.instance.admit('claude-code', 'RATE_LIMITED')).toBe(true);
  });

  it('flushAll emits pending summaries', () => {
    const c = coalescer();
    c.instance.admit('claude-code', 'RATE_LIMITED');
    c.instance.admit('claude-code', 'RATE_LIMITED');
    c.instance.flushAll();
    expect(c.summaries).toEqual([
      { host: 'claude-code', reason: 'RATE_LIMITED', suppressed: 1 },
    ]);
  });
});
