// SPDX-License-Identifier: EUPL-1.2
/**
 * IMessageSyncService — the facade the iMessage IPC handlers talk to.
 *
 * Wraps the read-only bridge, the discovery service, and the sync-state repo,
 * and owns the small amount of persisted settings the feature needs
 * (`imessage.lastSyncAt`, `imessage.autoSyncEnabled`). Unlike Apple Contacts
 * there is no programmatic permission grant: reading Messages requires the user
 * to enable Full Disk Access in System Settings, so {@link getStatus} reports
 * whether that access is currently working.
 */
import { logger } from '../../../utils/logger';
import type { SettingsService } from '../../../services/kg/SettingsService';
import type { ServiceResult } from '../../../types/services';
import type { IMessageBridge } from '../native/IMessageBridge';
import type { IMessageSyncStateRepository } from '../repositories/IMessageSyncStateRepository';
import type { IMessageDiscoveryService } from './IMessageDiscoveryService';
import type {
  IMessageStatus,
  IMessageSyncResult,
  IMessageSyncState,
} from '../types/IMessage.types';

const LAST_SYNC_KEY = 'imessage.lastSyncAt';
const AUTO_SYNC_KEY = 'imessage.autoSyncEnabled';

export class IMessageSyncService {
  constructor(
    private readonly bridge: IMessageBridge,
    private readonly repo: IMessageSyncStateRepository,
    private readonly discovery: IMessageDiscoveryService,
    private readonly settingsService: SettingsService
  ) {}

  /** Availability + permission status, enriched with pending count and last sync. */
  async getStatus(): Promise<ServiceResult<IMessageStatus>> {
    try {
      const status = this.bridge.getStatus();
      const stats = this.repo.getStats();
      const lastSync = await this.getLastSync();
      return {
        success: true,
        data: { ...status, pendingCount: stats.new, lastSync },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get iMessage status',
      };
    }
  }

  /** Run a discovery sync and record the completion time. */
  async sync(): Promise<ServiceResult<IMessageSyncResult>> {
    const result = await this.discovery.syncDiscovery();
    if (result.success) {
      await this.settingsService.setSetting({
        key: LAST_SYNC_KEY,
        value: new Date().toISOString(),
      });
    }
    return result;
  }

  /** Suggestions awaiting review (status='new'). */
  getSuggestions(): ServiceResult<IMessageSyncState[]> {
    return { success: true, data: this.discovery.getSuggestions() };
  }

  /** Discovery counts for the UI dashboard. */
  getStats(): ServiceResult<{ total: number; new: number; imported: number; ignored: number }> {
    return { success: true, data: this.discovery.getStats() };
  }

  /** Accept a suggestion (creates + links a Contact). */
  acceptSuggestion(id: string): Promise<ServiceResult<{ contactId: string }>> {
    return this.discovery.acceptSuggestion(id);
  }

  /** Ignore a suggestion (suppresses it on future syncs). */
  ignoreSuggestion(id: string): ServiceResult<void> {
    return this.discovery.ignoreSuggestion(id);
  }

  /** Persist the auto-sync toggle. */
  async setAutoSync(enabled: boolean): Promise<ServiceResult<{ enabled: boolean }>> {
    const res = await this.settingsService.setSetting({ key: AUTO_SYNC_KEY, value: enabled });
    if (!res?.success) {
      return { success: false, error: res?.error ?? 'Failed to update setting' };
    }
    return { success: true, data: { enabled } };
  }

  /** Whether auto-sync is currently enabled (defaults to false). */
  async isAutoSyncEnabled(): Promise<boolean> {
    const res = await this.settingsService.getSetting(AUTO_SYNC_KEY);
    return res?.success === true && res?.data === true;
  }

  private async getLastSync(): Promise<string | undefined> {
    try {
      const res = await this.settingsService.getSetting(LAST_SYNC_KEY);
      return res?.success && typeof res.data === 'string' ? res.data : undefined;
    } catch (error) {
      logger.debug('iMessage: failed to read last sync', {
        error: error instanceof Error ? error.message : String(error),
      });
      return undefined;
    }
  }
}
