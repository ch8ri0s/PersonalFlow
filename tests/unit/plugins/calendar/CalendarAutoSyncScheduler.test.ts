// SPDX-License-Identifier: EUPL-1.2
/**
 * CalendarAutoSyncScheduler tests — fake-timer driven poll loop.
 *
 * Covers (per spec):
 *   1. start() + tick fires syncTrigger.syncAll()
 *   2. start() is idempotent (no duplicate intervals)
 *   3. stop() clears the interval
 *   4. tick() SKIPS (does not stop) when isConnected() returns false, and
 *      resumes syncing once reconnected
 *   5. tick() swallows errors (no unhandled rejection)
 *   6. onSettingChanged(false) stops; onSettingChanged(true) starts
 *   7. auto-sync disabled via settings -> start() does not run; a missing /
 *      undefined setting counts as ENABLED (default-on)
 *   8. start() while disconnected still starts polling (connect-later works)
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import {
  CalendarAutoSyncScheduler,
  type SyncTrigger,
  type CalendarAutoSyncDeps,
} from '../../../../src/plugins/calendar/services/CalendarAutoSyncScheduler';

interface SchedulerFixture {
  scheduler: CalendarAutoSyncScheduler;
  syncTrigger: {
    syncAll: ReturnType<typeof vi.fn>;
    isConnected: ReturnType<typeof vi.fn>;
  };
  settingsService: {
    getSetting: ReturnType<typeof vi.fn>;
  };
}

interface BuildOptions {
  autoSyncEnabled?: boolean;
  isConnected?: boolean;
  /** Override syncAll behavior (default resolves to { synced: 0, errors: 0 }). */
  syncAllImpl?: SyncTrigger['syncAll'];
  pollMs?: number;
}

function buildScheduler(opts: BuildOptions = {}): SchedulerFixture {
  const {
    autoSyncEnabled = true,
    isConnected = true,
    syncAllImpl,
    pollMs = 100,
  } = opts;

  const syncTrigger = {
    syncAll: vi.fn(syncAllImpl ?? (async () => ({ synced: 0, errors: 0 }))),
    isConnected: vi.fn(async () => isConnected),
  };

  const settingsService = {
    getSetting: vi.fn(async (_key: string) => ({
      success: true,
      data: autoSyncEnabled,
    })),
  };

  const deps: CalendarAutoSyncDeps = {
    syncTrigger,
    settingsService,
  };

  const scheduler = new CalendarAutoSyncScheduler(deps, { poll_ms: pollMs });
  return { scheduler, syncTrigger, settingsService };
}

