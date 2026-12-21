// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 11.2 — RelationshipScoreScheduler (AD-19 domain scheduler).
 * AC-009 (nightly / boot catch-up / batching) and AC-010 (30 s debounce).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  RelationshipScoreScheduler,
  msUntilNextLocalHour,
  type ScoreSchedulerDeps,
} from '../../../../../src/services/kg/relationship/RelationshipScoreScheduler';

const MIN = 60_000;
const HOUR = 60 * MIN;

type Listener = (id: string) => void;

function setup(opts: {
  total?: number;
  latest?: number | null;
  batch?: number;
}) {
  let listener: Listener | null = null;
  const total = opts.total ?? 0;
  const pages: number[] = [];
  const recomputed: string[] = [];
  const deps: ScoreSchedulerDeps = {
    service: {
      recomputePage: vi.fn(({ after_id, limit }) => {
        const start = after_id === null ? 0 : Number(after_id) + 1;
        const processed = Math.max(0, Math.min(limit, total - start));
        pages.push(processed);
        return {
          processed,
          failed: 0,
          last_id: processed > 0 ? String(start + processed - 1) : null,
        };
      }),
      recompute: vi.fn((id: string) => {
        recomputed.push(id);
        return { success: true };
      }),
    },
    repository: { latestComputedAt: () => opts.latest ?? null },
    subscribe: (l) => {
      listener = l;
      return () => {
        listener = null;
      };
    },
    now: () => Date.now(),
  };
  const scheduler = new RelationshipScoreScheduler(deps, {
    batch_size: opts.batch ?? 500,
  });
  return {
    scheduler,
    deps,
    pages,
    recomputed,
    emit: (id: string) => listener?.(id),
    hasListener: () => listener !== null,
  };
}

describe('msUntilNextLocalHour', () => {
  it('returns the delay to the next local 03:00, rolling to tomorrow when past', () => {
    const at2 = new Date(2026, 9, 18, 2, 0, 0).getTime();
    expect(msUntilNextLocalHour(at2, 3)).toBe(HOUR);
    const at4 = new Date(2026, 9, 18, 4, 0, 0).getTime();
    expect(msUntilNextLocalHour(at4, 3)).toBe(23 * HOUR);
    const exactly3 = new Date(2026, 9, 18, 3, 0, 0).getTime();
    expect(msUntilNextLocalHour(exactly3, 3)).toBe(24 * HOUR);
  });
});

describe('RelationshipScoreScheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 18, 12, 0, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('AC-009: runs a full pass 10 minutes after boot when no pass ever ran', async () => {
    const s = setup({ total: 3, latest: null });
    await s.scheduler.start();
    await vi.advanceTimersByTimeAsync(10 * MIN - 1);
    expect(s.deps.service.recomputePage).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2);
    expect(s.deps.service.recomputePage).toHaveBeenCalled();
    s.scheduler.stop();
  });

  it('AC-009: runs the boot catch-up when the last pass is older than 24 h', async () => {
    const s = setup({ total: 1, latest: Date.now() - 25 * HOUR });
    await s.scheduler.start();
    await vi.advanceTimersByTimeAsync(10 * MIN + 1);
    expect(s.deps.service.recomputePage).toHaveBeenCalled();
    s.scheduler.stop();
  });

  it('AC-009: waits for the nightly 03:00 slot when the last pass is fresh', async () => {
    const s = setup({ total: 1, latest: Date.now() - HOUR });
    await s.scheduler.start();
    await vi.advanceTimersByTimeAsync(11 * MIN);
    expect(s.deps.service.recomputePage).not.toHaveBeenCalled();
    // 12:00 -> next 03:00 is 15 h away
    await vi.advanceTimersByTimeAsync(15 * HOUR);
    expect(s.deps.service.recomputePage).toHaveBeenCalled();
    s.scheduler.stop();
  });

  it('AC-009: processes 1200 contacts in batches of 500, yielding between ticks', async () => {
    const s = setup({ total: 1200, latest: null, batch: 500 });
    await s.scheduler.start();
    await vi.advanceTimersByTimeAsync(10 * MIN + 1);
    // Only the first tick has run: the scheduler yielded before the second.
    expect(s.pages).toEqual([500]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(s.pages).toEqual([500, 500, 200]);
    s.scheduler.stop();
  });

  it('AC-009: after a pass the next one is scheduled for the next night', async () => {
    const s = setup({ total: 1, latest: null });
    await s.scheduler.start();
    await vi.advanceTimersByTimeAsync(10 * MIN + 1_000);
    const calls = (s.deps.service.recomputePage as any).mock.calls.length;
    await vi.advanceTimersByTimeAsync(24 * HOUR);
    expect(
      (s.deps.service.recomputePage as any).mock.calls.length
    ).toBeGreaterThan(calls);
    s.scheduler.stop();
  });

  it('AC-010: an interaction insert recomputes that contact once, 30 s later', async () => {
    const s = setup({ latest: Date.now() });
    await s.scheduler.start();
    s.emit('c1');
    await vi.advanceTimersByTimeAsync(29_999);
    expect(s.recomputed).toEqual([]);
    await vi.advanceTimersByTimeAsync(2);
    expect(s.recomputed).toEqual(['c1']);
    s.scheduler.stop();
  });

  it('AC-010: repeated inserts within the window debounce to a single recompute', async () => {
    const s = setup({ latest: Date.now() });
    await s.scheduler.start();
    s.emit('c1');
    await vi.advanceTimersByTimeAsync(20_000);
    s.emit('c1');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(s.recomputed).toEqual([]);
    await vi.advanceTimersByTimeAsync(10_001);
    expect(s.recomputed).toEqual(['c1']);
    s.scheduler.stop();
  });

  it('AC-010: debounce is per contact', async () => {
    const s = setup({ latest: Date.now() });
    await s.scheduler.start();
    s.emit('c1');
    s.emit('c2');
    await vi.advanceTimersByTimeAsync(30_001);
    expect(s.recomputed.sort()).toEqual(['c1', 'c2']);
    s.scheduler.stop();
  });

  it('a throwing recompute does not break the scheduler', async () => {
    const s = setup({ latest: Date.now() });
    (s.deps.service.recompute as any).mockImplementationOnce(() => {
      throw new Error('boom');
    });
    await s.scheduler.start();
    s.emit('c1');
    await vi.advanceTimersByTimeAsync(30_001);
    s.emit('c2');
    await vi.advanceTimersByTimeAsync(30_001);
    expect(s.recomputed).toEqual(['c2']);
    s.scheduler.stop();
  });

  it('stop() cancels timers and unsubscribes; start() is idempotent', async () => {
    const s = setup({ total: 1, latest: null });
    await s.scheduler.start();
    await s.scheduler.start();
    s.emit('c1');
    expect(s.hasListener()).toBe(true);
    s.scheduler.stop();
    expect(s.hasListener()).toBe(false);
    expect(s.scheduler.isRunning()).toBe(false);
    await vi.advanceTimersByTimeAsync(48 * HOUR);
    expect(s.deps.service.recomputePage).not.toHaveBeenCalled();
    expect(s.recomputed).toEqual([]);
  });

  it('a failing page aborts the pass without throwing out of the timer', async () => {
    const s = setup({ total: 5, latest: null });
    (s.deps.service.recomputePage as any).mockImplementationOnce(() => {
      throw new Error('db locked');
    });
    await s.scheduler.start();
    await expect(
      vi.advanceTimersByTimeAsync(10 * MIN + 1_000)
    ).resolves.not.toThrow();
    s.scheduler.stop();
  });
});
