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
  private deps: CalendarAutoSyncDeps;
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

    const connected = await this.deps.syncTrigger.isConnected();
    if (!connected) {
      logger.info('CalendarAutoSyncScheduler: not connected, not starting');
      return;
    }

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

  async onSettingChanged(enabled: boolean): Promise<void> {
    if (enabled) {
      await this.start();
    } else {
      this.stop();
    }
  }

  private async tick(): Promise<void> {
    try {
      const connected = await this.deps.syncTrigger.isConnected();
      if (!connected) {
        logger.info(
          'CalendarAutoSyncScheduler: connection revoked, stopping'
        );
        this.stop();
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
      return result.success === true && result.data === true;
    } catch {
      return false;
    }
  }
}
