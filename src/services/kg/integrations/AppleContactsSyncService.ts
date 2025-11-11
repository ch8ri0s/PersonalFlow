/**
 * Apple Contacts Sync Service for Knowledge Graph
 * Handles bidirectional sync with macOS Contacts app
 * Follows privacy-first, agent-driven architecture
 *
 * SECURITY: All user input is validated with Zod schemas
 * SECURITY: Platform detection uses injectable interface for testing
 */

import { DatabaseService as BaseServiceDB } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import type { Entity, EntityService } from '../EntityService.types';
import type { Relation, RelationType, RelationshipService } from '../RelationshipService.types';
import type { SearchService } from '../SearchService.types';
import { TransactionManager } from '../TransactionManager';
import { logger } from '../../../utils/logger';
import type { IPlatformChecker } from '../../../utils/PlatformChecker';
import { PlatformChecker } from '../../../utils/PlatformChecker';
import { AppleSyncStateRepository } from '../../../repositories/AppleSyncStateRepository';
import type { SyncState, SyncOptions, SyncResult } from '../../../types/sync';
import { getMacContactsBridge } from '../../../electron/native/MacContactsBridge';
import { AppleContactsConflictResolver } from './AppleContactsConflictResolver';
import { AppleContactsMapper } from './AppleContactsMapper';
import { AppleContactsBatchSync } from './AppleContactsBatchSync';
import type { DeduplicationService } from '../workflows/deduplication/DeduplicationService';

/**
 * All Zod validation schemas are now centralized in /src/validation/sync-schemas.ts
 * All types are centralized in /src/types/sync.ts
 */

// Apple Contacts Sync Types
export interface AppleContact {
  identifier: string;
  givenName?: string;
  familyName?: string;
  middleName?: string;
  organizationName?: string;
  jobTitle?: string;
  departmentName?: string;
  emailAddresses?: Array<{
    label: string;
    value: string;
  }>;
  phoneNumbers?: Array<{
    label: string;
    value: string;
  }>;
  postalAddresses?: Array<{
    label: string;
    street?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    country?: string;
  }>;
  urlAddresses?: Array<{
    label: string;
    value: string;
  }>;
  birthday?: Date;
  note?: string;
  imageData?: Buffer;
  creationDate?: Date;
  modificationDate?: Date;
}

/**
 * Types are now imported from /src/types/sync.ts
 * - SyncState
 * - SyncOptions
 * - SyncResult
 * - ConflictData
 * - SyncMetadata
 */

export interface ConflictResolution {
  sync_state_id: string;
  resolution: 'keep_local' | 'keep_apple' | 'merge';
  merged_data?: any;
}

export class AppleContactsSyncService extends BaseServiceDB {
  private entityService: EntityService;
  private relationshipService: RelationshipService;
  private searchService: SearchService;
  private transactionManager: TransactionManager;
  private platformChecker: IPlatformChecker;
  private syncStateRepo: AppleSyncStateRepository;
  private conflictResolver: AppleContactsConflictResolver;
  private mapper: AppleContactsMapper;
  private batchSync: AppleContactsBatchSync;
  protected initialized: boolean = false;

  constructor(
    db: DatabaseService,
    entityService: EntityService,
    relationshipService: RelationshipService,
    searchService: SearchService,
    transactionManager: TransactionManager,
    deduplicationService?: DeduplicationService | null,  // Optional for deduplication
    platformChecker?: IPlatformChecker  // Optional for dependency injection
  ) {
    super('AppleContactsSyncService', db);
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
    // Conflict resolver for bidirectional sync
    this.conflictResolver = new AppleContactsConflictResolver(
      entityService,
      this.syncStateRepo
    );
    // Data mapper for bidirectional transformation with deduplication support
    this.mapper = new AppleContactsMapper(
      db,
      entityService,
      relationshipService,
      transactionManager,
      this.syncStateRepo,
      deduplicationService || null,  // Pass dedup service to mapper
      this.generateId.bind(this)
    );
    // Batch operations optimizer
    this.batchSync = new AppleContactsBatchSync(db);
  }

