// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Apple Contacts Auto-Sync Scheduler
 * Periodically polls for Apple Contacts changes when auto-sync is enabled.
 * Depends only on public interfaces — extractable for open-core licensing.
 *
 * Story 9-5: Auto-sync scheduling
 */

import { logger } from '../../../utils/logger';

export interface AutoSyncDependencies {
  changeService: {
    detectChanges(): Promise<{ success: boolean; data?: { total: number } }>;
  };
  settingsService: {
    getSetting(key: string): Promise<{ success: boolean; data?: any }>;
  };
  syncService: {
    getPermissionStatus(): Promise<{
      success: boolean;
      data?: { status: string };
    }>;
  };
}

export class AppleContactsAutoSyncScheduler {
  private readonly deps: AutoSyncDependencies;
  private poll_interval: ReturnType<typeof setInterval> | null = null;
  private poll_ms: number;
  /** F6 reentrancy guard: true while a `tick()` is actually running. */
  private tickInFlight = false;
  /** F6: set when a ping/poll arrives WHILE a tick is in flight -- coalesced
   * into exactly one follow-up tick once the in-flight one finishes, rather
   * than starting a concurrent, overlapping `detectChanges()` run. */
  private pendingTick = false;

  constructor(deps: AutoSyncDependencies, options?: { poll_ms?: number }) {
    this.deps = deps;
    this.poll_ms = options?.poll_ms ?? 300_000; // 5 minutes default
  }

  /**
   * Start the scheduler if auto-sync is enabled and permission is authorized.
   * Idempotent — safe to call multiple times.
   */
  async start(): Promise<void> {
    if (this.poll_interval) return;

    const enabled = await this.isAutoSyncEnabled();
    if (!enabled) {
      logger.info(
        'AppleContactsAutoSyncScheduler: auto-sync disabled, not starting'
      );
      return;
    }

    const authorized = await this.isAuthorized();
    if (!authorized) {
      logger.info(
        'AppleContactsAutoSyncScheduler: not authorized, not starting'
      );
      return;
    }

    // DW-262: start() now also runs on a mid-session grant, so two starts can
    // overlap the awaits above. Only the first may arm the poll; a second
    // interval would leak, because stop() clears just one.
    if (this.poll_interval) return;

    this.poll_interval = setInterval(() => {
      void this.tick();
    }, this.poll_ms);

    logger.info('AppleContactsAutoSyncScheduler started');
  }

  /**
   * Stop the scheduler and clear the polling interval.
   */
  stop(): void {
    if (this.poll_interval) {
      clearInterval(this.poll_interval);
      this.poll_interval = null;
      logger.info('AppleContactsAutoSyncScheduler stopped');
    }
  }

  /**
   * Called when the user toggles auto-sync on/off at runtime.
   */
  async onSettingChanged(enabled: boolean): Promise<void> {
    if (enabled) {
      await this.start();
    } else {
      this.stop();
    }
  }

  /**
   * Update the poll cadence at runtime (user changed
   * macContacts.syncIntervalMinutes in Settings). If the scheduler is
   * currently running, restarts it immediately on the new cadence rather
   * than waiting for the next natural stop/start cycle; otherwise just
   * records the new value for the next `start()`.
   */
  async setPollIntervalMs(poll_ms: number): Promise<void> {
    this.poll_ms = poll_ms;
    if (this.isRunning()) {
      this.stop();
      await this.start();
    }
  }

  /**
   * Returns whether the scheduler is currently running.
   */
  isRunning(): boolean {
    return this.poll_interval !== null;
  }

  /**
   * Story 53.5 Task 3.2: a "sync now" wake-up trigger -- fires an immediate
   * `tick()` instead of waiting for the next poll interval. Intended to be
   * wired to the 53.4 `AppleChangeHistoryBridge`'s `on('changed')`
   * notification (a stateless wake-up ping, never state -- the ping carries
   * no payload, `tick()` re-derives everything itself). No-op when the
   * scheduler isn't running (auto-sync disabled / not yet started) so a
   * ping can never start background work the user has turned off.
   *
   * F6 (Story 53.5 review PATCH): rapid pings, or a ping that lands while a
   * tick from the poll interval (or an earlier ping) is still in flight, no
   * longer start a CONCURRENT `detectChanges()` run -- `tick()` itself
   * coalesces via `tickInFlight`/`pendingTick`.
   */
  triggerSyncNow(): void {
    if (!this.isRunning()) return;
    void this.tick();
  }

  /**
   * Single poll tick: re-check permission, then run detectChanges().
   * Never throws — errors are logged and swallowed.
   *
   * F6: reentrancy-guarded. If a tick is already in flight (from the poll
   * interval or a prior `triggerSyncNow()` ping), this call sets
   * `pendingTick` and returns immediately rather than running a second,
   * overlapping `detectChanges()`; the in-flight tick's `finally` block
   * drains at most ONE coalesced follow-up once it settles.
   */
  private async tick(): Promise<void> {
    if (this.tickInFlight) {
      this.pendingTick = true;
      return;
    }
    this.tickInFlight = true;
    try {
      const authorized = await this.isAuthorized();
      if (!authorized) {
        logger.info(
          'AppleContactsAutoSyncScheduler: permission revoked, stopping'
        );
        this.stop();
        return;
      }

      const result = await this.deps.changeService.detectChanges();
      if (result.success) {
        logger.debug('AppleContactsAutoSyncScheduler tick: detected changes', {
          total: result.data?.total ?? 0,
        });
      } else {
        logger.warn(
          'AppleContactsAutoSyncScheduler tick: detectChanges failed'
        );
      }
    } catch (error) {
      logger.error('AppleContactsAutoSyncScheduler tick error:', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    } finally {
      this.tickInFlight = false;
      if (this.pendingTick) {
        this.pendingTick = false;
        void this.tick(); // at most one coalesced follow-up
      }
    }
  }

  private async isAutoSyncEnabled(): Promise<boolean> {
    try {
      const result = await this.deps.settingsService.getSetting(
        'macContacts.autoSyncEnabled'
      );
      return result.success === true && result.data === true;
    } catch {
      return false;
    }
  }

  private async isAuthorized(): Promise<boolean> {
    try {
      const result = await this.deps.syncService.getPermissionStatus();
      return result.success === true && result.data?.status === 'authorized';
    } catch {
      return false;
    }
  }
}
