// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * OutlookAutoSyncScheduler — Story 54.5 I/O matrix: interval tick, tick while
 * disabled, focus burst + recent-completion skip, run in flight, runner skips,
 * toggle without restart, progress events, idempotent start/stop.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  OUTLOOK_AUTO_SYNC_INTERVAL_MS,
  OUTLOOK_AUTO_SYNC_KEY,
  OutlookAutoSyncScheduler,
  isOutlookAutoSyncEnabled,
  type OutlookSyncProgressEvent,
} from '../../../../src/plugins/outlook/sync/OutlookAutoSyncScheduler';
import type {
  OutlookSyncData,
  OutlookSyncStatusData,
} from '../../../../src/plugins/outlook/sync/OutlookSyncRunner';
import type { ServiceResult } from '../../../../src/utils/ServiceResultBuilder';
import { logger } from '../../../../src/utils/logger';

const INTERVAL = 1_000;
const DEBOUNCE = 100;
const MIN_AGE = 5 * 60_000;
const NOW = Date.parse('2026-11-30T12:00:00.000Z');

const COMPLETED: ServiceResult<OutlookSyncData> = {
  success: true,
  data: {
    status: 'completed',
    applied: 2,
    conflicts: 0,
    skipped: 0,
    failed: 0,
    aborted: false,
    quarantined_new: 0,
  },
};

interface Harness {
  scheduler: OutlookAutoSyncScheduler;
  runNow: ReturnType<typeof vi.fn>;
  getStatus: ReturnType<typeof vi.fn>;
  settingsGet: ReturnType<typeof vi.fn>;
  events: OutlookSyncProgressEvent[];
  focus: () => void;
  unsubscribeFocus: ReturnType<typeof vi.fn>;
  onWindowFocus: ReturnType<typeof vi.fn>;
  setSetting: (value: unknown) => void;
  setLastCompleted: (iso: string | null) => void;
}

