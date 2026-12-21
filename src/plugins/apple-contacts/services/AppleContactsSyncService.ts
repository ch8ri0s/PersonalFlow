// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Apple Contacts Sync Service for Knowledge Graph
 * Handles bidirectional sync with macOS Contacts app
 * Follows privacy-first, agent-driven architecture
 *
 * SECURITY: All user input is validated with Zod schemas
 * SECURITY: Platform detection uses injectable interface for testing
 *
 * This is a thin facade that delegates self-contained logic to sibling
 * modules under ./appleContactsSync/ and the existing AppleContacts* modules.
 * The public method surface is preserved for IPC handlers and importers.
 */

import { DatabaseService as BaseServiceDB } from '../../../services/BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type {
  Entity,
  EntityService,
} from '../../../services/kg/EntityService.types';
import type { RelationshipService } from '../../../services/kg/RelationshipService.types';
import type { SearchService } from '../../../services/kg/SearchService.types';
import { TransactionManager } from '../../../services/kg/TransactionManager';
import { logger } from '../../../utils/logger';
import type { IPlatformChecker } from '../../../utils/PlatformChecker';
import { PlatformChecker } from '../../../utils/PlatformChecker';
import { AppleSyncStateRepository } from '../repositories/AppleSyncStateRepository';
import type { SyncState, SyncOptions, SyncResult } from '../../../types/sync';
import { MacContactsBridge } from '../native/MacContactsBridge';
import type { ActivityRegistryService } from '../../../services/kg/orchestration/ActivityRegistryService';
import type { SettingsService } from '../../../services/kg/SettingsService';
import type {
  WriteBackQueueRepository,
  WriteBackQueueStats,
} from '../repositories/WriteBackQueueRepository';
import { SyncStatusRepository } from '../../../services/kg/sync/SyncStatusRepository';
import {
  SyncConflictRepository,
  type SyncConflict,
} from '../../../services/kg/sync/SyncConflictRepository';
import { type AppleSyncTokenSettingsPort } from '../sync/AppleSyncTokenStore';
import { AppleIdentMapStore } from '../sync/AppleIdentMapStore';
import { APPLE_SOURCE_CONNECTOR } from '../sync/AppleLocalStore';
import { ContactSourceRecordRepository } from '../../../repositories/ContactSourceRecordRepository';
import { SyncCursorStore } from '../../../repositories/SyncCursorStore';
import { ContactHydrationService } from '../../../services/kg/contacts/ContactHydrationService';
import type { ConsentService } from '../../../services/kg/privacy/ConsentService';
import {
  evaluateMacContactsConsent,
  readConsentSeal,
  type ConsentDecision,
} from './appleConsentGate';
import { CONSENT_UNAVAILABLE_CODE } from '../../../services/kg/privacy/consentInterlock';
import { getAppleSyncHealth, type AppleSyncHealth } from './appleSyncHealth';
import type { AppleSyncUploadPort } from './AppleContactsWriteBack';
import * as perf from './AppleContactsPerformance';
import * as writeBack from './AppleContactsWriteBack';
import * as formatConversion from './AppleContactsFormatConversion';
import * as companyHandler from './AppleContactsCompanyHandler';
import * as importSync from './AppleContactsImportSync';
import * as syncState from './appleContactsSync/SyncStateOperations';
import * as status from './appleContactsSync/StatusOperations';

// Types re-exported for backward compatibility
export type {
  AppleContact,
  ConflictResolution,
} from '../types/AppleContactsSyncService.types';
import type { AppleContact } from '../types/AppleContactsSyncService.types';

