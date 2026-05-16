// SPDX-License-Identifier: EUPL-1.2
/**
 * CalendarAutoSyncScheduler tests — fake-timer driven poll loop.
 *
 * Covers (per spec):
 *   1. start() + tick fires syncTrigger.syncAll()
 *   2. start() is idempotent (no duplicate intervals)
 *   3. stop() clears the interval
 *   4. tick() stops when isConnected() returns false
 *   5. tick() swallows errors (no unhandled rejection)
 *   6. onSettingChanged(false) stops; onSettingChanged(true) starts
 *   7. auto-sync disabled via settings -> start() does not run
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
    syncAll: vi.fn(
      syncAllImpl ?? (async () => ({ synced: 0, errors: 0 }))
    ),
    isConnected: vi.fn(async () => isConnected),
  };

  const settingsService = {
    getSetting: vi.fn(async (_key: string) => ({
      success: true,
      data: autoSyncEnabled,
    })),
  };

  const deps: CalendarAutoSyncDeps = {
    syncTrigger: syncTrigger as unknown as SyncTrigger,
    settingsService: settingsService as unknown as CalendarAutoSyncDeps['settingsService'],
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
    it('stops the scheduler when isConnected() returns false', async () => {
      const { scheduler, syncTrigger } = buildScheduler({ pollMs: 100 });

      await scheduler.start();
      expect(scheduler.isRunning()).toBe(true);

      // Flip the connection state — next tick must stop the scheduler.
      syncTrigger.isConnected.mockResolvedValueOnce(false);

      await vi.advanceTimersByTimeAsync(100);
      await flushMicrotasks();

      expect(scheduler.isRunning()).toBe(false);
      expect(syncTrigger.syncAll).not.toHaveBeenCalled();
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

      await scheduler.onSettingChanged(false);
      expect(scheduler.isRunning()).toBe(false);
    });

    it('starts the scheduler when called with true', async () => {
      const { scheduler } = buildScheduler({ pollMs: 100 });

      // Initially stopped.
      expect(scheduler.isRunning()).toBe(false);

      await scheduler.onSettingChanged(true);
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
  });
});