function makeHarness(
  options: {
    runResult?: () => Promise<ServiceResult<OutlookSyncData>>;
    withSettings?: boolean;
    emitThrows?: boolean;
  } = {}
): Harness {
  let setting: unknown = null;
  let lastCompleted: string | null = null;
  let focusCallback: (() => void) | null = null;
  const events: OutlookSyncProgressEvent[] = [];
  const runNow = vi.fn(options.runResult ?? (async () => COMPLETED));
  const getStatus = vi.fn(
    async (): Promise<ServiceResult<OutlookSyncStatusData>> => ({
      success: true,
      data: { last_completed_at: lastCompleted, in_progress: false },
    })
  );
  const settingsGet = vi.fn(async () => setting);
  const unsubscribeFocus = vi.fn(() => {
    focusCallback = null;
  });
  const onWindowFocus = vi.fn((callback: () => void) => {
    focusCallback = callback;
    return unsubscribeFocus;
  });
  const scheduler = new OutlookAutoSyncScheduler(
    {
      runner: { runNow, getStatus },
      settings:
        options.withSettings === false
          ? null
          : { get: settingsGet, set: vi.fn() },
      emitProgress: (event) => {
        if (options.emitThrows) throw new Error('renderer gone');
        events.push(event);
      },
      onWindowFocus,
    },
    {
      intervalMs: INTERVAL,
      focusDebounceMs: DEBOUNCE,
      focusMinAgeMs: MIN_AGE,
      random: () => 0.5, // no jitter
      now: () => Date.now(),
    }
  );
  return {
    scheduler,
    runNow,
    getStatus,
    settingsGet,
    events,
    focus: () => focusCallback?.(),
    unsubscribeFocus,
    onWindowFocus,
    setSetting: (value) => {
      setting = value;
    },
    setLastCompleted: (iso) => {
      lastCompleted = iso;
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('isOutlookAutoSyncEnabled', () => {
  it.each([
    [null, true],
    [undefined, true],
    ['true', true],
    [true, true],
    ['', true],
    ['false', false],
    [false, false],
  ])('%s → %s', (value, expected) => {
    expect(isOutlookAutoSyncEnabled(value)).toBe(expected);
  });
});

describe('OutlookAutoSyncScheduler — interval', () => {
  it('runs once per interval with the setting unset, bracketed by progress', async () => {
    const h = makeHarness();
    h.scheduler.start();

    await vi.advanceTimersByTimeAsync(INTERVAL - 1);
    expect(h.runNow).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(h.runNow).toHaveBeenCalledTimes(1);
    expect(h.settingsGet).toHaveBeenCalledWith(OUTLOOK_AUTO_SYNC_KEY);
    expect(h.events).toEqual([
      { phase: 'started', trigger: 'interval' },
      { phase: 'finished', trigger: 'interval', status: 'completed' },
    ]);

    await vi.advanceTimersByTimeAsync(INTERVAL);
    expect(h.runNow).toHaveBeenCalledTimes(2);
    h.scheduler.stop();
  });

  it("runs with the setting 'true'", async () => {
    const h = makeHarness();
    h.setSetting('true');
    h.scheduler.start();
    await vi.advanceTimersByTimeAsync(INTERVAL);
    expect(h.runNow).toHaveBeenCalledTimes(1);
    h.scheduler.stop();
  });

  it('defaults to 15 minutes with ±10% jitter on the first tick only', async () => {
    const runNow = vi.fn(async () => COMPLETED);
    const scheduler = new OutlookAutoSyncScheduler(
      {
        runner: {
          runNow,
          getStatus: vi.fn(async () => ({
            success: true,
            data: { last_completed_at: null, in_progress: false },
          })),
        },
        settings: null,
        emitProgress: vi.fn(),
        onWindowFocus: () => () => {},
      },
      { random: () => 1 } // +10%
    );
    scheduler.start();
    const first = OUTLOOK_AUTO_SYNC_INTERVAL_MS * 1.1;
    await vi.advanceTimersByTimeAsync(first - 1);
    expect(runNow).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(runNow).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(OUTLOOK_AUTO_SYNC_INTERVAL_MS);
    expect(runNow).toHaveBeenCalledTimes(2);
    scheduler.stop();
  });

  it('jitters the first tick down by up to 10%', async () => {
    const runNow = vi.fn(async () => COMPLETED);
    const scheduler = new OutlookAutoSyncScheduler(
      {
        runner: { runNow, getStatus: vi.fn() },
        settings: null,
        emitProgress: vi.fn(),
        onWindowFocus: () => () => {},
      },
      { intervalMs: 1_000, random: () => 0 } // -10%
    );
    scheduler.start();
    await vi.advanceTimersByTimeAsync(900);
    expect(runNow).toHaveBeenCalledTimes(1);
    scheduler.stop();
  });

  it("does not run while the setting is 'false' (string or boolean)", async () => {
    const h = makeHarness();
    h.setSetting('false');
    h.scheduler.start();
    await vi.advanceTimersByTimeAsync(INTERVAL * 3);
    h.setSetting(false);
    await vi.advanceTimersByTimeAsync(INTERVAL * 2);
    expect(h.runNow).not.toHaveBeenCalled();
    expect(h.events).toEqual([]);
    h.scheduler.stop();
  });

  it('reads the new value on the next tick after a toggle, with no restart', async () => {
    const h = makeHarness();
    h.setSetting('false');
    h.scheduler.start();
    await vi.advanceTimersByTimeAsync(INTERVAL);
    expect(h.runNow).not.toHaveBeenCalled();

    h.setSetting('true');
    await vi.advanceTimersByTimeAsync(INTERVAL);
    expect(h.runNow).toHaveBeenCalledTimes(1);

    h.setSetting('false');
    await vi.advanceTimersByTimeAsync(INTERVAL);
    expect(h.runNow).toHaveBeenCalledTimes(1);
    h.scheduler.stop();
  });

  it('skips the trigger when the setting cannot be read', async () => {
    const h = makeHarness();
    h.settingsGet.mockRejectedValue(new Error('db locked'));
    h.scheduler.start();
    await vi.advanceTimersByTimeAsync(INTERVAL);
    expect(h.runNow).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      'Outlook auto-sync setting unreadable, trigger skipped',
      { error: 'db locked' }
    );
    h.scheduler.stop();
  });

  it('runs (default-on) when the host gave no settings accessor', async () => {
    const h = makeHarness({ withSettings: false });
    h.scheduler.start();
    await vi.advanceTimersByTimeAsync(INTERVAL);
    expect(h.runNow).toHaveBeenCalledTimes(1);
    h.scheduler.stop();
  });

  it('logs a failed run and still runs on the next tick', async () => {
    const h = makeHarness({
      runResult: async () => ({ success: false, error: 'Graph 500' }),
    });
    h.scheduler.start();
    await vi.advanceTimersByTimeAsync(INTERVAL);
    expect(h.events.at(-1)).toEqual({
      phase: 'finished',
      trigger: 'interval',
      status: 'failed',
    });
    expect(logger.warn).toHaveBeenCalledWith('Outlook background sync failed', {
      trigger: 'interval',
      error: 'Graph 500',
    });
    await vi.advanceTimersByTimeAsync(INTERVAL);
    expect(h.runNow).toHaveBeenCalledTimes(2);
    h.scheduler.stop();
  });

  it('survives a runner that throws', async () => {
    const h = makeHarness({
      runResult: async () => {
        throw new Error('boom');
      },
    });
    h.scheduler.start();
    await vi.advanceTimersByTimeAsync(INTERVAL);
    expect(logger.warn).toHaveBeenCalledWith(
      'Outlook auto-sync trigger failed',
      {
        trigger: 'interval',
        error: 'boom',
      }
    );
    await vi.advanceTimersByTimeAsync(INTERVAL);
    expect(h.runNow).toHaveBeenCalledTimes(2);
    h.scheduler.stop();
  });

  it('a throwing runner still closes the run: started then finished(failed)', async () => {
    const h = makeHarness({
      runResult: async () => {
        throw new Error('boom');
      },
    });
    h.scheduler.start();
    await vi.advanceTimersByTimeAsync(INTERVAL);
    expect(h.events).toEqual([
      { phase: 'started', trigger: 'interval' },
      { phase: 'finished', trigger: 'interval', status: 'failed' },
    ]);
    h.scheduler.stop();
  });

  it('emits no finished event when the trigger fails before started', async () => {
    const h = makeHarness();
    h.setLastCompleted(null);
    h.getStatus.mockRejectedValue(new Error('status down'));
    h.scheduler.start();
    h.focus();
    await vi.advanceTimersByTimeAsync(DEBOUNCE);
    expect(h.runNow).not.toHaveBeenCalled();
    expect(h.events).toEqual([]);
    h.scheduler.stop();
  });

  it.each(['not_connected', 'consent', 'reauth'] as const)(
    'treats a runner %s skip as silent: debug log, no error, no retry storm',
    async (reason) => {
      const h = makeHarness({
        runResult: async () => ({
          success: true,
          data: { status: 'skipped', reason },
        }),
      });
      h.scheduler.start();
      await vi.advanceTimersByTimeAsync(INTERVAL);
      expect(h.runNow).toHaveBeenCalledTimes(1);
      expect(h.events.at(-1)).toEqual({
        phase: 'finished',
        trigger: 'interval',
        status: 'skipped',
        reason,
      });
      expect(logger.debug).toHaveBeenCalledWith(
        'Outlook background sync skipped',
        { trigger: 'interval', reason }
      );
      expect(logger.error).not.toHaveBeenCalled();
      expect(logger.warn).not.toHaveBeenCalled();
      // No retry before the next interval.
      await vi.advanceTimersByTimeAsync(INTERVAL - 1);
      expect(h.runNow).toHaveBeenCalledTimes(1);
      h.scheduler.stop();
    }
  );

  it('a failed progress send never fails the run', async () => {
    const h = makeHarness({ emitThrows: true });
    h.scheduler.start();
    await vi.advanceTimersByTimeAsync(INTERVAL);
    expect(h.runNow).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      'Failed to send Outlook sync progress',
      { error: 'renderer gone' }
    );
    h.scheduler.stop();
  });
});

describe('OutlookAutoSyncScheduler — focus', () => {
  it('coalesces a burst of 3 focus events into one run', async () => {
    const h = makeHarness();
    h.scheduler.start();
    h.focus();
    await vi.advanceTimersByTimeAsync(DEBOUNCE / 2);
    h.focus();
    await vi.advanceTimersByTimeAsync(DEBOUNCE / 2);
    h.focus();
    await vi.advanceTimersByTimeAsync(DEBOUNCE - 1);
    expect(h.runNow).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(h.runNow).toHaveBeenCalledTimes(1);
    expect(h.events).toEqual([
      { phase: 'started', trigger: 'focus' },
      { phase: 'finished', trigger: 'focus', status: 'completed' },
    ]);
    h.scheduler.stop();
  });

  it('skips when the last completed run is under 5 minutes old', async () => {
    const h = makeHarness();
    h.setLastCompleted(new Date(NOW - MIN_AGE + 1_000).toISOString());
    h.scheduler.start();
    h.focus();
    await vi.advanceTimersByTimeAsync(DEBOUNCE);
    expect(h.runNow).not.toHaveBeenCalled();
    expect(h.events).toEqual([]);
    h.scheduler.stop();
  });

  it('runs when the last completed run is older than 5 minutes', async () => {
    const h = makeHarness();
    h.setLastCompleted(new Date(NOW - MIN_AGE - 1_000).toISOString());
    h.scheduler.start();
    h.focus();
    await vi.advanceTimersByTimeAsync(DEBOUNCE);
    expect(h.runNow).toHaveBeenCalledTimes(1);
    h.scheduler.stop();
  });

  it('a future completion time (clock skew) does not suppress the focus sync', async () => {
    const h = makeHarness();
    h.setLastCompleted(new Date(NOW + 60_000).toISOString());
    h.scheduler.start();
    h.focus();
    await vi.advanceTimersByTimeAsync(DEBOUNCE);
    expect(h.runNow).toHaveBeenCalledTimes(1);
    h.scheduler.stop();
  });

  it('runs when the completion time is unreadable or the status failed', async () => {
    const h = makeHarness();
    h.setLastCompleted('not-a-date');
    h.scheduler.start();
    h.focus();
    await vi.advanceTimersByTimeAsync(DEBOUNCE);
    expect(h.runNow).toHaveBeenCalledTimes(1);

    h.getStatus.mockResolvedValueOnce({ success: false, error: 'x' });
    vi.setSystemTime(NOW + MIN_AGE * 2);
    h.focus();
    await vi.advanceTimersByTimeAsync(DEBOUNCE);
    expect(h.runNow).toHaveBeenCalledTimes(2);
    h.scheduler.stop();
  });

  it('does not run on focus while the setting is off', async () => {
    const h = makeHarness();
    h.setSetting('false');
    h.scheduler.start();
    h.focus();
    await vi.advanceTimersByTimeAsync(DEBOUNCE);
    expect(h.runNow).not.toHaveBeenCalled();
    expect(h.getStatus).not.toHaveBeenCalled();
    h.scheduler.stop();
  });
});

describe('OutlookAutoSyncScheduler — overlap', () => {
  it('a trigger during a scheduler run joins it: no second run', async () => {
    let release: (value: ServiceResult<OutlookSyncData>) => void = () => {};
    const h = makeHarness({
      runResult: () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    });
    h.scheduler.start();
    await vi.advanceTimersByTimeAsync(INTERVAL);
    expect(h.runNow).toHaveBeenCalledTimes(1);

    h.focus();
    await vi.advanceTimersByTimeAsync(DEBOUNCE);
    await vi.advanceTimersByTimeAsync(INTERVAL);
    expect(h.runNow).toHaveBeenCalledTimes(1);

    release(COMPLETED);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.events.filter((event) => event.phase === 'finished')).toHaveLength(
      1
    );
    h.scheduler.stop();
  });

  it("a trigger during a manual run goes through the runner's single-flight", async () => {
    // The fake mimics the real runner: a second runNow joins the first.
    let inFlight: Promise<ServiceResult<OutlookSyncData>> | null = null;
    let release: () => void = () => {};
    let runs = 0;
    const h = makeHarness({
      runResult: () => {
        if (inFlight) return inFlight;
        runs += 1;
        inFlight = new Promise((resolve) => {
          release = () => {
            inFlight = null;
            resolve(COMPLETED);
          };
        });
        return inFlight;
      },
    });
    h.scheduler.start();
    void h.runNow(); // the manual "Sync now"
    await vi.advanceTimersByTimeAsync(INTERVAL);
    expect(h.runNow).toHaveBeenCalledTimes(2);
    expect(runs).toBe(1);
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(runs).toBe(1);
    h.scheduler.stop();
  });
});

