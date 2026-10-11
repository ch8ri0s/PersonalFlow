// SPDX-License-Identifier: EUPL-1.2

import { logger } from '../../../utils/logger';

export interface SyncTrigger {
  syncAll(): Promise<{ synced: number; errors: number }>;
  isConnected(): Promise<boolean>;
}

export interface CalendarAutoSyncDeps {
  syncTrigger: SyncTrigger;
  settingsService: {
    getSetting(key: string): Promise<{ success: boolean; data?: unknown }>;
  };
}

export class CalendarAutoSyncScheduler {
  readonly name = 'CalendarAutoSyncScheduler';
  private readonly deps: CalendarAutoSyncDeps;
  private poll_interval: ReturnType<typeof setInterval> | null = null;
  private readonly poll_ms: number;

  constructor(deps: CalendarAutoSyncDeps, options?: { poll_ms?: number }) {
    this.deps = deps;
    this.poll_ms = options?.poll_ms ?? 900_000;
  }

  async start(): Promise<void> {
    if (this.poll_interval) return;

    const enabled = await this.isAutoSyncEnabled();
    if (!enabled) {
      logger.info(
        'CalendarAutoSyncScheduler: auto-sync disabled, not starting'
      );
      return;
    }

    // Deliberately no isConnected() gate here: the interval stays alive and
    // each tick skips while disconnected, so an account connected AFTER boot
    // starts syncing on the next tick without an app restart.
    this.poll_interval = setInterval(() => {
      void this.tick();
    }, this.poll_ms);

    logger.info('CalendarAutoSyncScheduler started');
  }

  stop(): void {
    if (this.poll_interval) {
      clearInterval(this.poll_interval);
      this.poll_interval = null;
      logger.info('CalendarAutoSyncScheduler stopped');
    }
  }

  isRunning(): boolean {
    return this.poll_interval !== null;
  }

  async enable(): Promise<void> {
    await this.start();
  }

  disable(): void {
    this.stop();
  }

  private async tick(): Promise<void> {
    try {
      const connected = await this.deps.syncTrigger.isConnected();
      if (!connected) {
        // Skip — do NOT stop. A transient false (token refresh, offline) must
        // not permanently kill auto-sync; polling resumes once reconnected.
        logger.debug('CalendarAutoSyncScheduler: not connected, skipping tick');
        return;
      }

      const result = await this.deps.syncTrigger.syncAll();
      logger.debug('CalendarAutoSyncScheduler tick', {
        synced: result.synced,
        errors: result.errors,
      });
    } catch (error) {
      logger.error('CalendarAutoSyncScheduler tick error:', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  private async isAutoSyncEnabled(): Promise<boolean> {
    try {
      const result = await this.deps.settingsService.getSetting(
        'calendar.autoSyncEnabled'
      );
      // Default-on: nothing in the app writes this key yet, so a missing /
      // undefined value must count as enabled — only an explicit false
      // (a future opt-out toggle) disables auto-sync.
      return !(result.success === true && result.data === false);
    } catch {
      return true;
    }
  }
}
