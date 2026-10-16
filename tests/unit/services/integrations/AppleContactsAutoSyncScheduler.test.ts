/**
 * AppleContactsAutoSyncScheduler Unit Tests
 * Story 9-5: Auto-sync scheduling
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  AppleContactsAutoSyncScheduler,
  type AutoSyncDependencies,
} from '../../../../src/plugins/apple-contacts/services/AppleContactsAutoSyncScheduler';

describe('AppleContactsAutoSyncScheduler', () => {
  let scheduler: AppleContactsAutoSyncScheduler;
  let deps: AutoSyncDependencies;

  beforeEach(() => {
    vi.useFakeTimers();

    deps = {
      changeService: {
        detectChanges: vi
          .fn()
          .mockResolvedValue({ success: true, data: { total: 0 } }),
      },
      settingsService: {
        getSetting: vi.fn().mockResolvedValue({ success: true, data: true }),
      },
      syncService: {
        getPermissionStatus: vi
          .fn()
          .mockResolvedValue({ success: true, data: { status: 'authorized' } }),
      },
    };

    scheduler = new AppleContactsAutoSyncScheduler(deps, { poll_ms: 1000 });
  });

  afterEach(() => {
    scheduler.stop();
    vi.useRealTimers();
  });

  it('starts polling when setting enabled and authorized', async () => {
    await scheduler.start();
    expect(scheduler.isRunning()).toBe(true);
  });

  it('does NOT start when setting disabled', async () => {
    vi.mocked(deps.settingsService.getSetting).mockResolvedValue({
      success: true,
      data: false,
    });

    await scheduler.start();
    expect(scheduler.isRunning()).toBe(false);
  });

  it('does NOT start when permission not authorized', async () => {
    vi.mocked(deps.syncService.getPermissionStatus).mockResolvedValue({
      success: true,
      data: { status: 'denied' },
    });

    await scheduler.start();
    expect(scheduler.isRunning()).toBe(false);
  });

  it('stop() clears interval', async () => {
    await scheduler.start();
    expect(scheduler.isRunning()).toBe(true);

    scheduler.stop();
    expect(scheduler.isRunning()).toBe(false);
  });

  it('interval tick calls detectChanges() once', async () => {
    await scheduler.start();

    await vi.advanceTimersByTimeAsync(1000);

    expect(deps.changeService.detectChanges).toHaveBeenCalledTimes(1);
  });

  it('auto-stops when permission revoked mid-run', async () => {
    await scheduler.start();
    expect(scheduler.isRunning()).toBe(true);

    // Revoke permission after start
    vi.mocked(deps.syncService.getPermissionStatus).mockResolvedValue({
      success: true,
      data: { status: 'denied' },
    });

    await vi.advanceTimersByTimeAsync(1000);

    expect(scheduler.isRunning()).toBe(false);
    expect(deps.changeService.detectChanges).not.toHaveBeenCalled();
  });

  it('onSettingChanged(true) starts if not running', async () => {
    expect(scheduler.isRunning()).toBe(false);

    await scheduler.onSettingChanged(true);
    expect(scheduler.isRunning()).toBe(true);
  });

  it('onSettingChanged(false) stops if running', async () => {
    await scheduler.start();
    expect(scheduler.isRunning()).toBe(true);

    await scheduler.onSettingChanged(false);
    expect(scheduler.isRunning()).toBe(false);
  });

  it('error in detectChanges() does not crash scheduler', async () => {
    vi.mocked(deps.changeService.detectChanges).mockRejectedValue(
      new Error('DB failure')
    );

    await scheduler.start();
    expect(scheduler.isRunning()).toBe(true);

    await vi.advanceTimersByTimeAsync(1000);

    // Scheduler should still be running
    expect(scheduler.isRunning()).toBe(true);
  });

  it('multiple start() calls are idempotent', async () => {
    await scheduler.start();
    await scheduler.start();
    await scheduler.start();

    expect(scheduler.isRunning()).toBe(true);

    // Only one interval should be active — advance and check only 1 call
    await vi.advanceTimersByTimeAsync(1000);
    expect(deps.changeService.detectChanges).toHaveBeenCalledTimes(1);
  });

  // DW-262: start() also runs on a mid-session grant, so it can overlap a
  // start from the auto-sync toggle. Only one may arm the poll: a second
  // interval would survive stop(), which clears just one.
  it('overlapping start() calls arm one interval, and stop() ends polling', async () => {
    await Promise.all([scheduler.start(), scheduler.start()]);

    await vi.advanceTimersByTimeAsync(1000);
    expect(deps.changeService.detectChanges).toHaveBeenCalledTimes(1);

    scheduler.stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(deps.changeService.detectChanges).toHaveBeenCalledTimes(1);
  });

  it('restart after stop works', async () => {
    await scheduler.start();
    scheduler.stop();
    expect(scheduler.isRunning()).toBe(false);

    await scheduler.start();
    expect(scheduler.isRunning()).toBe(true);

    await vi.advanceTimersByTimeAsync(1000);
    expect(deps.changeService.detectChanges).toHaveBeenCalledTimes(1);
  });

  // TODO(53.7): in production `triggerSyncNow()` is wired to the bridge's
  // 'changed' ping, but that ping can never fire today —
  // `AppleChangeHistoryBridge.enable()` is never called, so the native
  // change watch never starts. These two cases keep the trigger contract
  // green for the 53.7 story that enables it.
  it('triggerSyncNow() fires an immediate tick when the scheduler is running (Story 53.5 Task 3.2)', async () => {
    await scheduler.start();
    expect(deps.changeService.detectChanges).not.toHaveBeenCalled();

    scheduler.triggerSyncNow();
    await vi.advanceTimersByTimeAsync(0); // let the fire-and-forget tick() settle

    expect(deps.changeService.detectChanges).toHaveBeenCalledTimes(1);
  });

  it('triggerSyncNow() is a no-op when the scheduler is not running', async () => {
    expect(scheduler.isRunning()).toBe(false);

    scheduler.triggerSyncNow();
    await vi.advanceTimersByTimeAsync(0);

    expect(deps.changeService.detectChanges).not.toHaveBeenCalled();
  });

  it('F6: pings landing mid-flight coalesce into exactly ONE trailing tick — detectChanges never runs concurrently', async () => {
    // A controllable detectChanges: every call blocks until its gate is
    // released, and concurrency is measured directly.
    let concurrent = 0;
    let maxConcurrent = 0;
    const gates: Array<() => void> = [];
    vi.mocked(deps.changeService.detectChanges).mockImplementation(() => {
      concurrent += 1;
      maxConcurrent = Math.max(maxConcurrent, concurrent);
      return new Promise((res) => {
        gates.push(() => {
          concurrent -= 1;
          res({ success: true, data: { total: 0 } });
        });
      });
    });

    await scheduler.start();

    // First ping starts a tick; two more land while it is in flight.
    scheduler.triggerSyncNow();
    scheduler.triggerSyncNow();
    scheduler.triggerSyncNow();
    await vi.advanceTimersByTimeAsync(0); // let the in-flight tick reach detectChanges

    // Only ONE run is in flight — the two extra pings were coalesced.
    expect(deps.changeService.detectChanges).toHaveBeenCalledTimes(1);

    // Release the in-flight run: exactly one trailing tick follows.
    gates.shift()!();
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.changeService.detectChanges).toHaveBeenCalledTimes(2);

    // Release the trailing run: no third tick appears.
    gates.shift()!();
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.changeService.detectChanges).toHaveBeenCalledTimes(2);

    // The load-bearing invariant: never two detectChanges runs at once.
    expect(maxConcurrent).toBe(1);
  });

  it('constructor accepts custom poll_ms', () => {
    const customScheduler = new AppleContactsAutoSyncScheduler(deps, {
      poll_ms: 60_000,
    });
    // We can verify it was accepted by starting and checking tick timing
    expect(customScheduler).toBeDefined();
    customScheduler.stop();
  });

  describe('setPollIntervalMs()', () => {
    it('restarts a running scheduler on the new cadence', async () => {
      await scheduler.start();
      expect(scheduler.isRunning()).toBe(true);

      await scheduler.setPollIntervalMs(2000);

      // Old 1000ms cadence must no longer fire a tick...
      await vi.advanceTimersByTimeAsync(1000);
      expect(deps.changeService.detectChanges).not.toHaveBeenCalled();

      // ...only the new 2000ms cadence does.
      await vi.advanceTimersByTimeAsync(1000);
      expect(deps.changeService.detectChanges).toHaveBeenCalledTimes(1);
    });

    it('does not start the scheduler when it was not already running', async () => {
      expect(scheduler.isRunning()).toBe(false);

      await scheduler.setPollIntervalMs(2000);

      expect(scheduler.isRunning()).toBe(false);
      expect(deps.changeService.detectChanges).not.toHaveBeenCalled();
    });

    it('a later start() uses the updated interval', async () => {
      await scheduler.setPollIntervalMs(2000);
      await scheduler.start();

      await vi.advanceTimersByTimeAsync(1000);
      expect(deps.changeService.detectChanges).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1000);
      expect(deps.changeService.detectChanges).toHaveBeenCalledTimes(1);
    });
  });
});
