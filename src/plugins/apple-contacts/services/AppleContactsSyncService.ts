// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/* eslint-disable max-lines -- Service facade delegates to extracted modules; length comes from delegate wiring */
/**
 * Apple Contacts Sync Service for Knowledge Graph
 * Handles bidirectional sync with macOS Contacts app
 * Follows privacy-first, agent-driven architecture
 *
 * SECURITY: All user input is validated with Zod schemas
 * SECURITY: Platform detection uses injectable interface for testing
 */

import { DatabaseService as BaseServiceDB } from '../../../services/BaseService';
import type { ServiceResult } from '../../../types/services';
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

// Types re-exported for backward compatibility
export type {
  AppleContact,
  ConflictResolution,
} from '../types/AppleContactsSyncService.types';
import type { AppleContact } from '../types/AppleContactsSyncService.types';

export class AppleContactsSyncService extends BaseServiceDB {
  private entityService: EntityService;
  private relationshipService: RelationshipService;
  private searchService: SearchService;
  private transactionManager: TransactionManager;
  private platformChecker: IPlatformChecker;
  private syncStateRepo: AppleSyncStateRepository;
  private activityRegistryService?: ActivityRegistryService;
  private settingsService?: SettingsService;
  private writeBackRepo?: WriteBackQueueRepository;
  private wireRelationsCallback?: (args: {
    entityId: string;
    fields: Record<string, string | undefined>;
    source: string;
  }) => Promise<void>;
  protected initialized: boolean = false;

  /** Cached status snapshot — invalidated after permission/import changes */
  private cachedStatus:
    | Awaited<ReturnType<typeof this.getStatus>>['data']
    | null = null;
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

