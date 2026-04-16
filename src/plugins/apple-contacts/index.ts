// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Apple Contacts Plugin -- IConnectorPlugin implementation
 *
 * Extracts Apple Contacts integration from the core and registers it as the
 * third architectural connector plugin, with a commercial license boundary.
 * macOS only -- skips initialization on non-Darwin platforms.
 *
 * Story 36.1: Apple Contacts Plugin Extraction
 */
import { logger } from '../../utils/logger';
import type { IConnectorPlugin, IPluginContext } from '../core/types';
import type { ElectronConnectorContext } from '../core/ElectronConnectorContext';
import { AppleContactsSyncService } from './services/AppleContactsSyncService';
import { MacContactsChangeDetector } from './services/MacContactsChangeDetector';
import { MacContactsChangeService } from './services/MacContactsChangeService';
import { WriteBackQueueService } from './services/WriteBackQueueService';
import { ConflictDetectionService } from './services/ConflictDetectionService';
import { AppleContactsAutoSyncScheduler } from './services/AppleContactsAutoSyncScheduler';
import { AppleSyncStateRepository } from './repositories/AppleSyncStateRepository';
import { ChangeQueueRepository } from './repositories/ChangeQueueRepository';
import { WriteBackQueueRepository } from './repositories/WriteBackQueueRepository';
import { MacContactsBridge } from './native/MacContactsBridge';
import { AppleContactsConnector } from './connector/AppleContactsConnector';
import { registerMacContactHandlers } from './handlers/macContactHandlers';
import { PlatformChecker } from '../../utils/PlatformChecker';
import type { Services } from '../../types/serviceManager';

/**
 * Apple Contacts plugin -- loads sync service, change detection, write-back,
 * auto-sync scheduler, IPC handlers, and connector when on macOS.
 */
export class AppleContactsPlugin implements IConnectorPlugin {
  readonly name = 'apple-contacts';

  private context: ElectronConnectorContext | null = null;
  private _appleSyncService: AppleContactsSyncService | null = null;
  private _macContactsChangeService: MacContactsChangeService | null = null;
  private _writeBackQueueService: WriteBackQueueService | null = null;
  private _conflictDetectionService: ConflictDetectionService | null = null;
  private _autoSyncScheduler: AppleContactsAutoSyncScheduler | null = null;
  private registeredChannels: string[] = [];

  /** Exposed for service manager compatibility. Null when plugin is unloaded. */
  get appleSyncService(): AppleContactsSyncService | null {
    return this._appleSyncService;
  }
  get macContactsChangeService(): MacContactsChangeService | null {
    return this._macContactsChangeService;
  }
  get writeBackQueueService(): WriteBackQueueService | null {
    return this._writeBackQueueService;
  }
  get conflictDetectionService(): ConflictDetectionService | null {
    return this._conflictDetectionService;
  }
  get autoSyncScheduler(): AppleContactsAutoSyncScheduler | null {
    return this._autoSyncScheduler;
  }

  async onLoad(context: IPluginContext): Promise<void> {
    // Platform guard: Apple Contacts is macOS only
    if (process.platform !== 'darwin') {
      logger.info(
        'Apple Contacts plugin: skipping on non-macOS platform'
      );
      return;
    }

    // Cast to ElectronConnectorContext to access Electron-specific dependencies
    const ctx = context as ElectronConnectorContext;
    this.context = ctx;

    logger.info('Apple Contacts plugin loading...');

    // Construct repositories using context.db
    const db = ctx.db!;
    const appleSyncStateRepo = new AppleSyncStateRepository(db);
    const changeQueueRepo = new ChangeQueueRepository(db);
    const writeBackQueueRepo = new WriteBackQueueRepository(db);

    // Construct core sync service
    this._appleSyncService = new AppleContactsSyncService(
      db,
      ctx.entityService as any,
      ctx.relationshipService as any,
      ctx.searchService as any,
      ctx.transactionManager,
      new PlatformChecker()
    );
    this._appleSyncService.setSettingsService(ctx.settingsService);
    this._appleSyncService.setWriteBackRepo(writeBackQueueRepo);

    // Construct change detection services
    const changeDetector = new MacContactsChangeDetector(
      (this._appleSyncService as any).getMacContactsBridge?.() || {
        getChanges: async () => ({ contacts: [], deletes: [] }),
      },
      appleSyncStateRepo,
      changeQueueRepo
    );
    this._macContactsChangeService = new MacContactsChangeService({
      changeDetector,
      changeQueueRepo,
      syncStateRepo: appleSyncStateRepo,
      entityService: ctx.entityService as any,
      relationshipService: ctx.relationshipService as any,
    });

    // Construct write-back and conflict services
    this._writeBackQueueService = new WriteBackQueueService(
      writeBackQueueRepo,
      appleSyncStateRepo
    );
    this._conflictDetectionService = new ConflictDetectionService(
      ctx.entityService as any,
      appleSyncStateRepo
    );

    // Construct auto-sync scheduler
    this._autoSyncScheduler = new AppleContactsAutoSyncScheduler({
      changeService: this._macContactsChangeService,
      settingsService: ctx.settingsService as any,
      syncService: this._appleSyncService as any,
    });

    // Initialize and start services
    await this._appleSyncService.initialize();
    await this._autoSyncScheduler.start();

    // Register AppleContactsConnector on the ConnectorRegistry
    const connector = new AppleContactsConnector(this._appleSyncService);
    ctx.connectorRegistry.register(connector);

    // Build a minimal Services-compatible adapter for the handler API
    const services = this.buildServicesAdapter(ctx);

    // Register all macContacts:* IPC handlers via the factory
    const beforeCount = ctx.ipcFactory.getMetrics().totalHandlers;
    registerMacContactHandlers(ctx.ipcFactory, services);
    this.registeredChannels.push(...this.getMacContactChannels());

    const handlerCount =
      ctx.ipcFactory.getMetrics().totalHandlers - beforeCount;
    logger.info(
      `Apple Contacts plugin loaded -- ${handlerCount} IPC channels registered`
    );
  }