/** Flush pending microtasks queued by the fake-timer-driven tick. */
async function flushMicrotasks(): Promise<void> {
  // Vitest's fake timers do not auto-flush awaited promises inside tick callbacks.
  // Using a real-promise resolve here is enough because vi.useFakeTimers()
  // does not stub microtasks by default.
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe('CalendarAutoSyncScheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  describe('start() + tick()', () => {
    it('fires syncTrigger.syncAll() on each interval', async () => {
      const { scheduler, syncTrigger } = buildScheduler({ pollMs: 100 });

      await scheduler.start();
      expect(scheduler.isRunning()).toBe(true);

      // Advance one full interval — tick() schedules an awaited call to syncAll.
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(syncTrigger.syncAll).toHaveBeenCalledTimes(1);
    });
  });

  describe('start() idempotency', () => {
    it('does not create a second interval when called twice', async () => {
      const { scheduler, syncTrigger } = buildScheduler({ pollMs: 100 });

      await scheduler.start();
      await scheduler.start();
      expect(scheduler.isRunning()).toBe(true);

      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      // Only one interval — one syncAll call per tick.
      expect(syncTrigger.syncAll).toHaveBeenCalledTimes(1);
    });
  });

  describe('stop()', () => {
    it('clears the interval so isRunning() returns false', async () => {
      const { scheduler } = buildScheduler({ pollMs: 100 });

      await scheduler.start();
      expect(scheduler.isRunning()).toBe(true);

      scheduler.stop();
      expect(scheduler.isRunning()).toBe(false);
    });
  });

  describe('tick() with isConnected=false', () => {
    it('skips the tick but keeps polling, then resumes once reconnected', async () => {
      const { scheduler, syncTrigger } = buildScheduler({ pollMs: 100 });

      await scheduler.start();
      expect(scheduler.isRunning()).toBe(true);

      // Transient disconnect — the tick must skip WITHOUT stopping the
      // interval (a single false must not permanently kill auto-sync).
      syncTrigger.isConnected.mockResolvedValueOnce(false);

      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(scheduler.isRunning()).toBe(true);
      expect(syncTrigger.syncAll).not.toHaveBeenCalled();

      // Reconnected (mockResolvedValueOnce consumed → back to true): the
      // still-alive interval syncs again.
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(syncTrigger.syncAll).toHaveBeenCalledTimes(1);
    });
  });

  describe('start() while disconnected', () => {
    it('starts polling anyway so a later calendar:connect gets picked up', async () => {
      const { scheduler, syncTrigger } = buildScheduler({
        isConnected: false,
        pollMs: 100,
      });

      await scheduler.start();
      expect(scheduler.isRunning()).toBe(true);

      // Disconnected tick: skipped, no sync.
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();
      expect(syncTrigger.syncAll).not.toHaveBeenCalled();

      // Account connects later — next tick syncs without a restart.
      syncTrigger.isConnected.mockResolvedValue(true);
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();
      expect(syncTrigger.syncAll).toHaveBeenCalledTimes(1);
    });
  });

  describe('tick() error handling', () => {
    it('swallows syncAll errors and keeps the scheduler running', async () => {
      const unhandled = vi.fn();
      process.on('unhandledRejection', unhandled);

      const { scheduler, syncTrigger } = buildScheduler({
        pollMs: 100,
        syncAllImpl: vi.fn(async () => {
          throw new Error('boom');
        }),
      });

      await scheduler.start();
      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(syncTrigger.syncAll).toHaveBeenCalledTimes(1);
      expect(scheduler.isRunning()).toBe(true);
      expect(unhandled).not.toHaveBeenCalled();

      process.off('unhandledRejection', unhandled);
    });
  });

  describe('onSettingChanged()', () => {
    it('stops the scheduler when called with false', async () => {
      const { scheduler } = buildScheduler({ pollMs: 100 });

      await scheduler.start();
      expect(scheduler.isRunning()).toBe(true);

      scheduler.disable();
      expect(scheduler.isRunning()).toBe(false);
    });

    it('starts the scheduler when enable() is called', async () => {
      const { scheduler } = buildScheduler({ pollMs: 100 });

      // Initially stopped.
      expect(scheduler.isRunning()).toBe(false);

      await scheduler.enable();
      expect(scheduler.isRunning()).toBe(true);
    });
  });

  describe('auto-sync disabled by settings', () => {
    it('does not start when getSetting("calendar.autoSyncEnabled") returns false', async () => {
      const { scheduler, settingsService, syncTrigger } = buildScheduler({
        autoSyncEnabled: false,
        pollMs: 100,
      });

      await scheduler.start();

      expect(scheduler.isRunning()).toBe(false);
      expect(settingsService.getSetting).toHaveBeenCalledWith(
        'calendar.autoSyncEnabled'
      );
      // Verify no tick was scheduled either.
      await vi.advanceTimersByTimeAsync(500);
      await flushMicrotasks();
      expect(syncTrigger.syncAll).not.toHaveBeenCalled();
    });

    it('starts when the setting is missing/undefined (default-on)', async () => {
      const { scheduler, settingsService } = buildScheduler({ pollMs: 100 });
      // Nothing in the app writes calendar.autoSyncEnabled yet — an unset
      // setting must count as enabled or the scheduler never runs.
      settingsService.getSetting.mockResolvedValue({
        success: true,
        data: undefined,
      });

      await scheduler.start();

      expect(scheduler.isRunning()).toBe(true);
    });

    it('starts when the settings lookup itself fails (default-on)', async () => {
      const { scheduler, settingsService } = buildScheduler({ pollMs: 100 });
      settingsService.getSetting.mockRejectedValue(new Error('settings down'));

      await scheduler.start();

      expect(scheduler.isRunning()).toBe(true);
    });
  });
});
