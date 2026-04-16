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
  private deps: AutoSyncDependencies;
  private poll_interval: ReturnType<typeof setInterval> | null = null;
  private readonly poll_ms: number;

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
   * Returns whether the scheduler is currently running.
   */
  isRunning(): boolean {
    return this.poll_interval !== null;
  }

  /**
   * Single poll tick: re-check permission, then run detectChanges().
   * Never throws — errors are logged and swallowed.
   */
  private async tick(): Promise<void> {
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