  /** Story 48.2: Set callback for structural relation wiring on imported contacts. */
  setWireRelationsCallback(
    cb: (args: {
      entityId: string;
      fields: Record<string, string | undefined>;
      source: string;
    }) => Promise<void>
  ): void {
    this.wireRelationsCallback = cb;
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
      const wasConnected = await this.getConnectionFlag();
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

  /** Persist that the user has connected Apple Contacts */
  private async saveConnectionFlag(): Promise<void> {
    if (!this.settingsService) return;
    try {
      await this.settingsService.setSetting({
        key: 'macContacts.connected',
        value: true,
        category: 'integrations',
      });
    } catch (error) {
      logger.warn('saveConnectionFlag failed (non-fatal)', {
        error: (error as Error).message,
      });
    }
  }

  /** Clear the user-level connection flag (app-level disconnect). */
  private async clearConnectionFlag(): Promise<void> {
    if (!this.settingsService) return;
    try {
      await this.settingsService.setSetting({
        key: 'macContacts.connected',
        value: false,
        category: 'integrations',
      });
    } catch (error) {
      logger.warn('clearConnectionFlag failed (non-fatal)', {
        error: (error as Error).message,
      });
    }
  }

  /** Check if the user previously connected Apple Contacts */
  private async getConnectionFlag(): Promise<boolean> {
    if (!this.settingsService) return false;
    try {
      const result = await this.settingsService.getSetting(
        'macContacts.connected'
      );
      return result.success && result.data === true;
    } catch {
      return false;
    }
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
  async getStatus(): Promise<
    ServiceResult<{
      connected: boolean;
      available: boolean;
      permission?: 'notDetermined' | 'restricted' | 'denied' | 'authorized';
      canRequest?: boolean;
      lastSync?: string;
      contactCount?: number;
      sampleNames?: string[];
      reason?: string;
    }>
  > {
    await this.ensureInitialized();
    // Await any in-flight bridge warm-up before reading status the first time
    if (this.bridgeReadyPromise) {
      await this.bridgeReadyPromise;
    }

    if (!this.isMacOS()) {
      return {
        success: true,
        data: {
          connected: false,
          available: false,
          reason: 'Not running on macOS',
        },
      };
    }

    // Return cached status if available — callers that need fresh data
    // (e.g. after import) should call invalidateStatusCache() first.
    if (this.cachedStatus !== null) {
      return { success: true, data: this.cachedStatus };
    }

    try {
      const bridge = MacContactsBridge.getInstance();
      const status = await bridge.getStatus();
      const isAuthorized = status.authorized;
      // App-level connection: requires BOTH macOS TCC authorization AND an
      // explicit user connect. Disconnect() clears the flag so a user who
      // disconnects stays disconnected even though TCC remains granted at OS level.
      const hasConnectionFlag = await this.getConnectionFlag();
      const isConnected = isAuthorized && hasConnectionFlag;

      const { contactCount, sampleNames } = isConnected
        ? await this.fetchContactPreview(bridge)
        : {};
      const lastSync = isConnected ? await this.fetchLastSync() : undefined;

      this.cachedStatus = {
        connected: isConnected,
        available: status.supported,
        permission:
          status.permission ?? (isAuthorized ? 'authorized' : 'notDetermined'),
        canRequest:
          status.permission !== 'denied' &&
          status.permission !== 'restricted' &&
          !isConnected,
        lastSync,
        contactCount,
        sampleNames,
      };

      return { success: true, data: this.cachedStatus };
    } catch (error) {
      logger.error('Failed to get Apple Contacts status:', {
        error: error as Error,
      });
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  private async fetchContactPreview(
    bridge: MacContactsBridge
  ): Promise<{ contactCount?: number; sampleNames?: string[] }> {
    try {
      const macContacts = await bridge.list();
      return {
        contactCount: macContacts.length,
        sampleNames: macContacts
          .slice(0, 3)
          .map((c) => [c.first_name, c.last_name].filter(Boolean).join(' '))
          .filter((name) => name.length > 0),
      };
    } catch {
      return {};
    }
  }

  private async fetchLastSync(): Promise<string | undefined> {
    const syncStatesResult = await this.getSyncStates();
    if (!syncStatesResult.success || !syncStatesResult.data?.length) {
      return undefined;
    }
    const mostRecent = syncStatesResult.data.reduce((latest, current) => {
      const cur = current.last_synced
        ? new Date(current.last_synced)
        : new Date(0);
      const lat = latest.last_synced
        ? new Date(latest.last_synced)
        : new Date(0);
      return cur > lat ? current : latest;
    });
    return mostRecent.last_synced
      ? new Date(mostRecent.last_synced).toISOString()
      : undefined;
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

    if (!this.isMacOS()) {
      return {
        success: false,
        error: 'Not running on macOS',
      };
    }

    try {
      // Use Swift MacContactsBridge to get actual permission status
      const bridge = MacContactsBridge.getInstance();
      const status = await bridge.getStatus();

      logger.debug('Apple Contacts permission status:', status);

      return {
        success: true,
        data: {
          status:
            status.permission ??
            (status.authorized ? 'authorized' : 'notDetermined'),
          canRequest:
            status.permission !== 'denied' &&
            status.permission !== 'restricted' &&
            !status.authorized,
        },
      };
    } catch (error) {
      logger.error('Failed to get permission status:', {
        error: error as Error,
      });
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  /**
   * Disconnect Apple Contacts at the app level.
   *
   * macOS TCC permission cannot be revoked programmatically (the user must do
   * that in System Settings → Privacy & Security → Contacts). What we *can*
   * do is clear our app-level connection flag so getStatus() reports
   * `connected: false` until the user explicitly reconnects.
   */
  async disconnect(): Promise<ServiceResult<void>> {
    try {
      await this.clearConnectionFlag();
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
    logger.info('[Service] requestPermission called');

    if (!this.isMacOS()) {
      logger.error('[Service] Not running on macOS', {
        platform: process.platform,
      });
      return {
        success: false,
        error: 'Not running on macOS',
      };
    }

    try {
      logger.info('[Service] Requesting permission via Swift bridge...');

      // Use Swift MacContactsBridge to request OS-level permission
      const bridge = MacContactsBridge.getInstance();
      const status = await bridge.enable();

      // If the helper couldn't start, propagate as failure so the renderer's
      // toast and permission modal show a consistent error state instead of
      // "success with denied permission" (the pre-fix UX bug).
      if (status.error) {
        logger.error('[Service] Bridge returned error during enable:', {
          error: status.error,
          supported: status.supported,
        });
        return {
          success: false,
          error: status.error,
        };
      }

      const granted = status.authorized;

      logger.info('[Service] Bridge returned permission result:', {
        granted,
        supported: status.supported,
        connected: status.connected,
      });

      // Persist connection flag so we auto-reconnect on next startup
      if (granted) {
        await this.saveConnectionFlag();
      }

      // Permission state changed — refresh status on next call
      this.invalidateStatusCache();

      return {
        success: true,
        data: { granted },
      };
    } catch (error) {
      logger.error('[Service] Failed to request permission:', {
        error: error as Error,
        message: (error as Error).message,
        stack: (error as Error).stack,
      });
      return {
        success: false,
        error: (error as Error).message,
      };
    }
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
   * Get sync state by Apple identifier using repository
   * ARCHITECTURE: Uses AppleSyncStateRepository for abstraction
   */
  private async getSyncStateByAppleId(
    appleId: string
  ): Promise<SyncState | null> {
    try {
      return await this.syncStateRepo.findByAppleId(appleId);
    } catch (error) {
      logger.error('Get sync state error:', error as Error);
      return null;
    }
  }

  /**
   * Save sync state using repository
   * ARCHITECTURE: Uses AppleSyncStateRepository for abstraction
   * See: /docs/architecture-decisions/ADR-003-apple-sync-state-storage.md
   */
  private async saveSyncState(state: SyncState): Promise<void> {
    await this.syncStateRepo.save(state);
  }

  /**
   * Get all sync states using repository
   * ARCHITECTURE: Uses AppleSyncStateRepository for abstraction
   */
  async getSyncStates(filter?: {
    status?: string;
    direction?: string;
  }): Promise<ServiceResult<SyncState[]>> {
    try {
      const filterTyped = filter as {
        status?: 'pending' | 'synced' | 'conflict' | 'error';
        direction?: 'to_apple' | 'from_apple' | 'bidirectional';
      };

      const states = await this.syncStateRepo.findAll(filterTyped);

      return {
        success: true,
        data: states,
      };
    } catch (error) {
      logger.error('Get sync states error:', error as Error);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  /**
   * Collect company IDs linked to contacts via works_at relations.
   * Delegates to RelationshipService so the chunked-IN query stays inside
   * the repository layer instead of bypassing it with raw SQL.
   */
  private async collectLinkedCompanyIds(
    contactIds: string[]
  ): Promise<Set<string>> {
    const result = await this.relationshipService.findToEntityIdsByFromIds(
      contactIds,
      'works_at'
    );
    return new Set(result.success && result.data ? result.data : []);
  }

  /**
   * Find and delete orphan companies with no active works_at relations.
   * Delegates to RelationshipService for the orphan-detection query so the
   * chunked-IN logic lives in the repository layer.
   */
  private async deleteOrphanCompanies(
    companyIds: Set<string>
  ): Promise<number> {
    if (companyIds.size === 0) return 0;
    const orphanResult = await this.relationshipService.findOrphanedEntityIds(
      [...companyIds],
      'works_at'
    );
    const orphanIds =
      orphanResult.success && orphanResult.data ? orphanResult.data : [];

    let count = 0;
    for (const id of orphanIds) {
      const r = await this.entityService.deleteEntity(id).catch(() => null);
      if (r?.success) count++;
    }
    return count;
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
    try {
      return await this.transactionManager.withTransaction(async () => {
        const contactIds = await this.syncStateRepo.deleteAll();
        const companyIds =
          contactIds.length > 0
            ? await this.collectLinkedCompanyIds(contactIds)
            : new Set<string>();

        // Soft-delete contact entities (cascades relations)
        let deleted_contacts = 0;
        for (const id of contactIds) {
          const r = await this.entityService.deleteEntity(id).catch(() => null);
          if (r?.success) deleted_contacts++;
        }

        const deleted_orphan_companies =
          companyIds.size > 0
            ? await this.deleteOrphanCompanies(companyIds)
            : 0;

        // Clear import-related settings
        if (this.settingsService) {
          const clear = (key: string) =>
            this.settingsService!.setSetting({
              key,
              value: null,
              category: 'integrations',
            });
          await Promise.allSettled([
            clear('macContacts.lastImportAt'),
            clear('macContacts.lastImportStats'),
          ]);
        }
        const count = deleted_contacts + deleted_orphan_companies;
        logger.info('Apple Contacts import reset', {
          deleted_contacts,
          deleted_orphan_companies,
          sync_states: contactIds.length,
          count,
        });
        return {
          success: true as const,
          data: {
            count,
            deleted_contacts,
            deleted_sync_states: contactIds.length,
            deleted_orphan_companies,
          },
        };
      });
    } catch (error) {
      logger.error('Failed to reset Apple Contacts imports:', {
        error: error as Error,
      });
      return { success: false, error: (error as Error).message };
    }
  }

  /**
   * Delete sync state using repository
   * ARCHITECTURE: Uses AppleSyncStateRepository for abstraction
   */
  async deleteSyncState(syncStateId: string): Promise<ServiceResult<void>> {
    try {
      await this.syncStateRepo.delete(syncStateId);

      return { success: true };
    } catch (error) {
      logger.error('Delete sync state error:', error as Error);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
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
      getSyncStateByAppleId: (appleId) => this.getSyncStateByAppleId(appleId),
      saveSyncState: (state) => this.saveSyncState(state),
      getContactMethods: (contactId) =>
        contactMethodSync.getContactMethods(
          this.contactMethodSyncDeps,
          contactId
        ),
      getSyncStates: (filter) => this.getSyncStates(filter),
      wireRelations: this.wireRelationsCallback,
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