describe('OutlookAutoSyncScheduler — lifecycle', () => {
  it('start is idempotent: one focus subscription, one interval', async () => {
    const h = makeHarness();
    h.scheduler.start();
    h.scheduler.start();
    expect(h.onWindowFocus).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(INTERVAL);
    expect(h.runNow).toHaveBeenCalledTimes(1);
    h.scheduler.stop();
  });

  it('stop clears every timer and the focus subscription; stop twice is safe', async () => {
    const h = makeHarness();
    h.scheduler.start();
    await vi.advanceTimersByTimeAsync(INTERVAL); // interval now armed
    h.focus(); // debounce pending
    expect(h.scheduler.isRunning()).toBe(true);

    h.scheduler.stop();
    h.scheduler.stop();
    expect(h.unsubscribeFocus).toHaveBeenCalledTimes(1);
    expect(h.scheduler.isRunning()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);

    await vi.advanceTimersByTimeAsync(INTERVAL * 5);
    expect(h.runNow).toHaveBeenCalledTimes(1);
  });

  it('stop before the first tick leaves no timer', () => {
    const h = makeHarness();
    h.scheduler.start();
    expect(vi.getTimerCount()).toBe(1);
    h.scheduler.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a focus callback delivered after stop does nothing', async () => {
    let captured: (() => void) | null = null;
    const runNow = vi.fn(async () => COMPLETED);
    const scheduler = new OutlookAutoSyncScheduler(
      {
        runner: { runNow, getStatus: vi.fn() },
        settings: null,
        emitProgress: vi.fn(),
        onWindowFocus: (callback) => {
          captured = callback;
          return () => {};
        },
      },
      { intervalMs: INTERVAL, focusDebounceMs: DEBOUNCE }
    );
    scheduler.start();
    scheduler.stop();
    captured!();
    await vi.advanceTimersByTimeAsync(DEBOUNCE * 2);
    expect(runNow).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('can be restarted after stop', async () => {
    const h = makeHarness();
    h.scheduler.start();
    h.scheduler.stop();
    h.scheduler.start();
    await vi.advanceTimersByTimeAsync(INTERVAL);
    expect(h.runNow).toHaveBeenCalledTimes(1);
    h.scheduler.stop();
  });
});