  async onUnload(): Promise<void> {
    logger.info('Apple Contacts plugin unloading...');

    // Stop auto-sync scheduler
    if (this._autoSyncScheduler) {
      this._autoSyncScheduler.stop();
    }

    // Unregister all IPC channels registered by this plugin
    if (this.context) {
      for (const channel of this.registeredChannels) {
        this.context.ipcFactory.unregister(channel);
      }
      // Deregister connector from ConnectorRegistry
      this.context.connectorRegistry.unregister(this.name);
    }

    // Shutdown MacContactsBridge helper process
    try {
      await MacContactsBridge.getInstance().disable();
    } catch {
      // Non-fatal: bridge may not have been started
    }

    this._appleSyncService = null;
    this._macContactsChangeService = null;
    this._writeBackQueueService = null;
    this._conflictDetectionService = null;
    this._autoSyncScheduler = null;
    this.registeredChannels = [];
    this.context = null;

    logger.info('Apple Contacts plugin unloaded');
  }

  async healthCheck(): Promise<{ ok: boolean; message?: string }> {
    if (process.platform !== 'darwin') {
      return { ok: false, message: 'Apple Contacts requires macOS' };
    }
    if (!this._appleSyncService) {
      return { ok: false, message: 'Apple Contacts services not initialized' };
    }
    try {
      const status = await this._appleSyncService.getStatus();
      if (!status.success) {
        return { ok: false, message: status.error || 'Status check failed' };
      }
      return {
        ok: true,
        message: status.data?.connected
          ? 'Apple Contacts connected'
          : 'Apple Contacts not connected (not an error)',
      };
    } catch (error) {
      return {
        ok: false,
        message:
          error instanceof Error
            ? error.message
            : 'Apple Contacts health check failed',
      };
    }
  }

  /** Build a minimal Services-shaped adapter for legacy handler functions. */
  private buildServicesAdapter(ctx: ElectronConnectorContext): Services {
    return {
      appleSyncService: this._appleSyncService,
      macContactsChangeService: this._macContactsChangeService,
      writeBackQueueService: this._writeBackQueueService,
      conflictDetectionService: this._conflictDetectionService,
      autoSyncScheduler: this._autoSyncScheduler,
      kgSettingsService: ctx.settingsService as any,
      kgEntityService: ctx.entityService as any,
      kgRelationshipService: ctx.relationshipService as any,
      kgSearchService: ctx.searchService as any,
      db: ctx.db,
      // All other fields null -- handlers only access Apple Contacts-related services
    } as unknown as Services;
  }

  /** All IPC channels registered by this plugin. */
  private getMacContactChannels(): string[] {
    return [
      'macContacts:getStatus',
      'macContacts:getPermissionStatus',
      'macContacts:viewContacts',
      'macContacts:requestPermission',
      'macContacts:import',
      'macContacts:sync',
      'macContacts:syncContactToApple',
      'macContacts:getSyncStates',
      'macContacts:resetAllImports',
      'macContacts:deleteSyncState',
      'macContacts:setAutoSync',
      'macContacts:detectChanges',
      'macContacts:getDetectedChanges',
      'macContacts:acceptChange',
      'macContacts:ignoreChange',
      'macContacts:acceptAllChanges',
      'macContacts:getChangeStats',
      'macContacts:getWriteBackStatus',
      'macContacts:processWriteBackQueue',
      'macContacts:getConflicts',
      'macContacts:resolveConflict',
      'macContacts:resolveAllConflicts',
      'macContacts:retryFailedWriteBacks',
    ];
  }
}
