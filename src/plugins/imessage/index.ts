// SPDX-License-Identifier: EUPL-1.2
/**
 * iMessage Plugin — surfaces new contacts from the local macOS Messages
 * database (read-only) as reviewable suggestions.
 *
 * Mirrors the Apple Contacts plugin shell: macOS-only (darwin guard), requires
 * ctx.db, registers a connector + imessage:* IPC handlers, and rolls back any
 * partial registration on a failed onLoad. No message bodies are read — only
 * conversation handles and timing metadata.
 *
 * Mobile sync — Phase 1 (iMessage). WhatsApp is a planned follow-up that will
 * reuse this discovery pipeline behind the same review queue.
 */
import { logger } from '../../utils/logger';
import type { Plugin, PluginContext } from '../core/types';
import { IMessageBridge } from './native/IMessageBridge';
import { IMessageSyncStateRepository } from './repositories/IMessageSyncStateRepository';
import { IMessageDiscoveryService } from './services/IMessageDiscoveryService';
import { IMessageSyncService } from './services/IMessageSyncService';
import { IMessageAutoSyncScheduler } from './services/IMessageAutoSyncScheduler';
import { IMessageConnector } from './connector/IMessageConnector';
import { registerIMessageHandlers } from './handlers/imessageHandlers';
import type { IMessageHandlerServices } from './handlers/handler-services.types';

/** macOS deep-link that opens the Full Disk Access privacy pane. */
const FULL_DISK_ACCESS_URL =
  'x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles';

export class IMessagePlugin implements Plugin {
  readonly name = 'imessage';

  private context: PluginContext | null = null;
  private _bridge: IMessageBridge | null = null;
  private _syncService: IMessageSyncService | null = null;
  private _autoSyncScheduler: IMessageAutoSyncScheduler | null = null;
  private _connector: IMessageConnector | null = null;
  private registeredChannels: string[] = [];

  get syncService(): IMessageSyncService | null {
    return this._syncService;
  }

  async onLoad(ctx: PluginContext): Promise<void> {
    // Platform guard: iMessage discovery is macOS only.
    if (process.platform !== 'darwin') {
      logger.info('iMessage plugin: skipping on non-macOS platform');
      return;
    }

    if (!ctx.db) {
      throw new Error(
        'IMessagePlugin requires ctx.db (IDatabaseAccess). Cannot load without database access.'
      );
    }

    this.context = ctx;
    logger.info('iMessage plugin loading...');

    const repo = new IMessageSyncStateRepository(ctx.db);
    this._bridge = new IMessageBridge();

    // Discovery resolves the lazily-initialised ContactWorkflowService at call
    // time (it is not available during onLoad).
    const discovery = new IMessageDiscoveryService(this._bridge, repo, {
      createContact: (options) => ctx.contactWorkflowService.createContact(options),
    });

    this._syncService = new IMessageSyncService(
      this._bridge,
      repo,
      discovery,
      ctx.settingsService
    );

    this._autoSyncScheduler = new IMessageAutoSyncScheduler({
      syncService: this._syncService,
    });

    try {
      await this._autoSyncScheduler.start();

      this._connector = new IMessageConnector(this._syncService);
      ctx.connectorRegistry.register(this._connector);

      const services = this.buildServicesAdapter(ctx);
      const before = new Set<string>(
        ctx.ipcFactory.getMetrics().registeredChannels as string[]
      );
      registerIMessageHandlers(ctx.ipcFactory, services);
      const after = ctx.ipcFactory.getMetrics().registeredChannels as string[];
      this.registeredChannels = after.filter((c) => !before.has(c));

      logger.info(
        `iMessage plugin loaded -- ${this.registeredChannels.length} IPC channels registered`
      );
    } catch (error) {
      logger.error('iMessage plugin onLoad failed, rolling back', { error });
      await this.rollbackLoad(ctx);
      throw error;
    }
  }

  private async rollbackLoad(ctx: PluginContext): Promise<void> {
    try {
      for (const channel of this.registeredChannels) {
        ctx.ipcFactory.unregister(channel);
      }
      if (this._connector) {
        ctx.connectorRegistry.unregister(this._connector.metadata.name);
      }
      if (this._autoSyncScheduler) {
        this._autoSyncScheduler.stop();
      }
    } catch (cleanupError) {
      logger.warn('iMessage plugin rollback encountered errors', { cleanupError });
    } finally {
      this.resetState();
    }
  }

  async onUnload(): Promise<void> {
    logger.info('iMessage plugin unloading...');

    if (this._autoSyncScheduler) {
      this._autoSyncScheduler.stop();
    }
    if (this.context) {
      for (const channel of this.registeredChannels) {
        this.context.ipcFactory.unregister(channel);
      }
      if (this._connector) {
        this.context.connectorRegistry.unregister(this._connector.metadata.name);
      }
    }
    if (this._bridge) {
      this._bridge.close();
    }

    this.resetState();
    logger.info('iMessage plugin unloaded');
  }

  async healthCheck(): Promise<{ ok: boolean; message?: string }> {
    if (process.platform !== 'darwin') {
      return { ok: false, message: 'iMessage sync requires macOS' };
    }
    if (!this._syncService) {
      return { ok: false, message: 'iMessage services not initialized' };
    }
    try {
      const status = await this._syncService.getStatus();
      if (!status.success) {
        return { ok: false, message: status.error || 'Status check failed' };
      }
      return {
        ok: true,
        message: status.data?.connected
          ? 'iMessage database connected'
          : status.data?.reason ?? 'iMessage not connected (not an error)',
      };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'iMessage health check failed',
      };
    }
  }

  private buildServicesAdapter(ctx: PluginContext): IMessageHandlerServices {
    return {
      syncService: this._syncService,
      autoSyncScheduler: this._autoSyncScheduler,
      openFullDiskAccessSettings: async () => {
        await ctx.electron.openExternalUrl(FULL_DISK_ACCESS_URL);
      },
    };
  }

  private resetState(): void {
    this._bridge = null;
    this._syncService = null;
    this._autoSyncScheduler = null;
    this._connector = null;
    this.registeredChannels = [];
    this.context = null;
  }
}
