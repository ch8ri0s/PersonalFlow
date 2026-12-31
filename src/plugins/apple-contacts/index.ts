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
import type {
  Plugin,
  PluginContext,
  PluginEntityChangeUnsubscribe,
} from '../core/types';
import { AppleContactsSyncService } from './services/AppleContactsSyncService';
import { WriteBackQueueService } from './services/WriteBackQueueService';
import { AppleContactsAutoSyncScheduler } from './services/AppleContactsAutoSyncScheduler';
import type { AutoSyncDependencies } from './services/AppleContactsAutoSyncScheduler';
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
  makeDefaultEntityResolver,
  runAppleSyncOnce,
  type AppleSyncEngineComposition,
} from './sync/composeAppleSyncEngine';
import { ContactSourceRecordRepository } from '../../repositories/ContactSourceRecordRepository';
import { ContactHydrationService } from '../../services/kg/contacts/ContactHydrationService';
import { AppleLocalStore } from './sync/AppleLocalStore';
import { AppleWriteBackTap } from './sync/AppleWriteBackTap';
import { AppleSyncRunner, AppleSyncTrigger } from './sync/AppleSyncTrigger';
import {
  AppleChangeWatch,
  subscribeMacContactsConsentChanges,
} from './sync/AppleChangeWatch';
import { CONSENT_UNAVAILABLE_CODE } from '../../services/kg/privacy/consentInterlock';
import type { ConsentDecision } from './services/appleConsentGate';

/**
 * Apple Contacts plugin -- loads sync service, change detection, write-back,
 * auto-sync scheduler, IPC handlers, and connector when on macOS.
 */
export class AppleContactsPlugin implements Plugin {
  readonly name = 'apple-contacts';

  private context: PluginContext | null = null;
  private _appleSyncService: AppleContactsSyncService | null = null;
  private _writeBackQueueService: WriteBackQueueService | null = null;
  private _autoSyncScheduler: AppleContactsAutoSyncScheduler | null = null;
  private _connector: AppleContactsConnector | null = null;
  private registeredChannels: string[] = [];
  /** Story 53.6: the live engine composition (SyncEngine + AppleSyncConnector
   * over the 52.1 raw layer). Null on non-macOS or if construction failed. */
  private _engineComposition: AppleSyncEngineComposition | null = null;
  /** The 53.4 change-history bridge subprocess backing the engine composition
   * -- kept so onUnload can shut it down and the notification trigger can be
   * unwired. `disable`/`enable`/`stopWatching` are optional structurally:
   * they're on the concrete `AppleChangeHistoryBridge` (real + mock), not the
   * shared interface. */
  private _engineBridge:
    | (IAppleChangeHistoryBridge & {
        disable?: () => Promise<void>;
        enable?: () => Promise<void>;
        stopWatching?: () => Promise<void>;
      })
    | null = null;
  /** Removes the live change-history `changed` listener (Story 53.7 AC4). */
  private _unwireChangeNotification: (() => void) | null = null;
  /** The consent-gated live change-history watch (DW-208/DW-260/DW-262). */
  private _changeWatch: AppleChangeWatch | null = null;
  /** Stops listening for `mac_contacts` Consent writes (DW-260/DW-262). */
  private _unsubscribeConsentChange: (() => void) | null = null;
  /** Single-flight engine runner shared by poll + watch + KG-edit tap (AC1/AC4). */
  private _syncRunner: AppleSyncRunner<{
    success: boolean;
    data?: { total: number };
  }> | null = null;
  /** Debounced trigger (watch + tap) over {@link _syncRunner}. */
  private _syncTrigger: AppleSyncTrigger | null = null;
  /** Story 53.7 (AC1): projects post-commit KG contact edits onto the Apple
   * connector's local side so the next engine run copies/deletes on Apple. */
  private _writeBackTap: AppleWriteBackTap | null = null;
  /** Unsubscribes {@link _writeBackTap} from `ctx.onEntityChange`. */
  private _unsubscribeEntityChange: PluginEntityChangeUnsubscribe | null = null;

