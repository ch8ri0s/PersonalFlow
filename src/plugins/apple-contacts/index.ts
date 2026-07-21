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
import { WriteBackQueueService } from './services/WriteBackQueueService';
import { ConflictDetectionService } from './services/ConflictDetectionService';
import { AppleContactsAutoSyncScheduler } from './services/AppleContactsAutoSyncScheduler';
import type { AutoSyncDependencies } from './services/AppleContactsAutoSyncScheduler';
import { registerContactWriteBackTrigger } from './services/ContactWriteBackTrigger';
import { drainWriteBackQueueIfEnabled } from './services/AutoSyncWriteBackDrain';
import { resolveSyncIntervalMs } from './services/resolveSyncIntervalMs';
import { AppleSyncStateRepository } from './repositories/AppleSyncStateRepository';
import { WriteBackQueueRepository } from './repositories/WriteBackQueueRepository';
import { MacContactsBridge } from './native/MacContactsBridge';
import { AppleContactsConnector } from './connector/AppleContactsConnector';
import { registerMacContactHandlers } from './handlers/macContactHandlers';
import { PlatformChecker } from '../../utils/PlatformChecker';
import type { MacContactHandlerServices } from './handlers/handler-services.types';
import { createAppleChangeHistoryBridge } from './native/AppleChangeHistoryBridge';
import type { AppleChangeHistoryBridge as IAppleChangeHistoryBridge } from './native/AppleChangeHistoryBridge.types';
import {
  composeAppleSyncEngine,
  runAppleSyncOnce,
  wireChangeNotificationTrigger,
  type AppleSyncEngineComposition,
} from './sync/composeAppleSyncEngine';
import { ContactSourceRecordRepository } from '../../repositories/ContactSourceRecordRepository';

/**
 * Apple Contacts plugin -- loads sync service, change detection, write-back,
 * auto-sync scheduler, IPC handlers, and connector when on macOS.
 */
export class AppleContactsPlugin implements Plugin {
  readonly name = 'apple-contacts';

  private context: PluginContext | null = null;
  private _appleSyncService: AppleContactsSyncService | null = null;
  private _writeBackQueueService: WriteBackQueueService | null = null;
  private _conflictDetectionService: ConflictDetectionService | null = null;
  private _autoSyncScheduler: AppleContactsAutoSyncScheduler | null = null;
  private _connector: AppleContactsConnector | null = null;
  private registeredChannels: string[] = [];
  /** Story 53.6: the live engine composition (SyncEngine + AppleSyncConnector
   * over the 52.1 raw layer). Null on non-macOS or if construction failed. */
  private _engineComposition: AppleSyncEngineComposition | null = null;
  /** The 53.4 change-history bridge subprocess backing the engine composition
   * -- kept so onUnload can shut it down and the notification trigger can be
   * unwired. `disable` is optional structurally: it's on the concrete
   * `AppleChangeHistoryBridge` (real + mock), not the shared interface. */
  private _engineBridge:
    | (IAppleChangeHistoryBridge & { disable?: () => Promise<void> })
    | null = null;
  /** Unsubscribes the `wireChangeNotificationTrigger` listener (Task 2.1/AC6). */
  private _unwireChangeNotification: (() => void) | null = null;

