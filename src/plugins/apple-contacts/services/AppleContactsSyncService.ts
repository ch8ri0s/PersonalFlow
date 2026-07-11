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
import * as perf from './AppleContactsPerformance';
import * as writeBack from './AppleContactsWriteBack';
import * as contactMethodSync from './AppleContactsContactMethodSync';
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
  private activityRegistryService?: ActivityRegistryService;
  private settingsService?: SettingsService;
  private writeBackRepo?: WriteBackQueueRepository;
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
    platformChecker?: IPlatformChecker // Optional for dependency injection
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

  /** Attempt to enable bridge with exponential backoff retries */
  private async enableBridgeWithRetry(): Promise<void> {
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
      return { success: true, data: this.cachedStatus };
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
    return importSync.syncFromApple(this.importSyncDeps, options);
  }

  async syncToApple(contactId: string): Promise<ServiceResult<SyncState>> {
    return importSync.syncToApple(this.importSyncDeps, contactId);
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
      getSyncStates: () => this.getSyncStates(),
    };
  }

  private get syncStateDeps(): syncState.SyncStateOperationsDeps {
    return {
      entityService: this.entityService,
      relationshipService: this.relationshipService,
      transactionManager: this.transactionManager,
      syncStateRepo: this.syncStateRepo,
      settingsService: this.settingsService,
    };
  }

  private get contactMethodSyncDeps(): contactMethodSync.ContactMethodSyncDeps {
    return {
      entityService: this.entityService,
      relationshipService: this.relationshipService,
      executeQuery: this.executeQuery.bind(this),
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
      getContactMethods: (contactId) =>
        contactMethodSync.getContactMethods(
          this.contactMethodSyncDeps,
          contactId
        ),
      getSyncStates: (filter) => this.getSyncStates(filter),
    };
  }

  // ============================================================
  // WRITE-BACK OPERATIONS (delegated to AppleContactsWriteBack)
  // ============================================================

  private get writeBackDeps(): writeBack.WriteBackDeps {
    return {
      entityService: this.entityService,
      syncStateRepo: this.syncStateRepo,
      writeBackRepo: this.writeBackRepo!,
      isMacOS: () => this.isMacOS(),
    };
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
}