  /** Exposed for service manager compatibility. Null when plugin is unloaded. */
  get appleSyncService(): AppleContactsSyncService | null {
    return this._appleSyncService;
  }
  get writeBackQueueService(): WriteBackQueueService | null {
    return this._writeBackQueueService;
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
      new PlatformChecker(),
      ctx.consentService
    );
    this._appleSyncService.setSettingsService(ctx.settingsService);
    this._appleSyncService.setWriteBackRepo(writeBackQueueRepo);

    // Construct the write-back service. Story 53.6 (AC3):
    // WriteBackQueueService additionally resolves idents from the 52.1
    // source-record layer so a contact synced only through the engine
    // (never had an apple_sync_state row) can still be written back.
    this._writeBackQueueService = new WriteBackQueueService(
      writeBackQueueRepo,
      appleSyncStateRepo,
      sourceRecordRepo
    );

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

    // Story 53.7 (AC1/AC4): ONE single-flight engine run shared across the
    // poll, the live change-history watch, and the KG-edit tap. A signal that
    // arrives mid-run schedules exactly one trailing re-run; concurrent
    // sources never start overlapping `SyncEngine.run` passes over the same
    // `sync_status` rows. The watch/tap go through the debounced trigger; the
    // poll calls `runOnce()` directly -- all three via the same runner.
    this._syncRunner = new AppleSyncRunner(() => this.runEngineOnce(ctx));
    this._syncTrigger = new AppleSyncTrigger(this._syncRunner);