  /** Exposed for service manager compatibility. Null when plugin is unloaded. */
  get appleSyncService(): AppleContactsSyncService | null {
    return this._appleSyncService;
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
    const writeBackQueueRepo = new WriteBackQueueRepository(db);
    const sourceRecordRepo = new ContactSourceRecordRepository(db);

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

    // Construct write-back and conflict services. Story 53.6 (AC3):
    // WriteBackQueueService additionally resolves idents from the 52.1
    // source-record layer so a contact synced only through the engine
    // (never had an apple_sync_state row) can still be written back.
    this._writeBackQueueService = new WriteBackQueueService(
      writeBackQueueRepo,
      appleSyncStateRepo,
      sourceRecordRepo
    );
    this._conflictDetectionService = new ConflictDetectionService(
      ctx.entityService as any,
      appleSyncStateRepo
    );

    // Wire Contact edits made inside PersonalFLOW into the write-back queue
    // (previously nothing called WriteBackQueueService.enqueue() in
    // production -- the whole write-back pipeline was unreachable from the
    // app).
    registerContactWriteBackTrigger(ctx.entityService, {
      writeBackQueueService: this._writeBackQueueService,
      settingsService: ctx.settingsService,
    });

    // Story 53.6 (AC2/AC6): build the engine-based sync stack (SyncEngine +
    // AppleSyncConnector over the 52.1 raw layer) and flip it live -- this
    // was the 53.5 dark-launch seam; the AppleScript scan + hash-fallback
    // MacContactsChangeDetector/MacContactsChangeService/ChangeQueueRepository
    // path they replace has been removed entirely (no dead code left behind).
    // ONE bridge instance backs both the change feed and the wake-up ping.
    this._engineBridge = createAppleChangeHistoryBridge();
    this._engineComposition = await this.buildEngineSyncComposition(
      ctx,
      this._engineBridge
    );
    this._appleSyncService.setSyncConnector(this._engineComposition.connector);

    const engineChangeService: AutoSyncDependencies['changeService'] = {
      detectChanges: async () => {
        try {
          const summary = await runAppleSyncOnce(this._engineComposition!);
          if (summary.aborted) {
            logger.warn('Apple engine sync aborted (StorageEmpty rail)', {
              reason: summary.aborted.reason,
              side: summary.aborted.side,
            });
            return { success: false };
          }
          // Project rule: mutations must broadcast. The engine writes
          // contacts through AppleLocalStore (bypassing dataService.query),
          // so open renderer views stay stale without an explicit kg:change.
          // One broadcast per sync pass is sufficient -- the renderer clears
          // the whole 'contact' type-level cache on any kg:change (mirrors
          // the calendar plugin's buildSyncTrigger).
          if (summary.applied > 0) {
            await ctx.electron.sendToRenderer('kg:change', {
              entityType: 'contact',
              operation: 'updated',
              entityId: 'apple-sync',
            });
          }

          // Bidirectional: after pulling remote changes, also push any
          // locally-queued edits back to Apple when write-back is enabled --
          // otherwise auto-sync only ever pulls, and queued edits sit until
          // someone manually clicks "process write-back queue".
          await drainWriteBackQueueIfEnabled({
            settingsService: ctx.settingsService,
            appleSyncService: this._appleSyncService!,
          });
          return {
            success: true,
            data: { total: summary.applied + summary.conflicts },
          };
        } catch (error) {
          logger.error('Apple engine sync run failed', {
            error: error instanceof Error ? error.message : 'Unknown error',
          });
          return { success: false };
        }
      },
    };

    // Construct auto-sync scheduler -- now driven by the engine, not the
    // removed hash-fallback detector. Poll cadence comes from the persisted
    // macContacts.syncIntervalMinutes setting (falls back to a 5-minute
    // default when unset/invalid); setSyncInterval() below updates it live.
    const pollIntervalMs = await resolveSyncIntervalMs({
      settingsService: ctx.settingsService as any,
    });
    this._autoSyncScheduler = new AppleContactsAutoSyncScheduler(
      {
        changeService: engineChangeService,
        settingsService: ctx.settingsService as any,
        syncService: this._appleSyncService as any,
      },
      { poll_ms: pollIntervalMs }
    );

    // Task 3.2 (AC6): wake the scheduler on the 53.4 CNContactStoreDidChange
    // ping instead of waiting for the next poll interval.
    this._unwireChangeNotification = wireChangeNotificationTrigger(
      this._engineBridge,
      this._autoSyncScheduler
    );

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
      this._unwireChangeNotification?.();
    } catch (cleanupError) {
      logger.warn('Apple Contacts plugin rollback encountered errors', {
        cleanupError,
      });
    } finally {
      this._appleSyncService = null;
      this._writeBackQueueService = null;
      this._conflictDetectionService = null;
      this._autoSyncScheduler = null;
      this._connector = null;
      this._engineComposition = null;
      this._engineBridge = null;
      this._unwireChangeNotification = null;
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

    // Unwire the 53.4 change-notification ping before the bridge it's
    // attached to is shut down below.
    this._unwireChangeNotification?.();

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

    // Shutdown the engine's change-history bridge subprocess (Story 53.6).
    try {
      await this._engineBridge?.disable?.();
    } catch (error) {
      logger.warn('AppleChangeHistoryBridge.disable() failed on unload', {
        error,
      });
    }

    this._appleSyncService = null;
    this._writeBackQueueService = null;
    this._conflictDetectionService = null;
    this._autoSyncScheduler = null;
    this._connector = null;
    this._engineComposition = null;
    this._engineBridge = null;
    this._unwireChangeNotification = null;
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
      writeBackQueueService: this._writeBackQueueService,
      conflictDetectionService: this._conflictDetectionService,
      autoSyncScheduler: this._autoSyncScheduler,
      kgSettingsService: ctx.settingsService,
    };
  }

  /**
   * Builds the engine-based Apple sync stack (`SyncEngine` +
   * `AppleSyncConnector` + `AppleLocalStore` over the 52.1 raw layer +
   * `RepositoryConflictSink`). Introduced dark-launched in Story 53.5 (this
   * method was NOT called from `onLoad()` there); Story 53.6 (Task 2.1)
   * flips it live -- `onLoad()` now calls this and wires its connector into
   * both the write-back path (AC3) and the auto-sync scheduler (AC6),
   * replacing the removed AppleScript-scan / `MacContactsChangeDetector`
   * path entirely. Constructs its OWN `AppleChangeHistoryBridge` subprocess
   * (separate from `MacContactsBridge`, per the 53.4 doc comment) unless one
   * is passed in -- `onLoad()` passes the SAME bridge instance it also wires
   * `wireChangeNotificationTrigger` to, so exactly one subprocess backs both
   * the change feed and the wake-up ping. Async (review PATCH F4):
   * `composeAppleSyncEngine` loads the persisted `AppleSyncTokenStore`
   * cursor before constructing the connector so a restart resumes
   * incrementally instead of forcing a full resync.
   */
  async buildEngineSyncComposition(
    ctx: PluginContext,
    bridge: IAppleChangeHistoryBridge = createAppleChangeHistoryBridge()
  ): Promise<AppleSyncEngineComposition> {
    if (!ctx.db) {
      throw new Error(
        'AppleContactsPlugin.buildEngineSyncComposition requires ctx.db'
      );
    }
    return composeAppleSyncEngine({
      db: ctx.db,
      bridge,
      writePort: MacContactsBridge.getInstance(),
      settings: ctx.settingsService,
      entityService: ctx.entityService,
    });
  }
}
