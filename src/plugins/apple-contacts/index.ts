// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Apple Contacts Plugin -- Plugin implementation
 *
 * Extracts Apple Contacts integration from the core and registers it as the
 * third architectural connector plugin, with a commercial license boundary.
 * macOS only -- skips initialization on non-Darwin platforms.
 *
 * Story 36.1: Apple Contacts Plugin Extraction
 */
import { logger } from '../../utils/logger';
import type { Plugin, PluginContext } from '../core/types';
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
import type { MacContactHandlerServices } from './handlers/handler-services.types';
import { createAppleChangeHistoryBridge } from './native/AppleChangeHistoryBridge';
import {
  composeAppleSyncEngine,
  type AppleSyncEngineComposition,
} from './sync/composeAppleSyncEngine';

/**
 * Apple Contacts plugin -- loads sync service, change detection, write-back,
 * auto-sync scheduler, IPC handlers, and connector when on macOS.
 */
export class AppleContactsPlugin implements Plugin {
  readonly name = 'apple-contacts';

  private context: PluginContext | null = null;
  private _appleSyncService: AppleContactsSyncService | null = null;
  private _macContactsChangeService: MacContactsChangeService | null = null;
  private _writeBackQueueService: WriteBackQueueService | null = null;
  private _conflictDetectionService: ConflictDetectionService | null = null;
  private _autoSyncScheduler: AppleContactsAutoSyncScheduler | null = null;
  private _connector: AppleContactsConnector | null = null;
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