export class AppleContactsSyncService extends BaseServiceDB {
  private readonly entityService: EntityService;
  private readonly relationshipService: RelationshipService;
  private readonly searchService: SearchService;
  private readonly transactionManager: TransactionManager;
  private readonly platformChecker: IPlatformChecker;
  private readonly syncStateRepo: AppleSyncStateRepository;
  private readonly syncStatusRepo: SyncStatusRepository;
  private readonly syncConflictRepo: SyncConflictRepository;
  private readonly sourceRecordRepo: ContactSourceRecordRepository;
  /** Story 54.0 AC8: source-scoped cursor persistence — replaces the
   * per-connector `AppleSyncTokenStore.load/save/clear/loadLastSyncCompletedAt`
   * this service used to construct ad hoc at each call site. */
  private readonly cursorStore: SyncCursorStore;
  /** Story 53.7 Task 7.0: real hydration port so write-back's email/phone
   * diff (AC2) actually runs in production, not just in tests that inject a
   * fake. Composed here (not via `PluginContext`, which has no hydration
   * seam) from the same `db` this service already receives. */
  private readonly contactHydrationService: ContactHydrationService;
  /** Host-injected consent reader (`PluginContext.consentService`). Consulted
   * at CALL time by {@link checkMacContactsConsent}, never cached. */
  private readonly consentService: Pick<ConsentService, 'getConsent'>;
  private activityRegistryService?: ActivityRegistryService;
  private settingsService?: SettingsService;
  private writeBackRepo?: WriteBackQueueRepository;
  /** The engine's live upload/delete port (Story 53.6 Task 3) — set once
   * `buildEngineSyncComposition` constructs the `AppleSyncConnector`. Null
   * until then (or on non-macOS), in which case write-back drains no-op. */
  private syncConnector?: AppleSyncUploadPort;
  protected initialized: boolean = false;

  /** Cached status snapshot — invalidated after permission/import changes */
  private cachedStatus: status.AppleContactsStatus | null = null;
  /** Promise for the in-flight bridge warm-up started during init */
  private bridgeReadyPromise: Promise<void> | null = null;

  // eslint-disable-next-line max-params -- Dependency injection pattern requires all services
  constructor(
    db: IDatabaseAccess,
    entityService: EntityService,
    relationshipService: RelationshipService,
    searchService: SearchService,
    transactionManager: TransactionManager,
    platformChecker: IPlatformChecker | undefined,
    consentService: Pick<ConsentService, 'getConsent'>
  ) {
    super('AppleContactsSyncService', db as any);
    this.entityService = entityService;
    this.relationshipService = relationshipService;
    this.searchService = searchService;
    this.transactionManager = transactionManager;
    // SECURITY: Use injected platform checker for testability
    // Default to real platform checker in production
    this.platformChecker = platformChecker || new PlatformChecker();
    // ARCHITECTURE: Sync state repository for operational metadata
    // See: /docs/architecture-decisions/ADR-003-apple-sync-state-storage.md
    this.syncStateRepo = new AppleSyncStateRepository(db);
    // Story 53.6: engine-backed sync-status/conflict reads + the 52.1 raw
    // source-record layer, for the health readout and write-back re-routing.
    this.syncStatusRepo = new SyncStatusRepository(db);
    this.syncConflictRepo = new SyncConflictRepository(db);
    this.sourceRecordRepo = new ContactSourceRecordRepository(db);
    this.cursorStore = new SyncCursorStore(db);
    this.contactHydrationService = new ContactHydrationService(db);
    this.consentService = consentService;
  }

  /**
   * Set optional ActivityRegistryService for progress tracking.
   * Optional chaining ensures existing tests pass without registry injected (Task 2.4).
   */
  setActivityRegistryService(registry: ActivityRegistryService): void {
    this.activityRegistryService = registry;
  }

  /**
   * Set optional SettingsService for KG-based persistence (connection flags)
   */
  setSettingsService(settingsService: SettingsService): void {
    this.settingsService = settingsService;
  }

  /**
   * Set optional WriteBackQueueRepository for write-back operations (Story 9.3)
   */
  setWriteBackRepo(repo: WriteBackQueueRepository): void {
    this.writeBackRepo = repo;
  }

  /**
   * Set the live engine upload/delete port (Story 53.6, Task 3) so
   * write-back drains through `AppleSyncConnector` instead of the bridge
   * directly. Set once by `AppleContactsPlugin.onLoad()` after
   * `buildEngineSyncComposition` constructs the connector.
   */
  setSyncConnector(connector: AppleSyncUploadPort): void {
    this.syncConnector = connector;
  }

