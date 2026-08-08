// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Story 53.7 (AC1/AC4) -- single-flight engine-run coordination.
 *
 * Proves: one engine run at a time shared across watch + poll + tap; a signal
 * arriving mid-run schedules exactly one trailing re-run; bursty signals
 * debounce into a single run. Native-module-free (no bridge, no db).
 */
import { describe, it, expect, vi } from 'vitest';
import {
  AppleSyncRunner,
  AppleSyncTrigger,
  type AppleSyncTriggerTimers,
} from '../../../../../src/plugins/apple-contacts/sync/AppleSyncTrigger';

/** A manually-resolvable promise for scripting in-flight runs. */
function deferred<T>(): { promise: Promise<T>; resolve: (v: T) => void } {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

/** Deterministic single-slot timer harness (last-scheduled wins, like debounce). */
function makeFakeTimers(): AppleSyncTriggerTimers & {
  flush: () => void;
  hasPending: () => boolean;
} {
  let pending: { fn: () => void; id: number } | null = null;
  let nextId = 1;
  return {
    set: (fn: () => void) => {
      const id = nextId++;
      pending = { fn, id };
      return id as unknown as ReturnType<typeof setTimeout>;
    },
    clear: (id) => {
      if (pending && pending.id === (id as unknown as number)) pending = null;
    },
    flush: () => {
      const p = pending;
      pending = null;
      p?.fn();
    },
    hasPending: () => pending !== null,
  };
}

describe('AppleSyncRunner (single-flight + trailing re-run)', () => {
  it('runs doRun once for a single call', async () => {
    const doRun = vi.fn().mockResolvedValue(undefined);
    const runner = new AppleSyncRunner(doRun);

    await runner.runOnce();

    expect(doRun).toHaveBeenCalledTimes(1);
    expect(runner.isRunning()).toBe(false);
  });

  it('coalesces N signals during a run into 1 run + exactly 1 trailing re-run', async () => {
    const gates = [deferred<void>(), deferred<void>()];
    let call = 0;
    const doRun = vi.fn().mockImplementation(() => gates[call++].promise);
    const runner = new AppleSyncRunner(doRun);

    const first = runner.runOnce(); // starts run #1 (pending on gate[0])
    expect(doRun).toHaveBeenCalledTimes(1);
    expect(runner.isRunning()).toBe(true);

    // Three more signals arrive WHILE run #1 is in flight -> coalesced, one trailing.
    const coalesced = [runner.runOnce(), runner.runOnce(), runner.runOnce()];
    expect(doRun).toHaveBeenCalledTimes(1); // still just the one run so far

    gates[0].resolve(); // finish run #1 -> trailing pass starts (run #2)
    await Promise.resolve();
    await Promise.resolve();
    expect(doRun).toHaveBeenCalledTimes(2);

    gates[1].resolve(); // finish run #2 -> no further trailing
    await Promise.all([first, ...coalesced]);
    expect(doRun).toHaveBeenCalledTimes(2);
    expect(runner.isRunning()).toBe(false);
  });

  it('runs again for a signal that arrives AFTER the previous run settled', async () => {
    const doRun = vi.fn().mockResolvedValue(undefined);
    const runner = new AppleSyncRunner(doRun);

    await runner.runOnce();
    await runner.runOnce();

    expect(doRun).toHaveBeenCalledTimes(2);
  });
});

describe('AppleSyncTrigger (debounced, over the shared runner)', () => {
  it('coalesces a burst of notify() calls into a single run', () => {
    const timers = makeFakeTimers();
    const doRun = vi.fn().mockResolvedValue(undefined);
    const runner = new AppleSyncRunner(doRun);
    const trigger = new AppleSyncTrigger(runner, 750, timers);

    trigger.notify();
    trigger.notify();
    trigger.notify();
    // Debounce window not yet elapsed -> nothing ran.
    expect(doRun).not.toHaveBeenCalled();
    expect(timers.hasPending()).toBe(true);

    timers.flush(); // window elapses once
    expect(doRun).toHaveBeenCalledTimes(1);
  });

  it('dispose() cancels a pending debounced run', () => {
    const timers = makeFakeTimers();
    const doRun = vi.fn().mockResolvedValue(undefined);
    const runner = new AppleSyncRunner(doRun);
    const trigger = new AppleSyncTrigger(runner, 750, timers);

    trigger.notify();
    expect(timers.hasPending()).toBe(true);

    trigger.dispose();
    expect(timers.hasPending()).toBe(false);
    timers.flush(); // no-op — nothing pending
    expect(doRun).not.toHaveBeenCalled();
  });
});