    const engineChangeService: AutoSyncDependencies['changeService'] = {
      detectChanges: () => this._syncRunner!.runOnce(),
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

    // Story 53.7 (AC4): the 53.4 CNContactStoreDidChange ping drives a
    // debounced engine sync directly (independent of whether the poll is
    // enabled) -- external Apple edits appear without a poll wait. Single-flight
    // with the poll + tap via the shared runner.
    const changedListener = (): void => this._syncTrigger?.notify();
    this._engineBridge.on('changed', changedListener);
    this._unwireChangeNotification = () =>
      this._engineBridge?.off('changed', changedListener);
    const syncService = this._appleSyncService;
    this._changeWatch = new AppleChangeWatch({
      bridge: this._engineBridge,
      checkMacContactsConsent: () => this.currentMacContactsConsent(),
      getPermissionStatus: () => syncService.getPermissionStatus(),
    });

    // From here on, partial failures must roll back registrations + state.
    try {
      // Initialize and start services
      await this._appleSyncService.initialize();
      await this._autoSyncScheduler.start();

      // Story 53.7 (AC1): register the KG-edit tap. A post-commit contact edit
      // projects the golden fields onto the contact's `'apple'` source record
      // (unlinked contacts are a no-op); a delete tombstones it. The tap's own
      // AppleLocalStore shares the same source-record repo/rows as the engine's.
      const tapLocalStore = new AppleLocalStore(
        sourceRecordRepo,
        makeDefaultEntityResolver(sourceRecordRepo, ctx.entityService)
      );
      // Story 53.7 F1: the tap's hydration port -- resolves a contact's
      // has_email/has_phone KG relations so an email/phone edit round-trips
      // into the Apple payload's `methods`. Mirrors the composition
      // AppleContactsSyncService does for the queue path (both build their own
      // ContactHydrationService from ctx.db). Init is non-fatal: a failed
      // init simply degrades the tap to scalar-only projection.
      const tapContactHydration = new ContactHydrationService(db);
      await tapContactHydration.initialize().catch((error) => {
        logger.warn(
          'AppleWriteBackTap ContactHydrationService init failed (non-fatal; methods projection disabled)',
          { error: error instanceof Error ? error.message : String(error) }
        );
      });
      this._writeBackTap = new AppleWriteBackTap({
        sourceRecordRepo,
        localStore: tapLocalStore,
        contactHydration: tapContactHydration,
        // Consent gate (Side A guarantee #1, ported into the engine tap): the
        // tap re-reads `macContacts.writeBackEnabled` per KG edit and no-ops
        // when write-back is disabled. Same setting the queue path, the
        // `macContacts:*` handlers, and the auto-sync drain all consult.
        settingsService: ctx.settingsService,
        triggerSync: () => this._syncTrigger?.notify(),
      });
      this._unsubscribeEntityChange = ctx.onEntityChange(
        this._writeBackTap.onEntityChange
      );
      // DW-260/DW-262: a mac_contacts grant or revoke re-checks consent and
      // starts or stops the live surfaces now, not at the next engine run.
      this._unsubscribeConsentChange = subscribeMacContactsConsentChanges(
        ctx.onEntityChange,
        () => void this.reconcileLiveSync()
      );

      // Story 53.7 (AC4): start the live change-history watch when the
      // mac_contacts consent gate allows it AND Contacts permission is
      // granted; otherwise degrade silently to poll-only. A refused start is
      // retried after the next consented engine run (DW-208).
      await this.enableChangeWatchIfPermitted();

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
      registerMacContactHandlers(ctx.ipcFactory, services, {
        // DW-262: Grant Access starts the poll and the watch right away.
        onPermissionGranted: () => this.reconcileLiveSync(),
        // DW-1326: the Contacts privacy pane (address pinned in main).
        openSystemUrl: (url) => ctx.electron.openExternalUrl(url),
      });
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
      this._unsubscribeEntityChange?.();
      this._unsubscribeConsentChange?.();
      this._changeWatch?.dispose();
      this._syncTrigger?.dispose();
      this._unwireChangeNotification?.();
      // Best-effort stop of the change-history watch/subprocess started above.
      await this._engineBridge?.disable?.();
    } catch (cleanupError) {
      logger.warn('Apple Contacts plugin rollback encountered errors', {
        cleanupError,
      });
    } finally {
      this._appleSyncService = null;
      this._writeBackQueueService = null;
      this._autoSyncScheduler = null;
      this._connector = null;
      this._engineComposition = null;
      this._syncRunner = null;
      this._syncTrigger = null;
      this._writeBackTap = null;
      this._unsubscribeEntityChange = null;
      this._engineBridge = null;
      this._unwireChangeNotification = null;
      this._changeWatch = null;
      this._unsubscribeConsentChange = null;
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

    // Story 53.7 (AC1): unsubscribe the KG-edit tap and cancel any pending
    // debounced run before the bridge it feeds is shut down below. The same
    // goes for a pending consent re-check (DW-260).
    this._unsubscribeEntityChange?.();
    this._unsubscribeConsentChange?.();
    this._changeWatch?.dispose();
    this._syncTrigger?.dispose();

    // Unwire the live change-history `changed` listener before the bridge it's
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
    this._autoSyncScheduler = null;
    this._connector = null;
    this._engineComposition = null;
    this._syncRunner = null;
    this._syncTrigger = null;
    this._writeBackTap = null;
    this._unsubscribeEntityChange = null;
    this._engineBridge = null;
    this._unwireChangeNotification = null;
    this._changeWatch = null;
    this._unsubscribeConsentChange = null;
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
   * DW-282: the engine resolver creates Contacts outside the contact facade
   * (first/last name only, emails/phones in the source records), so they got
   * no usable blocking keys and no duplicate check. After a consented run has
   * written their source records, hand the ids it created to the host's
   * review-only duplicate check. No port wired → no-op (ids are dropped, as
   * before). Not awaited: a first run can create thousands of contacts, and
   * the check must not hold the single-flight engine pass. The port never
   * throws.
   *
   * DW-302: existing contacts whose source record the run updated or
   * tombstoned are re-keyed from their stored state (re-key only, no
   * duplicate check). Created ids are drained first so they are never
   * re-keyed twice.
   */
  private checkCreatedContactsForDuplicates(
    ctx: PluginContext,
    composition: AppleSyncEngineComposition
  ): void {
    const createdIds = composition.drainCreatedEntityIds();
    const updatedIds = composition.drainUpdatedEntityIds();
    if (!ctx.contactDedup) return;
    if (createdIds.length > 0) {
      void ctx.contactDedup.checkNewContacts(createdIds);
    }
    if (updatedIds.length > 0) {
      void ctx.contactDedup.rekeyContacts(updatedIds);
    }
  }

  /**
   * One engine sync pass, wrapped by {@link AppleSyncRunner} for single-flight
   * coordination. Broadcasts `kg:change` when the pass applied changes OR
   * auto-resolved a conflict (the engine writes contacts through
   * AppleLocalStore, bypassing dataService.query, so open renderer views stay
   * stale without an explicit ping). Review P4: a `prefer_local`/
   * `prefer_remote` policy run mutates contact data via
   * `PolicyDrivenConflictSink.record()` while only incrementing
   * `summary.conflicts` (never `summary.applied`), so gating on `applied > 0`
   * alone silently dropped the broadcast for every auto-resolved conflict.
   * `conflictSink.autoResolvedCount` (reset per run by `runAppleSyncOnce`) is
   * the composition-root signal for that case. Never throws -- returns
   * `{ success: false }` on abort/error so the runner keeps serving.
   *
   * DW-160 (FR32/FR33): this pass is gated on `mac_contacts` consent only --
   * never on `macContacts.writeBackEnabled`, which would also stop reads. The
   * write half is gated per write instead: `composeAppleSyncEngine` wraps the
   * Apple write port so every upload/delete re-reads write-back AND consent,
   * and a refused write is deferred (`summary.deferred`), not failed.
   */
  private async runEngineOnce(
    ctx: PluginContext
  ): Promise<{ success: boolean; data?: { total: number } }> {
    try {
      // Story 62.4 (AC3/AC4): the mac_contacts consent gate, consulted at
      // call time via the sync service. Anything other than 'allow' skips the
      // whole engine pass (both the Apple pull and the connector upload)
      // without crashing the scheduler; re-granting consent resumes on the
      // next tick.
      //
      // This entrypoint returns `{ success: boolean; data?: ... }`, NOT a
      // ServiceResult, and its only consumer is the scheduler's runner — so
      // the refusal code cannot be RETURNED here. It is LOGGED instead, and
      // Story 62.6 must not expect to surface a consent code originating from
      // the engine pass (epic amendment (a)).
      const decision = await this._appleSyncService!.checkMacContactsConsent();
      if (decision !== 'allow') {
        logger.info('Apple engine sync skipped: mac_contacts consent refused', {
          code: decision,
        });
        // DW-260 backstop: a refusal no Consent write announced (the backfill
        // sealing mid-session, a grant that rolled back) still stops the
        // watch here; the DW-208 retry below restarts it once consent allows.
        await this._changeWatch?.stop(decision);
        return { success: false };
      }
      const composition = this._engineComposition!;
      const summary = await runAppleSyncOnce(composition);
      // An empty-side rail held the run (nothing written, cursor kept):
      // `storage-empty` (NFR-AR4) or `full-resync-empty` (DW-46).
      if (summary.aborted) {
        logger.warn('Apple engine sync aborted (empty-side safety rail)', {
          reason: summary.aborted.reason,
          side: summary.aborted.side,
        });
        return { success: false };
      }
      // DW-160: local changes the write gate held back stay local and are
      // re-decided on the next pass -- logged so the deferral is observable.
      if (summary.deferred > 0) {
        logger.info(
          'Apple engine sync deferred local changes: write-back disabled or mac_contacts consent refused',
          { deferred: summary.deferred }
        );
      }
      // One announcement per applied-or-auto-resolved pass (AD-28): the
      // engine writes raw records without collecting entity ids, and the
      // renderer clears the whole contact type, so a synthetic id is enough.
      const autoResolvedCount = composition.conflictSink.autoResolvedCount;
      if (summary.applied > 0 || autoResolvedCount > 0) {
        ctx.graphChangePort.emit({
          entity_type: 'Contact',
          operation: 'updated',
          entity_ids: ['apple-sync'],
        });
      }

      // DW-208: a watch refused or stopped earlier is retried after a
      // CONSENTED run. This backs up the Consent-write subscription for
      // changes it cannot see (seal, TCC, a failed start). A no-op once the
      // watch is running; never throws.
      await this.enableChangeWatchIfPermitted();

      // Bidirectional (Side A guarantee #4): after the engine pulls remote
      // changes, also drain any locally-queued write-back edits to Apple when
      // consent is enabled -- otherwise a scheduled/auto-sync tick only ever
      // pulls, and queued edits sit until someone manually processes the
      // queue. The tap drives edit->engine writes; this keeps the 53.6 queue
      // transport draining on every engine pass. Never throws.
      await drainWriteBackQueueIfEnabled({
        settingsService: ctx.settingsService,
        appleSyncService: this._appleSyncService!,
      });
      this.checkCreatedContactsForDuplicates(ctx, composition);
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
  }

  /**
   * Story 53.7 (AC4): start the engine bridge's live change-history watch
   * (`authorize()` + `watchChanges()` via `enable()`) only when running on
   * darwin, the Story 62.4 mac_contacts consent gate allows it, AND Contacts
   * permission is granted -- see {@link AppleChangeWatch}. A refusal, denied
   * permission or non-darwin degrades SILENTLY to poll-only; a refused or
   * failed start is retried by the next call (DW-208). Never throws.
   */
  private async enableChangeWatchIfPermitted(): Promise<void> {
    await this._changeWatch?.ensureStarted();
  }

  /**
   * DW-260/DW-262: bring the live surfaces in line with the CURRENT
   * mac_contacts verdict, read once. A refusal stops the watch. An allow
   * starts the watch (when Contacts permission is granted) and the auto-sync
   * poll (when its setting is on and permission is granted -- the scheduler
   * checks both itself). Called after a mac_contacts Consent write and after
   * Grant Access succeeds. The poll is left running on a refusal: every tick
   * runs the consent-gated engine pass, which refuses. Never throws.
   */
  private async reconcileLiveSync(): Promise<void> {
    const watch = this._changeWatch;
    if (!watch || (await watch.reconcile()) !== 'allow') return;
    try {
      await this._autoSyncScheduler?.start();
    } catch (error) {
      logger.warn('Apple auto-sync scheduler start failed', {
        error: error instanceof Error ? error.message : String(error),
      });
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
   * `composeAppleSyncEngine` loads the persisted cursor via
   * `cursorStore.load(...)` (`SyncCursorStore`, Story 54.0 AC8) before
   * constructing the connector so a restart resumes incrementally instead of
   * forcing a full resync.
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
      // DW-160: the per-write gate's consent half, bound LAZILY so every
      // write consults the live sync service. Once the service is gone
      // (unload/rollback) the gate fails closed instead of writing.
      checkMacContactsConsent: () => this.currentMacContactsConsent(),
    });
  }

  /** The `mac_contacts` consent decision, read from the CURRENT sync service
   * at call time, for one Apple write (DW-160) or one watch start;
   * `CONSENT_UNAVAILABLE` when no service is loaded (fail closed). */
  private async currentMacContactsConsent(): Promise<ConsentDecision> {
    const syncService = this._appleSyncService;
    if (!syncService) return CONSENT_UNAVAILABLE_CODE;
    return syncService.checkMacContactsConsent();
  }
}