  /**
   * Attempt to enable bridge with exponential backoff retries.
   *
   * Gated on the Story 62.4 `mac_contacts` consent at call time:
   * `bridge.enable()` touches the real address book, so a startup reconnect
   * after consent was withdrawn (or while the store is unreadable) is refused
   * — non-fatally, so `initialize()` still completes and the status snapshot
   * still paints `connected` from the stored flag.
   */
  private async enableBridgeWithRetry(): Promise<void> {
    const decision = await this.checkMacContactsConsent();
    if (decision !== 'allow') {
      // An unreadable store is a fault; a withdrawn consent is expected state.
      const log =
        decision === CONSENT_UNAVAILABLE_CODE ? logger.warn : logger.info;
      log.call(
        logger,
        'MacContactsBridge auto-reconnect skipped: mac_contacts consent refused',
        { decision }
      );
      return;
    }

    const MAX_RETRIES = 3;
    const BASE_DELAY_MS = 1000;
    const bridge = MacContactsBridge.getInstance();

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        const status = await bridge.enable();
        logger.info('MacContactsBridge auto-reconnected on startup', {
          authorized: status.authorized,
          connected: status.connected,
          attempt,
        });
        return; // success
      } catch (error) {
        if (attempt === MAX_RETRIES) {
          logger.warn(
            'MacContactsBridge auto-enable failed after retries (non-fatal)',
            {
              error: (error as Error).message,
              attempts: MAX_RETRIES,
            }
          );
        } else {
          const delay = BASE_DELAY_MS * Math.pow(2, attempt - 1);
          logger.debug(
            `MacContactsBridge retry ${attempt}/${MAX_RETRIES} in ${delay}ms`
          );
          await new Promise((r) => setTimeout(r, delay));
        }
      }
    }
  }

  protected async initializeService(): Promise<void> {
    // Story 53.7 Task 7.0: bring up the hydration port write-back consults on
    // every syncContactToApple() call. Non-fatal on failure — write-back
    // degrades to its pre-AC2 no-diff behavior (same as an unwired port).
    await this.contactHydrationService.initialize().catch((error) => {
      logger.warn('ContactHydrationService init failed (non-fatal)', {
        error: (error as Error).message,
      });
    });

    // Auto-enable bridge on macOS if user previously connected successfully.
    // Fire-and-forget: store the promise so getStatus() can await it on first
    // call without blocking the entire app initialization sequence.
    if (this.isMacOS()) {
      const wasConnected = await status.getConnectionFlag(this.statusDeps);
      if (wasConnected) {
        this.bridgeReadyPromise = this.enableBridgeWithRetry().then(
          async () => {
            this.bridgeReadyPromise = null;
            // Pre-warm the status cache so the first UI load is instant
            await this.getStatus().catch(() => {
              /* non-fatal */
            });
          }
        );
      } else {
        logger.info(
          'MacContactsBridge: no previous connection, skipping auto-connect'
        );
      }
    }

    logger.info('AppleContactsSyncService initialized');
  }

  /**
   * Check if running on macOS
   * SECURITY: Uses injected platform checker for secure testing
   */
  private isMacOS(): boolean {
    return this.platformChecker.isDarwin();
  }

  /**
   * Get MacContactsBridge instance (for debug operations)
   * Only exposed for development/debug purposes
   */
  getMacContactsBridge() {
    if (!this.isMacOS()) {
      return null;
    }
    return MacContactsBridge.getInstance();
  }

  /** Invalidate cached status — call after any operation that changes connection/permission state */
  invalidateStatusCache(): void {
    this.cachedStatus = null;
  }

  /**
   * Get Apple Contacts integration status
   * Required by IPC handlers for UI status display
   */
  async getStatus(): Promise<ServiceResult<status.AppleContactsStatus>> {
    await this.ensureInitialized();
    // Await any in-flight bridge warm-up before reading status the first time
    if (this.bridgeReadyPromise) {
      await this.bridgeReadyPromise;
    }

    if (!this.isMacOS()) {
      return status.buildStatus(this.statusDeps);
    }

    // Return cached status if available — callers that need fresh data
    // (e.g. after import) should call invalidateStatusCache() first.
    if (this.cachedStatus !== null) {
      const cached = this.cachedStatus;
      // A cached snapshot carrying an address-book preview may predate a
      // consent withdrawal (no revoke event reaches plugins), so re-check the
      // gate at call time before replaying it. Snapshots without a preview
      // hold no address-book data and skip the extra reads.
      const hasPreview =
        cached.contactCount !== undefined || cached.sampleNames !== undefined;
      if (!hasPreview || (await this.checkMacContactsConsent()) === 'allow') {
        return { success: true, data: cached };
      }
      this.cachedStatus = null;
    }

    const result = await status.buildStatus(this.statusDeps);
    if (result.success && result.data) {
      this.cachedStatus = result.data;
    }
    return result;
  }

  /**
   * Get permission status from macOS
   * Required by IPC handlers for permission management
   */
  async getPermissionStatus(): Promise<
    ServiceResult<{
      status: 'authorized' | 'denied' | 'notDetermined' | 'restricted';
      canRequest: boolean;
    }>
  > {
    await this.ensureInitialized();
    return status.getPermissionStatus(this.statusDeps);
  }

  /**
   * Disconnect Apple Contacts at the app level.
   *
   * macOS TCC permission cannot be revoked programmatically (the user must do
   * that in System Settings → Privacy & Security → Contacts). What we *can*
   * do is clear our app-level connection flag, delete all `apple_sync_state`
   * rows, and reset import-related settings (`macContacts.lastImportAt`,
   * `macContacts.lastImportStats`, `macContacts.importDismissed`) so
   * getStatus() reports `connected: false` and the UI shows a clean slate
   * until the user explicitly reconnects and re-imports. Contact entities
   * are intentionally NOT soft-deleted — that destructive path is
   * resetAllImports(), not disconnect().
   */
  async disconnect(): Promise<ServiceResult<void>> {
    try {
      await syncState.clearSyncStateOnDisconnect(this.syncStateDeps);
      await status.clearConnectionFlag(this.statusDeps);
      this.invalidateStatusCache();
      // Drop the warm-up promise so a future reconnect starts fresh.
      this.bridgeReadyPromise = null;
      logger.info('Apple Contacts disconnected at app level');
      return { success: true, data: undefined };
    } catch (error) {
      logger.error('Failed to disconnect Apple Contacts:', {
        error: error as Error,
      });
      return { success: false, error: (error as Error).message };
    }
  }

  /**
   * Request permission to access macOS Contacts
   * Required by IPC handlers for permission flow
   */
  async requestPermission(): Promise<ServiceResult<{ granted: boolean }>> {
    return status.requestPermission(this.statusDeps, {
      invalidateStatusCache: () => this.invalidateStatusCache(),
    });
  }

  /**
   * Import contacts from Apple Contacts
   * Wrapper around syncFromApple for IPC handler consistency
   */
  async importContacts(
    params: SyncOptions
  ): Promise<ServiceResult<SyncResult>> {
    logger.info('Importing contacts from Apple Contacts', { params });
    const result = await this.syncFromApple({
      ...params,
      direction: 'from_apple',
      create_missing: true,
    });
    this.invalidateStatusCache();
    return result;
  }

  /**
   * Sync contacts with Apple Contacts
   * Wrapper around syncFromApple for IPC handler consistency
   */
  async syncContacts(params: SyncOptions): Promise<ServiceResult<SyncResult>> {
    logger.info('Syncing contacts with Apple Contacts', { params });
    const result = await this.syncFromApple(params);
    this.invalidateStatusCache();
    return result;
  }

  async syncFromApple(
    options: SyncOptions = {}
  ): Promise<ServiceResult<SyncResult>> {
    // Story 62.4 (AC4): the mac_contacts consent gate covers Apple-touching
    // write/sync entrypoints (importContacts/syncContacts and
    // AppleContactsConnector.fetchData all funnel through here). Status
    // snapshot metadata stays reachable so 62.6 can paint "connected +
    // blocked"; the live `bridge.list()` preview is gated in buildStatus.
    const decision = await this.checkMacContactsConsent();
    if (decision !== 'allow') {
      return writeBack.consentRefusal(decision);
    }
    return importSync.syncFromApple(this.importSyncDeps, options);
  }

  async mapAppleContact(
    appleContact: AppleContact
  ): Promise<ServiceResult<Entity>> {
    return importSync.mapAppleContact(this.importSyncDeps, appleContact);
  }

  /**
   * Get all sync states using repository
   * ARCHITECTURE: Uses AppleSyncStateRepository for abstraction
   */
  async getSyncStates(filter?: {
    status?: string;
    direction?: string;
  }): Promise<ServiceResult<SyncState[]>> {
    return syncState.getSyncStates(this.syncStateDeps, filter);
  }

  /** Reset all Apple Contacts imports: soft-deletes entities, orphan companies, and clears sync states. */
  async resetAllImports(): Promise<
    ServiceResult<{
      count: number;
      deleted_contacts: number;
      deleted_sync_states: number;
      deleted_orphan_companies: number;
    }>
  > {
    return syncState.resetAllImports(this.syncStateDeps);
  }

  /**
   * Delete sync state using repository
   * ARCHITECTURE: Uses AppleSyncStateRepository for abstraction
   */
  async deleteSyncState(syncStateId: string): Promise<ServiceResult<void>> {
    return syncState.deleteSyncState(this.syncStateDeps, syncStateId);
  }

  /**
   * Generate unique ID
   */
  private generateId(): string {
    return globalThis.crypto.randomUUID();
  }

  // ============================================================
  // PERFORMANCE MONITORING (delegated to AppleContactsPerformance)
  // ============================================================

  async analyzeQueryPlan(
    query: string,
    params: unknown[] = []
  ): Promise<ServiceResult<unknown[]>> {
    return perf.analyzeQueryPlan(this.executeQuery.bind(this), query, params);
  }

  async getDatabaseStats() {
    return perf.getDatabaseStats(
      this.executeQuery.bind(this),
      this.executeQuerySingle.bind(this)
    );
  }

  async benchmarkQuery(
    queryName: string,
    query: string,
    params: unknown[] = [],
    iterations: number = 10
  ) {
    return perf.benchmarkQuery(
      this.executeQuery.bind(this),
      queryName,
      query,
      params,
      iterations
    );
  }

  async runPerformanceAnalysis() {
    return perf.runPerformanceAnalysis(
      this.executeQuery.bind(this),
      this.executeQuerySingle.bind(this)
    );
  }

  // ============================================================
  // DEPS GETTERS (for extracted modules)
  // ============================================================

  private get statusDeps(): status.StatusOperationsDeps {
    return {
      settingsService: this.settingsService,
      isMacOS: () => this.isMacOS(),
      getLastSyncCompletedAt: () =>
        this.cursorStore.loadLastCompletedAt(APPLE_SOURCE_CONNECTOR),
      // Story 62.4 FR7: snapshot stays reachable; live list() must not.
      mayReadAddressBook: async () =>
        (await this.checkMacContactsConsent()) === 'allow',
    };
  }

  private get syncStateDeps(): syncState.SyncStateOperationsDeps {
    return {
      entityService: this.entityService,
      relationshipService: this.relationshipService,
      transactionManager: this.transactionManager,
      syncStateRepo: this.syncStateRepo,
      settingsService: this.settingsService,
      // Story 53.6 Patch F (AC6): reset/disconnect must ALSO clear the
      // engine's own state, or post-cutover sync_status/token/ident-map/
      // apple contact_source_records survive a "reset" and resurrect/mis-key
      // the next engine run.
      syncStatusRepo: this.syncStatusRepo,
      sourceRecordRepo: this.sourceRecordRepo,
      cursorStore: this.cursorStore,
      identMapStore: new AppleIdentMapStore(this.settingsAsTokenPort()),
      // Story 53.7 Task 7.1: getSyncStates()'s truthful readout consults
      // sync_conflicts to mark a row 'conflict' -- same source getSyncHealth's
      // pending_conflicts uses.
      syncConflictRepo: this.syncConflictRepo,
    };
  }

  private get companyHandlerDeps(): companyHandler.CompanyHandlerDeps {
    return {
      entityService: this.entityService,
      relationshipService: this.relationshipService,
      searchService: this.searchService,
    };
  }

  private get importSyncDeps(): importSync.ImportSyncDeps {
    return {
      entityService: this.entityService,
      relationshipService: this.relationshipService,
      searchService: this.searchService,
      transactionManager: this.transactionManager,
      activityRegistryService: this.activityRegistryService,
      executeQuery: this.executeQuery.bind(this),
      isMacOS: () => this.isMacOS(),
      generateId: () => this.generateId(),
      macRecordToAppleContact: (record) =>
        formatConversion.macRecordToAppleContact(record),
      getSyncStateByAppleId: (appleId) =>
        syncState.getSyncStateByAppleId(this.syncStateDeps, appleId),
      saveSyncState: (state) =>
        syncState.saveSyncState(this.syncStateDeps, state),
      getSyncStates: (filter) => this.getSyncStates(filter),
      sourceRecordRepo: this.sourceRecordRepo,
    };
  }

  // ============================================================
  // WRITE-BACK OPERATIONS (delegated to AppleContactsWriteBack)
  // ============================================================

  private get writeBackDeps(): writeBack.WriteBackDeps {
    return {
      entityService: this.entityService,
      syncStateRepo: this.syncStateRepo,
      sourceRecordRepo: this.sourceRecordRepo,
      writeBackRepo: this.writeBackRepo!,
      connector: this.syncConnector ?? null,
      // Gap 1: re-consult the engine's open `sync_conflicts` before writing.
      conflictRepo: this.syncConflictRepo,
      // Gap 2: main-process consent re-check, mirroring the IPC handler gate.
      isWriteBackEnabled: () => this.isWriteBackEnabled(),
      // Story 62.4: the mac_contacts consent gate, consulted at call time.
      checkMacContactsConsent: () => this.checkMacContactsConsent(),
      isMacOS: () => this.isMacOS(),
      // Story 53.7 Task 7.0: the real hydration port -- the composition site
      // for WriteBackDeps -- so computeContactMethodsDiff (AC2) actually
      // diffs/pushes emails+phones in production instead of silently no-op'ing
      // (the pre-Task-7.0 default of an unwired `undefined` port).
      contactHydration: this.contactHydrationService,
    };
  }

  /**
   * Consent gate (`macContacts.writeBackEnabled`) re-checked inside the
   * main-process service — the same setting the IPC handler consults — so a
   * direct service call cannot perform a live macOS write without consent.
   */
  private async isWriteBackEnabled(): Promise<boolean> {
    const result = await this.settingsService?.getSetting(
      'macContacts.writeBackEnabled'
    );
    return result?.success === true && result?.data === true;
  }

  /**
   * Story 62.4: the `mac_contacts` consent gate, enforced in the MAIN process
   * at CALL time (never cached), so a revocation via
   * `kg:privacy:revokeConsent` — or the Story 62.1 backfill sealing an
   * already-running session — takes effect on the very next Apple-touching
   * operation. Policy and the two reads live in `appleConsentGate.ts`: an
   * ABSENT record now refuses when the store is sealed, and an UNREADABLE
   * store refuses with a distinct `CONSENT_UNAVAILABLE`.
   *
   * An unwired port is a WIRING bug, not evidence that the store is unsealed:
   * mapping it to "allow" would be the very fail-open this gate closes, so
   * both missing ports resolve to `CONSENT_UNAVAILABLE` here — before the
   * gate is consulted, which keeps `evaluateMacContactsConsent`'s parameters
   * non-optional for every caller.
   *
   * Public so the plugin composition root (engine sync runs) can consult the
   * same gate as the write-back and import paths.
   */
  async checkMacContactsConsent(): Promise<ConsentDecision> {
    const consentService = this.consentService;
    const settingsService = this.settingsService;
    if (!consentService || !settingsService) {
      logger.warn(
        'mac_contacts consent gate refused: consent/settings port not wired',
        {
          has_consent_service: Boolean(consentService),
          has_settings_service: Boolean(settingsService),
        }
      );
      return CONSENT_UNAVAILABLE_CODE;
    }
    return evaluateMacContactsConsent(consentService, () =>
      readConsentSeal(settingsService)
    );
  }

  async syncContactToApple(
    contactId: string
  ): Promise<ServiceResult<{ synced_fields: string[] }>> {
    return writeBack.syncContactToApple(this.writeBackDeps, contactId);
  }

  async processWriteBackQueue(options?: { batch_size?: number }) {
    if (!this.writeBackRepo) {
      return {
        success: false as const,
        error: 'WriteBackQueueRepository not configured',
      };
    }
    return writeBack.processWriteBackQueue(this.writeBackDeps, options);
  }

  async getWriteBackQueueStats(): Promise<ServiceResult<WriteBackQueueStats>> {
    if (!this.writeBackRepo) {
      return {
        success: false,
        error: 'WriteBackQueueRepository not configured',
      };
    }
    return writeBack.getWriteBackQueueStats(this.writeBackRepo);
  }

  // ============================================================
  // SYNC-HEALTH READOUT (Story 53.6, AC4 — seed of UX-DR5)
  // ============================================================

  /**
   * Minimal per-connector sync-health readout: last sync (display-only —
   * never fed back into a sync decision), token state, and the open
   * `sync_conflicts` count (Story 53.2's `SyncConflictRepository`, reused
   * — no new conflict plumbing). `token_state` is 'present' once the
   * engine connector has persisted a cursor, else 'resync-pending' (the
   * next run will be a full resync — this store cannot distinguish
   * "never synced" from "cleared after an expired-token resync", both of
   * which correctly resolve to the same next action).
   *
   * Story 53.6 Patch J (health honesty): `last_sync` is now the
   * `SyncCursorStore`'s own "last fully successful run" completion
   * marker (Story 54.0 AC8: source-scoped `sync_cursors`, replacing the old
   * `AppleSyncTokenStore` settings key), NOT `MAX(sync_status.updated_at)`
   * — that column is stamped by
   * the cutover MIGRATION itself (and by every base-snapshot write), so
   * before any real engine run it wrongly reported "just synced" for a
   * connector that has never actually run.
   */
  async getSyncHealth(): Promise<ServiceResult<AppleSyncHealth>> {
    return getAppleSyncHealth({
      loadToken: () => this.cursorStore.load(APPLE_SOURCE_CONNECTOR),
      loadLastSyncCompletedAt: () =>
        this.cursorStore.loadLastCompletedAt(APPLE_SOURCE_CONNECTOR),
      countOpenConflicts: () =>
        this.syncConflictRepo.listOpen({ source: 'apple' }).length,
      countQuarantined: () => this.syncStatusRepo.countQuarantined('apple'),
    });
  }

  /**
   * Un-quarantine poison item(s) so the next engine run retries them (Story
   * 53.7 Task 5.4). Clears `sync_status.quarantined_at`/`failure_count` via
   * `SyncStatusRepository.clearQuarantine()` -- the SAME reset the engine's
   * own success path uses (`resetFailure`) -- for one `ident`, or every
   * currently-quarantined ident when none is given. This only lifts the
   * quarantine flag; it does not itself trigger a sync run (the next poll /
   * watch / manual sync picks the un-quarantined ident back up).
   *
   * Review P3(a): clearing quarantine alone cannot recover a REMOTE-origin
   * dropped delta -- the connector's cursor already advanced past the failed
   * remote event when the item was quarantined, so a plain incremental run
   * would never re-see it. When anything was actually cleared, ALSO clear
   * the persisted `SyncCursorStore` cursor so the NEXT engine run takes
   * the proven empty-token -> full-resync path (AC5 semantics,
   * `composeAppleSyncEngine`'s `ensureCutoverForcesFreshResync` companion
   * behaviour) and re-delivers every remote record, including the one that
   * triggered quarantine. Skipped when nothing was actually quarantined
   * (`cleared === 0`) -- a no-op retry must not force an unrelated resync.
   *
   * Review P3(b): `cleared` is now the REAL count of rows the UPDATE
   * touched (`SyncStatusRepository.clearQuarantine`'s return value), not
   * `targets.length` -- passing an `ident` that was never quarantined
   * previously reported `cleared: 1` even though nothing changed.
   */
  async retryQuarantined(
    ident?: string
  ): Promise<ServiceResult<{ cleared: number }>> {
    try {
      const targets = ident
        ? [ident]
        : [...this.syncStatusRepo.getQuarantined('apple')];
      let cleared = 0;
      for (const target of targets) {
        cleared += this.syncStatusRepo.clearQuarantine('apple', target);
      }
      if (cleared > 0) {
        this.cursorStore.clear(APPLE_SOURCE_CONNECTOR);
      }
      return { success: true, data: { cleared } };
    } catch (error) {
      logger.error('Failed to retry quarantined Apple sync item(s)', {
        error: error instanceof Error ? error.message : 'Unknown error',
        ident,
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Open Apple `sync_conflicts` (Story 53.2's `SyncConflictRepository`),
   * for the conflict-review UI. Story 53.6 Patch G (AC4/AC6): the health
   * readout counts these same `sync_conflicts` rows, but
   * `macContacts:getConflicts` previously read `apple_sync_state` rows with
   * `status = 'conflict'` — a status only the deleted
   * `MacContactsChangeDetector` ever wrote, so the review list was always
   * empty while the readout showed a non-zero count. Re-pointed to the same
   * source of truth the readout uses.
   */
  async getOpenSyncConflicts(): Promise<ServiceResult<SyncConflict[]>> {
    try {
      const conflicts = this.syncConflictRepo.listOpen({ source: 'apple' });
      return { success: true, data: conflicts };
    } catch (error) {
      logger.error('Failed to load open Apple sync conflicts', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /** Narrow settings port for `AppleSyncTokenStore` — degrades to "no
   * token" when settingsService hasn't been injected (never throws). */
  private settingsAsTokenPort(): AppleSyncTokenSettingsPort {
    const settings = this.settingsService;
    if (!settings) {
      return {
        getSetting: async () => ({ success: false }),
        setSetting: async () => ({ success: false }),
      };
    }
    return settings as unknown as AppleSyncTokenSettingsPort;
  }
}