  protected async initializeService(): Promise<void> {
    // Service initialized - sync state stored as Knowledge Graph entities
    this.initialized = true;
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
    return getMacContactsBridge();
  }

  /**
   * Get Apple Contacts integration status
   * Required by IPC handlers for UI status display
   */
  async getStatus(): Promise<ServiceResult<{
    connected: boolean;
    available: boolean;
    permission?: 'notDetermined' | 'restricted' | 'denied' | 'authorized';
    canRequest?: boolean;
    lastSync?: string;
    reason?: string;
  }>> {
    if (!this.isMacOS()) {
      return {
        success: true,
        data: {
          connected: false,
          available: false,
          reason: 'Not running on macOS'
        }
      };
    }

    try {
      // Check actual permission status using bridge
      const bridge = getMacContactsBridge();
      const permissionStatus = await bridge.getPermissionStatus();

      const isAuthorized = permissionStatus.status === 'authorized';

      // Get the most recent sync state to determine lastSync timestamp
      let lastSync: string | undefined;
      if (isAuthorized) {
        const syncStatesResult = await this.getSyncStates();
        if (syncStatesResult.success && syncStatesResult.data && syncStatesResult.data.length > 0) {
          // Find the most recent sync
          const mostRecent = syncStatesResult.data.reduce((latest, current) => {
            const currentDate = current.last_synced ? new Date(current.last_synced) : new Date(0);
            const latestDate = latest.last_synced ? new Date(latest.last_synced) : new Date(0);
            return currentDate > latestDate ? current : latest;
          });

          if (mostRecent.last_synced) {
            lastSync = new Date(mostRecent.last_synced).toISOString();
          }
        }

        // If no sync states exist yet, use current time as connection time
        if (!lastSync) {
          lastSync = new Date().toISOString();
        }
      }

      return {
        success: true,
        data: {
          connected: isAuthorized,
          available: true,
          permission: permissionStatus.status,
          canRequest: permissionStatus.canRequest,
          lastSync
        }
      };
    } catch (error) {
      logger.error('Failed to get Apple Contacts status:', { error: error as Error });
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Get permission status from macOS
   * Required by IPC handlers for permission management
   */
  async getPermissionStatus(): Promise<ServiceResult<{
    status: 'authorized' | 'denied' | 'notDetermined' | 'restricted';
    canRequest: boolean;
  }>> {
    if (!this.isMacOS()) {
      return {
        success: false,
        error: 'Not running on macOS'
      };
    }

    try {
      // Use MacContactsBridge to get actual permission status
      const bridge = getMacContactsBridge();
      const permissionStatus = await bridge.getPermissionStatus();

      logger.debug('Apple Contacts permission status:', permissionStatus);

      return {
        success: true,
        data: {
          status: permissionStatus.status,
          canRequest: permissionStatus.canRequest
        }
      };
    } catch (error) {
      logger.error('Failed to get permission status:', { error: error as Error });
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Request permission to access macOS Contacts
   * Required by IPC handlers for permission flow
   */
  async requestPermission(): Promise<ServiceResult<{ granted: boolean }>> {
    logger.info('[Service] requestPermission called');

    if (!this.isMacOS()) {
      logger.error('[Service] Not running on macOS', { platform: process.platform });
      return {
        success: false,
        error: 'Not running on macOS'
      };
    }

    try {
      logger.info('[Service] Initializing MacContactsBridge...');

      // Use MacContactsBridge to request OS-level permission
      const bridge = getMacContactsBridge();
      logger.info('[Service] Bridge initialized, calling bridge.requestPermission()...');

      const granted = await bridge.requestPermission();

      logger.info('[Service] Bridge returned permission result:', {
        granted,
        type: typeof granted,
        isBoolean: typeof granted === 'boolean'
      });

      const result = {
        success: true,
        data: { granted }
      };

      logger.info('[Service] Returning ServiceResult:', {
        success: result.success,
        hasData: !!result.data,
        grantedValue: result.data.granted,
        fullResult: JSON.stringify(result)
      });

      return result;
    } catch (error) {
      logger.error('[Service] Failed to request permission:', {
        error: error as Error,
        message: (error as Error).message,
        stack: (error as Error).stack
      });
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Comprehensive health check for Apple Contacts integration
   * Provides detailed diagnostics about integration status, sync state, and potential issues
   */
  async getHealthCheck(): Promise<ServiceResult<{
    status: 'healthy' | 'degraded' | 'down';
    lastCheck: Date;
    issues: string[];
    metrics: {
      totalSyncStates: number;
      pendingConflicts: number;
      erroredSyncs: number;
      lastSuccessfulSync?: Date;
      syncSuccessRate: number;
    };
    capabilities: {
      canSync: boolean;
      hasPermission: boolean;
      platformSupported: boolean;
    };
  }>> {
    const lastCheck = new Date();
    const issues: string[] = [];
    let status: 'healthy' | 'degraded' | 'down' = 'healthy';

    try {
      // Check platform support
      const platformSupported = this.isMacOS();
      if (!platformSupported) {
        issues.push('Not running on macOS - Apple Contacts not available');
        status = 'down';
      }

      // Check permission status
      let hasPermission = false;
      let canSync = false;

      if (platformSupported) {
        const permissionResult = await this.getPermissionStatus();
        if (permissionResult.success && permissionResult.data) {
          hasPermission = permissionResult.data.status === 'authorized';
          canSync = hasPermission;

          if (!hasPermission) {
            issues.push(`Permission status: ${permissionResult.data.status}`);
            if (status === 'healthy') {
              status = 'degraded';
            }
          }
        } else {
          issues.push('Failed to check permission status');
          status = 'degraded';
        }
      }

      // Get sync state statistics
      const syncStatesResult = await this.getSyncStates();
      const conflictsResult = await this.getSyncStates({ status: 'conflict' });
      const errorsResult = await this.getSyncStates({ status: 'error' });

      const totalSyncStates = syncStatesResult.data?.length || 0;
      const pendingConflicts = conflictsResult.data?.length || 0;
      const erroredSyncs = errorsResult.data?.length || 0;

      // Calculate success rate
      const successful = totalSyncStates - pendingConflicts - erroredSyncs;
      const syncSuccessRate = totalSyncStates > 0
        ? Math.round((successful / totalSyncStates) * 100)
        : 100;

      // Find last successful sync
      let lastSuccessfulSync: Date | undefined;
      if (syncStatesResult.data && syncStatesResult.data.length > 0) {
        const successfulSyncs = syncStatesResult.data.filter(
          (s) => s.sync_status === 'synced'
        );
        if (successfulSyncs.length > 0) {
          const mostRecent = successfulSyncs.reduce((latest, current) =>
            new Date(current.last_synced) > new Date(latest.last_synced) ? current : latest
          );
          lastSuccessfulSync = new Date(mostRecent.last_synced);
        }
      }

      // Check for high conflict rate
      if (totalSyncStates > 0 && pendingConflicts / totalSyncStates > 0.1) {
        issues.push(`High conflict rate: ${pendingConflicts} conflicts out of ${totalSyncStates} syncs`);
        if (status === 'healthy') {
          status = 'degraded';
        }
      }

      // Check for high error rate
      if (totalSyncStates > 0 && erroredSyncs / totalSyncStates > 0.05) {
        issues.push(`High error rate: ${erroredSyncs} errors out of ${totalSyncStates} syncs`);
        if (status === 'healthy') {
          status = 'degraded';
        }
      }

      // Check for stale syncs
      if (lastSuccessfulSync) {
        const daysSinceSync = (Date.now() - lastSuccessfulSync.getTime()) / (1000 * 60 * 60 * 24);
        if (daysSinceSync > 7) {
          issues.push(`Last sync was ${Math.round(daysSinceSync)} days ago`);
          if (status === 'healthy') {
            status = 'degraded';
          }
        }
      }

      if (issues.length === 0) {
        issues.push('All systems operational');
      }

      return {
        success: true,
        data: {
          status,
          lastCheck,
          issues,
          metrics: {
            totalSyncStates,
            pendingConflicts,
            erroredSyncs,
            lastSuccessfulSync,
            syncSuccessRate
          },
          capabilities: {
            canSync,
            hasPermission,
            platformSupported
          }
        }
      };
    } catch (error) {
      logger.error('Health check failed:', error as Error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Import contacts from Apple Contacts
   * Wrapper around syncFromApple for IPC handler consistency
   */
  async importContacts(params: SyncOptions): Promise<ServiceResult<SyncResult>> {
    logger.info('Importing contacts from Apple Contacts', { params });
    return this.syncFromApple({
      ...params,
      direction: 'from_apple',
      create_missing: true
    });
  }

  /**
   * Sync contacts with Apple Contacts
   * Wrapper around syncFromApple for IPC handler consistency
   */
  async syncContacts(params: SyncOptions): Promise<ServiceResult<SyncResult>> {
    logger.info('Syncing contacts with Apple Contacts', { params });
    return this.syncFromApple(params);
  }

  /**
   * Start full sync from Apple Contacts
   */
  async syncFromApple(options: SyncOptions = {}): Promise<ServiceResult<SyncResult>> {
    if (!this.isMacOS()) {
      return {
        success: false,
        error: 'Apple Contacts sync is only available on macOS'
      };
    }

    const startTime = Date.now();
    const {
      batch_size = 50,
      conflict_resolution = 'manual',
      auto_deduplicate = true,
      create_missing = true
    } = options;

    try {
      const result: SyncResult = {
        total_processed: 0,
        created: 0,
        updated: 0,
        conflicts: 0,
        errors: 0,
        sync_states: [],
        processing_time_ms: 0
      };

      // Get bridge instance
      const bridge = getMacContactsBridge();
      if (!bridge) {
        throw new Error('MacContactsBridge not available');
      }

      // Fetch all contacts from Apple
      logger.info('Fetching contacts from Apple Contacts');
      const appleContacts = await bridge.getAllContacts();
      logger.info(`Fetched ${appleContacts.length} contacts from Apple`);

      // Process contacts in batches
      for (let i = 0; i < appleContacts.length; i += batch_size) {
        const batch = appleContacts.slice(i, i + batch_size);

        for (const appleContact of batch) {
          result.total_processed++;

          try {
            // Check if contact already exists
            const existingState = await this.getSyncStateByAppleId(appleContact.identifier);
            const isUpdate = !!existingState;

            // Check for conflicts
            if (isUpdate && conflict_resolution !== 'keep_remote') {
              const hasConflict = await this.conflictResolver.detectConflict(
                appleContact,
                existingState
              );

              if (hasConflict) {
                const resolved = await this.conflictResolver.resolveConflict(
                  existingState,
                  appleContact,
                  conflict_resolution
                );

                if (!resolved) {
                  // Manual resolution needed
                  result.conflicts++;
                  continue;
                } else if (conflict_resolution === 'keep_local') {
                  // Skip update, keep local version
                  continue;
                }
                // keep_remote falls through to update
              }
            }

            // Map and save contact using mapper
            const mapResult = await this.mapper.mapAppleContact(appleContact);

            if (!mapResult.success) {
              result.errors++;
              logger.error(`Failed to map contact ${appleContact.identifier}:`, mapResult.error);
              continue;
            }

            if (isUpdate) {
              result.updated++;
            } else {
              result.created++;
            }

            // Get sync state for this contact
            const syncState = await this.getSyncStateByAppleId(appleContact.identifier);
            if (syncState) {
              result.sync_states.push(syncState);
            }

          } catch (error) {
            result.errors++;
            logger.error(`Error processing contact ${appleContact.identifier}:`, error as Error);
          }
        }
      }

      result.processing_time_ms = Date.now() - startTime;

      logger.info('Apple Contacts sync completed', {
        total: result.total_processed,
        created: result.created,
        updated: result.updated,
        conflicts: result.conflicts,
        errors: result.errors,
        duration: result.processing_time_ms
      });

      return {
        success: true,
        data: result
      };
    } catch (error) {
      logger.error('Apple Contacts sync error:', error as Error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Sync contact to Apple Contacts
   */
  async syncToApple(contactId: string): Promise<ServiceResult<SyncState>> {
    if (!this.isMacOS()) {
      return {
        success: false,
        error: 'Apple Contacts sync is only available on macOS'
      };
    }

    try {
      // Get contact entity
      const contactResult = await this.entityService.getEntity(contactId);
      if (!contactResult.success || !contactResult.data) {
        return {
          success: false,
          error: 'Contact not found'
        };
      }

      const contact = contactResult.data;

      // Get contact methods (emails, phones) using mapper
      const methodsResult = await this.mapper.getContactMethods(contactId);
      if (!methodsResult.success) {
        return {
          success: false,
          error: 'Failed to get contact methods'
        };
      }

      // Convert to Apple Contact format using mapper
      const appleContact = await this.mapper.convertToAppleContact(
        contact,
        methodsResult.data!
      );

      // Get bridge instance
      const bridge = getMacContactsBridge();
      if (!bridge) {
        throw new Error('MacContactsBridge not available');
      }

      // Check if contact already exists in Apple
      const existingState = await this.getSyncStateByAppleId(appleContact.identifier);
      let appleIdentifier: string;

      if (existingState && existingState.apple_identifier) {
        // Update existing Apple contact
        logger.info('Updating existing Apple contact', {
          contactId,
          appleId: existingState.apple_identifier
        });

        await bridge.updateContact(appleContact);
        appleIdentifier = existingState.apple_identifier;
      } else {
        // Create new Apple contact
        logger.info('Creating new Apple contact', { contactId });

        appleIdentifier = await bridge.createContact(appleContact);
        logger.info('Created Apple contact', { contactId, appleId: appleIdentifier });
      }

      // Create or update sync state
      const syncState: SyncState = {
        id: existingState?.id || this.generateId(),
        contact_id: contactId,
        apple_identifier: appleIdentifier,
        last_synced: new Date(),
        sync_status: 'synced',
        sync_direction: 'to_apple',
        metadata: {}
      };

      await this.saveSyncState(syncState);

      return {
        success: true,
        data: syncState
      };
    } catch (error) {
      logger.error('Sync to Apple error:', error as Error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }


  /**
   * Get sync state by Apple identifier using repository
   * ARCHITECTURE: Uses AppleSyncStateRepository for abstraction
   */
  private async getSyncStateByAppleId(appleId: string): Promise<SyncState | null> {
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
  async getSyncStates(
    filter?: { status?: string; direction?: string }
  ): Promise<ServiceResult<SyncState[]>> {
    try {
      const filterTyped = filter as {
        status?: 'pending' | 'synced' | 'conflict' | 'error';
        direction?: 'to_apple' | 'from_apple' | 'bidirectional';
      };

      const states = await this.syncStateRepo.findAll(filterTyped);

      return {
        success: true,
        data: states
      };
    } catch (error) {
      logger.error('Get sync states error:', error as Error);
      return {
        success: false,
        error: (error as Error).message
      };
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
        error: (error as Error).message
      };
    }
  }

  /**
   * Generate unique ID
   */
  private generateId(): string {
    return `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  }

  /**
   * Get performance monitor instance for debugging (development only)
   *
   * SECURITY: This should only be used in development environments
   * Performance monitoring methods have been moved to AppleContactsPerformanceMonitor
   */
  getPerformanceMonitor() {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Performance monitor not available in production');
    }

    // Lazy import to avoid loading in production
    const { AppleContactsPerformanceMonitor } = require('./debug/AppleContactsPerformanceMonitor');
    return new AppleContactsPerformanceMonitor(this.db);
  }
}
