// SPDX-License-Identifier: EUPL-1.2
/**
 * The refusal coalescer (Story 70.1) with per-reason windows (Story 71.8):
 * the limiter's reasons coalesce over 60 s, every other reason over 10 s.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  REFUSAL_COALESCE_WINDOW_MS,
  RefusalCoalescer,
  refusalCoalesceWindowMs,
  type RefusalSummary,
} from '../../../../../src/electron/main/agentLedger/refusalCoalescer';
import { AGENT_LIMITER_AUDIT_WINDOW_MS } from '../../../../../src/electron/main/agentDispatcher/agentRateLimits';
import { manualScheduler } from '../agentDispatcher/dispatcherTestKit';

function coalescer(options: { windowMs?: number } = {}) {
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
  it('maps each reason to its window', () => {
    expect(AGENT_LIMITER_AUDIT_WINDOW_MS).toBe(60_000);
    expect(refusalCoalesceWindowMs('RATE_LIMITED')).toBe(60_000);
    expect(refusalCoalesceWindowMs('session_ceiling')).toBe(60_000);
    expect(refusalCoalesceWindowMs('TOOL_OFF')).toBe(
      REFUSAL_COALESCE_WINDOW_MS
    );
    expect(refusalCoalesceWindowMs('queue_full')).toBe(10_000);
  });

  it.each(['RATE_LIMITED', 'session_ceiling'])(
    '%s: one admit per minute per host; repeats summarised',
    (reason) => {
      const c = coalescer();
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
    const c = coalescer();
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