  async onLoad(ctx: PluginContext): Promise<void> {
    // Platform guard: Apple Contacts is macOS only
    if (process.platform !== 'darwin') {
      logger.info('Apple Contacts plugin: skipping on non-macOS platform');
      return;
    }

    // Database is required — fail fast if missing rather than crashing later
    if (!ctx.db) {
      throw new Error(
        'AppleContactsPlugin requires ctx.db (IDatabaseAccess). Cannot load without database access.'
      );
    }
    const db = ctx.db;

    this.context = ctx;

    logger.info('Apple Contacts plugin loading...');

    // Construct repositories using context.db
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

    // Construct change detection services — bridge must be available on darwin
    const bridge = (this._appleSyncService as any).getMacContactsBridge?.();
    if (!bridge) {
      throw new Error(
        'AppleContactsPlugin: MacContactsBridge unavailable on macOS — cannot construct change detector'
      );
    }
    const changeDetector = new MacContactsChangeDetector(
      bridge,
      appleSyncStateRepo,
      changeQueueRepo,
      // Persists the store-wide CNChangeHistory token between runs so
      // detection stays incremental (issue #591).
      ctx.settingsService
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

    // From here on, partial failures must roll back registrations + state.
    try {
      // Initialize and start services
      await this._appleSyncService.initialize();
      await this._autoSyncScheduler.start();

      // Register AppleContactsConnector on the ConnectorRegistry
      this._connector = new AppleContactsConnector(this._appleSyncService);
      ctx.connectorRegistry.register(this._connector);

      // Build the narrow MacContactHandlerServices object passed to factories
      const services = this.buildServicesAdapter(ctx);

      // Register all macContacts:* IPC handlers via the factory.
      // Capture actual registered channel names dynamically to avoid drift.
      const beforeChannels = new Set<string>(
        ctx.ipcFactory.getMetrics().registeredChannels as string[]
      );
      registerMacContactHandlers(ctx.ipcFactory, services);
      const afterChannels = ctx.ipcFactory.getMetrics()
        .registeredChannels as string[];
      this.registeredChannels = afterChannels.filter(
        (c) => !beforeChannels.has(c)
      );

      logger.info(
        `Apple Contacts plugin loaded -- ${this.registeredChannels.length} IPC channels registered`
      );
    } catch (error) {
      logger.error('Apple Contacts plugin onLoad failed, rolling back', {
        error,
      });
      await this.rollbackLoad(ctx);
      throw error;
    }
  }

  /** Rollback partial state if onLoad fails after any registration. */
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
      logger.warn('Apple Contacts plugin rollback encountered errors', {
        cleanupError,
      });
    } finally {
      this._appleSyncService = null;
      this._macContactsChangeService = null;
      this._writeBackQueueService = null;
      this._conflictDetectionService = null;
      this._autoSyncScheduler = null;
      this._connector = null;
      this.registeredChannels = [];
      this.context = null;
    }
  }

  async onUnload(): Promise<void> {
    logger.info('Apple Contacts plugin unloading...');

    // Stop auto-sync scheduler (synchronous per scheduler.stop(): void signature)
    if (this._autoSyncScheduler) {
      this._autoSyncScheduler.stop();
    }

    // Unregister all IPC channels registered by this plugin
    if (this.context) {
      for (const channel of this.registeredChannels) {
        this.context.ipcFactory.unregister(channel);
      }
      // Deregister connector using its registered metadata.name (not plugin name —
      // connector registers as 'apple_contacts' while plugin is 'apple-contacts').
      if (this._connector) {
        this.context.connectorRegistry.unregister(
          this._connector.metadata.name
        );
      }
    }

    // Shutdown MacContactsBridge helper process
    try {
      await MacContactsBridge.getInstance().disable();
    } catch (error) {
      logger.warn('MacContactsBridge.disable() failed on unload', { error });
    }

    this._appleSyncService = null;
    this._macContactsChangeService = null;
    this._writeBackQueueService = null;
    this._conflictDetectionService = null;
    this._autoSyncScheduler = null;
    this._connector = null;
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

  /**
   * Build the narrow {@link MacContactHandlerServices} object the handler
   * factories accept. Replaces the previous `as unknown as Services` adapter —
   * every field the handlers consume is now type-checked at compile time, so
   * partial-adapter bugs surface as TypeScript errors instead of `undefined`
   * at runtime.
   */
  private buildServicesAdapter(ctx: PluginContext): MacContactHandlerServices {
    return {
      appleSyncService: this._appleSyncService,
      macContactsChangeService: this._macContactsChangeService,
      writeBackQueueService: this._writeBackQueueService,
      conflictDetectionService: this._conflictDetectionService,
      autoSyncScheduler: this._autoSyncScheduler,
      kgSettingsService: ctx.settingsService,
    };
  }

  /**
   * Story 53.5 (Task 4, AC5/AC7/AC8) -- builds the engine-based Apple sync
   * stack (`SyncEngine` + `AppleSyncConnector` + `AppleLocalStore` over the
   * 52.1 raw layer + `RepositoryConflictSink`). DARK LAUNCH: this method is
   * NOT called anywhere in `onLoad()`/`onUnload()` above -- the AppleScript
   * scan / `MacContactsChangeDetector` path built there remains the only
   * path that actually runs in production. This exists so Story 53.6 has a
   * single tested seam to call at cutover, and so this story's own tests can
   * exercise the full composition (see
   * `tests/unit/plugins/apple-contacts/sync/composeAppleSyncEngine.test.ts`)
   * without duplicating the wiring. Constructs its OWN
   * `AppleChangeHistoryBridge` subprocess (separate from `MacContactsBridge`,
   * per the 53.4 doc comment) -- calling this in production before 53.6
   * would spawn that subprocess, which is exactly the footprint change AC8
   * defers. Async (review PATCH F4): `composeAppleSyncEngine` now loads the
   * persisted `AppleSyncTokenStore` cursor before constructing the connector
   * so a restart resumes incrementally instead of forcing a full resync.
   */
  async buildEngineSyncComposition(
    ctx: PluginContext
  ): Promise<AppleSyncEngineComposition> {
    if (!ctx.db) {
      throw new Error(
        'AppleContactsPlugin.buildEngineSyncComposition requires ctx.db'
      );
    }
    return composeAppleSyncEngine({
      db: ctx.db,
      bridge: createAppleChangeHistoryBridge(),
      writePort: MacContactsBridge.getInstance(),
      settings: ctx.settingsService,
      entityService: ctx.entityService,
    });
  }
}
