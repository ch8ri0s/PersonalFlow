// SPDX-License-Identifier: EUPL-1.2
/**
 * IMessageAutoSyncScheduler — periodically runs iMessage discovery when
 * auto-sync is enabled and Full Disk Access is working.
 *
 * Mirrors AppleContactsAutoSyncScheduler. Depends only on narrow interfaces so
 * it stays testable and free of plugin/electron coupling. Never throws from a
 * tick — failures are logged and swallowed.
 */
import { logger } from '../../../utils/logger';

export interface IMessageAutoSyncDependencies {
  syncService: {
    sync(): Promise<{ success: boolean; data?: { discovered: number } }>;
    isAutoSyncEnabled(): Promise<boolean>;
    getStatus(): Promise<{ success: boolean; data?: { connected: boolean } }>;
  };
}

export class IMessageAutoSyncScheduler {
  private poll_interval: ReturnType<typeof setInterval> | null = null;
  private readonly poll_ms: number;

  constructor(
    private readonly deps: IMessageAutoSyncDependencies,
    options?: { poll_ms?: number }
  ) {
    this.poll_ms = options?.poll_ms ?? 900_000; // 15 minutes default
  }

  /** Start polling if auto-sync is enabled and the database is readable. Idempotent. */
  async start(): Promise<void> {
    if (this.poll_interval) return;

    if (!(await this.deps.syncService.isAutoSyncEnabled())) {
      logger.info('IMessageAutoSyncScheduler: auto-sync disabled, not starting');
      return;
    }
    const status = await this.deps.syncService.getStatus();
    if (!status.success || !status.data?.connected) {
      logger.info('IMessageAutoSyncScheduler: not connected, not starting');
      return;
    }

    this.poll_interval = setInterval(() => {
      void this.tick();
    }, this.poll_ms);
    logger.info('IMessageAutoSyncScheduler started');
  }

  /** Stop polling. */
  stop(): void {
    if (this.poll_interval) {
      clearInterval(this.poll_interval);
      this.poll_interval = null;
      logger.info('IMessageAutoSyncScheduler stopped');
    }
  }

  /** React to the user toggling auto-sync at runtime. */
  async onSettingChanged(enabled: boolean): Promise<void> {
    if (enabled) {
      await this.start();
    } else {
      this.stop();
    }
  }

  /** Whether the scheduler is currently running. */
  isRunning(): boolean {
    return this.poll_interval !== null;
  }

  private async tick(): Promise<void> {
    try {
      const status = await this.deps.syncService.getStatus();
      if (!status.success || !status.data?.connected) {
        logger.info('IMessageAutoSyncScheduler: access lost, stopping');
        this.stop();
        return;
      }
      const result = await this.deps.syncService.sync();
      if (result.success) {
        logger.debug('IMessageAutoSyncScheduler tick: discovery ran', {
          discovered: result.data?.discovered ?? 0,
        });
      } else {
        logger.warn('IMessageAutoSyncScheduler tick: sync failed');
      }
    } catch (error) {
      logger.error('IMessageAutoSyncScheduler tick error:', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }
}
