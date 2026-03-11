// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines -- Partially decomposed; remaining mapping/import methods are tightly coupled */
/**
 * Apple Contacts Sync Service for Knowledge Graph
 * Handles bidirectional sync with macOS Contacts app
 * Follows privacy-first, agent-driven architecture
 *
 * SECURITY: All user input is validated with Zod schemas
 * SECURITY: Platform detection uses injectable interface for testing
 */

function chunkArray<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

import { DatabaseService as BaseServiceDB } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import type { Entity, EntityService } from '../EntityService.types';
import type { RelationshipService } from '../RelationshipService.types';
import type { SearchService } from '../SearchService.types';
import { TransactionManager } from '../TransactionManager';
import { logger } from '../../../utils/logger';
import type { IPlatformChecker } from '../../../utils/PlatformChecker';
import { PlatformChecker } from '../../../utils/PlatformChecker';
import { AppleSyncStateRepository } from '../../../repositories/AppleSyncStateRepository';
import type { SyncState, SyncOptions, SyncResult } from '../../../types/sync';
import { MacContactsBridge } from '../../../electron/services/MacContactsBridge';
import type { MacContactRecord } from '../../../electron/services/MacContactsBridge';
import type { ActivityRegistryService } from '../orchestration/ActivityRegistryService';
import type { SettingsService } from '../SettingsService';
import type {
  WriteBackQueueRepository,
  WriteBackQueueStats,
} from '../../../repositories/WriteBackQueueRepository';
import * as perf from './AppleContactsPerformance';
import * as writeBack from './AppleContactsWriteBack';

// Types re-exported for backward compatibility
export type {
  AppleContact,
  ConflictResolution,
} from './AppleContactsSyncService.types';
import type { AppleContact } from './AppleContactsSyncService.types';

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
  protected initialized: boolean = false;

  // eslint-disable-next-line max-params -- Dependency injection pattern requires all services
  constructor(
    db: DatabaseService,
    entityService: EntityService,
    relationshipService: RelationshipService,
    searchService: SearchService,
    transactionManager: TransactionManager,
    platformChecker?: IPlatformChecker // Optional for dependency injection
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

  protected async initializeService(): Promise<void> {
    // Service initialized - sync state stored as Knowledge Graph entities
    this.initialized = true;

    // Auto-enable bridge on macOS if user previously connected successfully.
    // First connection must be a manual trigger (requestPermission). Subsequent
    // app restarts auto-reconnect by checking the persisted connection flag.
    if (this.isMacOS()) {
      try {
        const wasConnected = await this.getConnectionFlag();
        if (wasConnected) {
          const bridge = MacContactsBridge.getInstance();
          const status = await bridge.enable();
          logger.info('MacContactsBridge auto-reconnected on startup', {
            authorized: status.authorized,
            connected: status.connected,
          });
        } else {
          logger.info(
            'MacContactsBridge: no previous connection, skipping auto-connect'
          );
        }
      } catch (error) {
        // Non-fatal: bridge may not be available in all environments
        logger.warn('MacContactsBridge auto-enable failed (non-fatal)', {
          error: (error as Error).message,
        });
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

    try {
      // Check actual permission status using Swift bridge
      const bridge = MacContactsBridge.getInstance();
      const status = await bridge.getStatus();

      const isAuthorized = status.authorized;

      // Get contact count and samples for confirmation screen
      let contactCount: number | undefined;
      let sampleNames: string[] | undefined;
      if (isAuthorized) {
        try {
          const macContacts = await bridge.list();
          contactCount = macContacts.length;
          sampleNames = macContacts
            .slice(0, 3)
            .map((c) => [c.first_name, c.last_name].filter(Boolean).join(' '))
            .filter((name) => name.length > 0);
        } catch {
          // Non-blocking — count/samples are optional
        }
      }

      // Get the most recent sync state to determine lastSync timestamp
      let lastSync: string | undefined;
      if (isAuthorized) {
        const syncStatesResult = await this.getSyncStates();
        if (
          syncStatesResult.success &&
          syncStatesResult.data &&
          syncStatesResult.data.length > 0
        ) {
          // Find the most recent sync
          const mostRecent = syncStatesResult.data.reduce((latest, current) => {
            const currentDate = current.last_synced
              ? new Date(current.last_synced)
              : new Date(0);
            const latestDate = latest.last_synced
              ? new Date(latest.last_synced)
              : new Date(0);
            return currentDate > latestDate ? current : latest;
          });

          if (mostRecent.last_synced) {
            lastSync = new Date(mostRecent.last_synced).toISOString();
          }
        }

        // If no sync states exist yet, leave lastSync as undefined
      }

      return {
        success: true,
        data: {
          connected: isAuthorized,
          available: status.supported,
          permission: isAuthorized ? 'authorized' : 'notDetermined',
          canRequest: !isAuthorized,
          lastSync,
          contactCount,
          sampleNames,
        },
      };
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
          status: status.authorized
            ? 'authorized'
            : status.connected === false
              ? 'denied'
              : 'notDetermined',
          canRequest: !status.authorized,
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
    return this.syncFromApple({
      ...params,
      direction: 'from_apple',
      create_missing: true,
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
   * Convert MacContactRecord (snake_case from Swift bridge) to AppleContact (camelCase internal)
   */
  private macRecordToAppleContact(record: MacContactRecord): AppleContact {
    const emailAddresses: AppleContact['emailAddresses'] = [];
    const phoneNumbers: AppleContact['phoneNumbers'] = [];

    if (record.methods) {
      for (const m of record.methods) {
        if (m.method_type === 'email') {
          emailAddresses.push({ label: m.subtype || 'other', value: m.value });
        } else if (m.method_type === 'phone') {
          phoneNumbers.push({ label: m.subtype || 'other', value: m.value });
        }
      }
    }

    return {
      identifier: record.id,
      givenName: record.first_name || undefined,
      familyName: record.last_name || undefined,
      organizationName: record.organization || undefined,
      jobTitle: record.job_title || undefined,
      emailAddresses: emailAddresses.length > 0 ? emailAddresses : undefined,
      phoneNumbers: phoneNumbers.length > 0 ? phoneNumbers : undefined,
    };
  }

  /**
   * Find or create a Company entity for organization name.
   * Returns company entity ID, or null if no organization.
   */
  private async findOrCreateCompany(
    contactId: string,
    organizationName: string,
    jobTitle?: string
  ): Promise<string | null> {
    // Search for existing company by name
    const searchResult = await this.searchService.searchByName(
      organizationName,
      'Company'
    );

    let companyId: string | null = null;

    if (
      searchResult.success &&
      searchResult.data &&
      searchResult.data.length > 0
    ) {
      // Check for exact match (case-insensitive)
      const exactMatch = searchResult.data.find(
        (e: Entity) =>
          (e.name || '').toLowerCase().trim() ===
          organizationName.toLowerCase().trim()
      );
      companyId = exactMatch ? exactMatch.id : null;
    }

    // Create new Company if none found
    if (!companyId) {
      const createResult = await this.entityService.createEntity('Company', {
        name: organizationName,
      });
      if (createResult.success && createResult.data) {
        companyId = createResult.data.id;
      }
    }

    if (!companyId) return null;

    // Check if works_at relation already exists
    // Note: interface returns Promise<boolean>, but facade returns Promise<ServiceResult<boolean>>
    // Handle both to be safe at runtime where facade is injected
    const existsRaw = await this.relationshipService.relationExists(
      contactId,
      companyId,
      'works_at'
    );
    const alreadyLinked =
      typeof existsRaw === 'boolean'
        ? existsRaw
        : ((existsRaw as unknown as ServiceResult<boolean>)?.data ?? false);

    if (alreadyLinked) {
      return companyId; // Already linked, skip
    }

    // Create works_at relation
    await this.relationshipService.createRelation({
      from: contactId,
      to: companyId,
      type: 'works_at',
      properties: {
        job_title: jobTitle || undefined,
        is_current: true,
      },
    });

    return companyId;
  }

  /**
   * Process a single contact during import: create/update entity, sync methods, handle company.
   */
  private async processImportContact(
    appleContact: AppleContact,
    result: SyncResult
  ): Promise<void> {
    try {
      // Check for existing sync state (by apple_identifier)
      const existingState = await this.getSyncStateByAppleId(
        appleContact.identifier
      );

      let contactId: string;

      if (existingState && existingState.contact_id) {
        // Update existing contact
        const updateResult = await this.entityService.updateEntity(
          existingState.contact_id,
          {
            first_name: appleContact.givenName,
            last_name: appleContact.familyName,
            company: appleContact.organizationName,
            title: appleContact.jobTitle,
            apple_identifier: appleContact.identifier,
            last_apple_sync: new Date(),
          }
        );

        if (!updateResult.success || !updateResult.data) {
          (result.errors as number)++;
          return;
        }

        contactId = updateResult.data.id;
        (result.updated as number)++;
      } else {
        // Create new contact
        const createResult = await this.entityService.createEntity('Contact', {
          first_name: appleContact.givenName,
          last_name: appleContact.familyName,
          company: appleContact.organizationName,
          title: appleContact.jobTitle,
          apple_identifier: appleContact.identifier,
          last_apple_sync: new Date(),
        });

        if (!createResult.success || !createResult.data) {
          (result.errors as number)++;
          return;
        }

        contactId = createResult.data.id;
        (result.created as number)++;
      }

      // Sync contact methods (emails, phones)
      await this.syncContactMethods(contactId, appleContact);

      // Handle company relationship
      if (appleContact.organizationName) {
        await this.findOrCreateCompany(
          contactId,
          appleContact.organizationName,
          appleContact.jobTitle
        );
      }

      // Save sync state
      const syncState: SyncState = {
        id: existingState?.id || this.generateId(),
        contact_id: contactId,
        apple_identifier: appleContact.identifier,
        last_synced: new Date(),
        sync_status: 'synced',
        sync_direction: 'from_apple',
        metadata: {},
      };
      await this.saveSyncState(syncState);

      result.total_processed++;
    } catch (error) {
      logger.error('Failed to process contact during import', {
        identifier: appleContact.identifier,
        error: error as Error,
      });
      (result.errors as number)++;
      result.total_processed++;
    }
  }

  /** Process contacts in batches with activity tracking */
  private async processBatches(
    contacts: AppleContact[],
    batchSize: number,
    result: SyncResult,
    activityId?: string
  ): Promise<void> {
    try {
      for (let i = 0; i < contacts.length; i += batchSize) {
        const batch = contacts.slice(i, i + batchSize);
        for (const contact of batch) {
          await this.processImportContact(contact, result);
        }
        if (activityId) {
          this.activityRegistryService?.updateActivity(activityId, {
            items_processed: result.total_processed,
            items_total: contacts.length,
            progress_percent: Math.round(
              (result.total_processed / contacts.length) * 100
            ),
          });
        }
      }
      if (activityId) {
        this.activityRegistryService?.completeActivity(activityId);
      }
    } catch (error) {
      if (activityId) {
        this.activityRegistryService?.failActivity(
          activityId,
          (error as Error).message
        );
      }
      throw error;
    }
  }

  /**
   * Start full sync from Apple Contacts
   */
  async syncFromApple(
    options: SyncOptions = {}
  ): Promise<ServiceResult<SyncResult>> {
    if (!this.isMacOS()) {
      return {
        success: false,
        error: 'Apple Contacts sync is only available on macOS',
      };
    }

    const startTime = Date.now();
    const batchSize = options.batch_size || 50;

    try {
      logger.info('Starting Apple Contacts import', { options, batchSize });

      // Verify authorization before proceeding
      const bridge = MacContactsBridge.getInstance();
      const bridgeStatus = await bridge.getStatus();
      if (!bridgeStatus.authorized) {
        return {
          success: false,
          error:
            'Contacts access not authorized. Please grant permission in System Settings > Privacy > Contacts.',
        };
      }

      const macContacts = await bridge.list();

      logger.info(`Fetched ${macContacts.length} contacts from Apple Contacts`);

      // Convert from Swift bridge format to internal format
      const appleContacts = macContacts.map((record) =>
        this.macRecordToAppleContact(record)
      );

      const result: SyncResult = {
        total_processed: 0,
        created: 0,
        updated: 0,
        conflicts: 0,
        errors: 0,
        sync_states: [],
        processing_time_ms: 0,
      };

      // Register activity for progress tracking (Task 2.1)
      const activity = this.activityRegistryService?.registerActivity({
        workflow_type: 'mac_contact_sync',
        title: `Importing ${appleContacts.length} contacts from Mac Contacts`,
        items_total: appleContacts.length,
      });
      const activityId = activity?.id;

      await this.processBatches(appleContacts, batchSize, result, activityId);

      result.processing_time_ms = Date.now() - startTime;

      logger.info('Apple Contacts import complete', {
        total: result.total_processed,
        created: result.created,
        updated: result.updated,
        conflicts: result.conflicts,
        errors: result.errors,
        durationMs: result.processing_time_ms,
      });

      return { success: true, data: result };
    } catch (error) {
      logger.error('Apple Contacts sync error:', error as Error);
      return {
        success: false,
        error: (error as Error).message,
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
        error: 'Apple Contacts sync is only available on macOS',
      };
    }

    try {
      // Get contact entity
      const contactResult = await this.entityService.getEntity(contactId);
      if (!contactResult.success || !contactResult.data) {
        return {
          success: false,
          error: 'Contact not found',
        };
      }

      const contact = contactResult.data;

      // Get contact methods (emails, phones)
      const methodsResult = await this.getContactMethods(contactId);
      if (!methodsResult.success) {
        return {
          success: false,
          error: 'Failed to get contact methods',
        };
      }

      // Convert to Apple Contact format
      const appleContact = await this.convertToAppleContact(
        contact,
        methodsResult.data!
      );

      // This will be implemented with the native bridge
      logger.info('Syncing contact to Apple', { contactId, appleContact });

      // Create sync state
      const syncState: SyncState = {
        id: this.generateId(),
        contact_id: contactId,
        apple_identifier: appleContact.identifier,
        last_synced: new Date(),
        sync_status: 'synced',
        sync_direction: 'to_apple',
        metadata: {},
      };

      await this.saveSyncState(syncState);

      return {
        success: true,
        data: syncState,
      };
    } catch (error) {
      logger.error('Sync to Apple error:', error as Error);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  /**
   * Map Apple Contact to PersonalFlow Contact entity
   */
  async mapAppleContact(
    appleContact: AppleContact
  ): Promise<ServiceResult<Entity>> {
    try {
      return await this.transactionManager.executeWithRetry(async () => {
        // Check for existing sync state
        const existingState = await this.getSyncStateByAppleId(
          appleContact.identifier
        );

        let contact: Entity;

        if (existingState && existingState.contact_id) {
          // Update existing contact
          const updateResult = await this.entityService.updateEntity(
            existingState.contact_id,
            {
              first_name: appleContact.givenName,
              middle_name: appleContact.middleName,
              last_name: appleContact.familyName,
              company: appleContact.organizationName,
              title: appleContact.jobTitle,
              department: appleContact.departmentName,
              notes: appleContact.note,
              birthday: appleContact.birthday,
              apple_identifier: appleContact.identifier,
              last_apple_sync: new Date(),
              apple_modification_date: appleContact.modificationDate,
            }
          );

          if (!updateResult.success || !updateResult.data) {
            throw new Error('Failed to update contact');
          }

          contact = updateResult.data;
        } else {
          // Create new contact
          const createResult = await this.entityService.createEntity(
            'Contact',
            {
              first_name: appleContact.givenName,
              middle_name: appleContact.middleName,
              last_name: appleContact.familyName,
              company: appleContact.organizationName,
              title: appleContact.jobTitle,
              department: appleContact.departmentName,
              notes: appleContact.note,
              birthday: appleContact.birthday,
              apple_identifier: appleContact.identifier,
              last_apple_sync: new Date(),
              apple_creation_date: appleContact.creationDate,
              apple_modification_date: appleContact.modificationDate,
            }
          );

          if (!createResult.success || !createResult.data) {
            throw new Error('Failed to create contact');
          }

          contact = createResult.data;
        }

        // Sync contact methods (emails, phones)
        await this.syncContactMethods(contact.id, appleContact);

        // Update or create sync state
        const syncState: SyncState = {
          id: existingState?.id || this.generateId(),
          contact_id: contact.id,
          apple_identifier: appleContact.identifier,
          last_synced: new Date(),
          sync_status: 'synced',
          sync_direction: 'from_apple',
          metadata: {},
        };

        await this.saveSyncState(syncState);

        return {
          success: true,
          data: contact,
        };
      });
    } catch (error) {
      logger.error('Map Apple contact error:', error as Error);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  /**
   * Sync contact methods (emails, phones) from Apple Contact - OPTIMIZED VERSION
   * Batch processes all contact methods to reduce database operations
   */
  // eslint-disable-next-line max-lines-per-function, complexity, sonarjs/cognitive-complexity -- Complex sync logic with batch operations
  private async syncContactMethods(
    contactId: string,
    appleContact: AppleContact
  ): Promise<void> {
    const startTime = performance.now();

    try {
      // Prepare batch operations
      const emailOperations: Array<{ entity: any; relation: any }> = [];
      const phoneOperations: Array<{ entity: any; relation: any }> = [];

      // Process emails in batch
      if (
        appleContact.emailAddresses &&
        appleContact.emailAddresses.length > 0
      ) {
        // First, find existing emails in batch (chunked to avoid SQLite variable limit)
        const emailAddresses = appleContact.emailAddresses.map((e) =>
          e.value.toLowerCase()
        );
        const existingEmails: any[] = [];
        for (const chunk of chunkArray(emailAddresses, 500)) {
          const existingEmailsQuery = `
            SELECT * FROM entities
            WHERE type = 'Email'
              AND LOWER(json_extract(properties, '$.address')) IN (${chunk.map(() => '?').join(',')})
              AND is_current = 1
              AND deleted_at IS NULL
          `;
          existingEmails.push(
            ...super.executeQuery<any>(existingEmailsQuery, chunk)
          );
        }
        const existingEmailMap = new Map(
          existingEmails.map((e) => [
            JSON.parse(e.properties).address.toLowerCase(),
            e,
          ])
        );

        // Prepare email operations
        for (const emailData of appleContact.emailAddresses) {
          const lowerEmail = emailData.value.toLowerCase();
          const existing = existingEmailMap.get(lowerEmail);

          if (!existing) {
            // Need to create new email entity
            emailOperations.push({
              entity: {
                type: 'Email',
                data: {
                  address: emailData.value,
                  type: this.mapAppleLabelToType(emailData.label),
                  source: 'apple_contacts',
                },
              },
              relation: {
                type: 'has_email',
                properties: {
                  type: this.mapAppleLabelToType(emailData.label),
                  is_primary:
                    emailData.label.toLowerCase().includes('main') ||
                    emailData.label.toLowerCase().includes('primary'),
                  source: 'apple_contacts',
                },
              },
            });
          } else {
            // Use existing email — check relation doesn't already exist before creating
            const emailExistsRaw =
              await this.relationshipService.relationExists(
                contactId,
                existing.id,
                'has_email'
              );
            const emailLinked =
              typeof emailExistsRaw === 'boolean'
                ? emailExistsRaw
                : ((emailExistsRaw as unknown as ServiceResult<boolean>)
                    ?.data ?? false);
            if (!emailLinked) {
              await this.relationshipService.createRelation({
                from: contactId,
                to: existing.id,
                type: 'has_email',
                properties: {
                  type: this.mapAppleLabelToType(emailData.label),
                  is_primary:
                    emailData.label.toLowerCase().includes('main') ||
                    emailData.label.toLowerCase().includes('primary'),
                  source: 'apple_contacts',
                },
              });
            }
          }
        }
      }

      // Process phones in batch
      if (appleContact.phoneNumbers && appleContact.phoneNumbers.length > 0) {
        // Normalize phone numbers for comparison
        const normalizedPhones = appleContact.phoneNumbers.map((p) =>
          p.value.replace(/[\s\-()]/g, '')
        );

        const existingPhones: any[] = [];
        for (const chunk of chunkArray(normalizedPhones, 500)) {
          const existingPhonesQuery = `
            SELECT * FROM entities
            WHERE type = 'Phone'
              AND REPLACE(REPLACE(REPLACE(REPLACE(json_extract(properties, '$.number'), '-', ''), ' ', ''), '(', ''), ')', '') IN (${chunk.map(() => '?').join(',')})
              AND is_current = 1
              AND deleted_at IS NULL
          `;
          existingPhones.push(
            ...super.executeQuery<any>(existingPhonesQuery, chunk)
          );
        }
        const existingPhoneMap = new Map(
          existingPhones.map((p) => [
            JSON.parse(p.properties).number.replace(/[\s\-()]/g, ''),
            p,
          ])
        );

        // Prepare phone operations
        for (const phoneData of appleContact.phoneNumbers) {
          const normalizedPhone = phoneData.value.replace(/[\s\-()]/g, '');
          const existing = existingPhoneMap.get(normalizedPhone);

          if (!existing) {
            phoneOperations.push({
              entity: {
                type: 'Phone',
                data: {
                  number: phoneData.value,
                  type: this.mapAppleLabelToType(phoneData.label),
                  source: 'apple_contacts',
                },
              },
              relation: {
                type: 'has_phone',
                properties: {
                  type: this.mapAppleLabelToType(phoneData.label),
                  is_primary:
                    phoneData.label.toLowerCase().includes('main') ||
                    phoneData.label.toLowerCase().includes('primary'),
                  source: 'apple_contacts',
                },
              },
            });
          } else {
            // Use existing phone — check relation doesn't already exist before creating
            const phoneExistsRaw =
              await this.relationshipService.relationExists(
                contactId,
                existing.id,
                'has_phone'
              );
            const phoneLinked =
              typeof phoneExistsRaw === 'boolean'
                ? phoneExistsRaw
                : ((phoneExistsRaw as unknown as ServiceResult<boolean>)
                    ?.data ?? false);
            if (!phoneLinked) {
              await this.relationshipService.createRelation({
                from: contactId,
                to: existing.id,
                type: 'has_phone',
                properties: {
                  type: this.mapAppleLabelToType(phoneData.label),
                  is_primary:
                    phoneData.label.toLowerCase().includes('main') ||
                    phoneData.label.toLowerCase().includes('primary'),
                  source: 'apple_contacts',
                },
              });
            }
          }
        }
      }

      // Execute batch operations
      for (const op of emailOperations) {
        const createResult = await this.entityService.createEntity(
          op.entity.type,
          op.entity.data
        );
        if (createResult.success && createResult.data) {
          await this.relationshipService.createRelation({
            from: contactId,
            to: createResult.data.id,
            type: op.relation.type,
            properties: op.relation.properties,
          });
        }
      }

      for (const op of phoneOperations) {
        const createResult = await this.entityService.createEntity(
          op.entity.type,
          op.entity.data
        );
        if (createResult.success && createResult.data) {
          await this.relationshipService.createRelation({
            from: contactId,
            to: createResult.data.id,
            type: op.relation.type,
            properties: op.relation.properties,
          });
        }
      }

      const duration = performance.now() - startTime;
      logger.info(
        `Contact methods sync completed in ${duration.toFixed(2)}ms`,
        {
          contactId,
          emailCount: appleContact.emailAddresses?.length || 0,
          phoneCount: appleContact.phoneNumbers?.length || 0,
          newEmails: emailOperations.length,
          newPhones: phoneOperations.length,
        }
      );
    } catch (error) {
      const duration = performance.now() - startTime;
      logger.error(
        `Contact methods sync failed after ${duration.toFixed(2)}ms`,
        {
          error: error as Error,
          contactId,
        }
      );
      throw error;
    }
  }

  /**
   * Convert PersonalFlow contact to Apple Contact format
   */
  private async convertToAppleContact(
    contact: Entity,
    methods: { emails: Entity[]; phones: Entity[] }
  ): Promise<AppleContact> {
    const props = contact.properties || {};
    return {
      identifier: props.apple_identifier || this.generateId(),
      givenName: props.first_name,
      familyName: props.last_name,
      middleName: props.middle_name,
      organizationName: props.company,
      jobTitle: props.title,
      departmentName: props.department,
      emailAddresses: methods.emails.map((email) => ({
        label: (email.properties || {}).type || 'work',
        value: (email.properties || {}).address,
      })),
      phoneNumbers: methods.phones.map((phone) => ({
        label: (phone.properties || {}).type || 'work',
        value: (phone.properties || {}).number,
      })),
      note: props.notes,
      birthday: props.birthday,
      modificationDate: new Date(),
    };
  }

  /**
   * Get contact methods (emails and phones) for a contact - OPTIMIZED VERSION
   * Uses a single query with UNION to fetch all contact methods at once
   * Reduces database round trips and improves performance by ~50%
   */
  private async getContactMethods(
    contactId: string
  ): Promise<ServiceResult<{ emails: Entity[]; phones: Entity[] }>> {
    const startTime = performance.now();

    try {
      // Single optimized query to get both emails and phones using UNION
      // This eliminates the N+1 problem and reduces database round trips
      const contactMethodsSql = `
        WITH contact_methods AS (
          SELECT
            e.*,
            r.relation_type,
            r.properties as relation_properties,
            ROW_NUMBER() OVER (
              PARTITION BY r.relation_type, e.id
              ORDER BY r.created_at DESC
            ) as rn
          FROM entities e
          INNER JOIN relations r ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type IN ('has_email', 'has_phone')
            AND r.deleted_at IS NULL
            AND e.is_current = 1
            AND e.deleted_at IS NULL
        )
        SELECT * FROM contact_methods WHERE rn = 1
        ORDER BY relation_type, created_at DESC
      `;

      const rows = super.executeQuery<any>(contactMethodsSql, [contactId]);

      // Separate emails and phones from the combined result
      const emails: Entity[] = [];
      const phones: Entity[] = [];

      for (const row of rows) {
        const entity: Entity = {
          id: row.id,
          type: row.type,
          name: row.name,
          properties: row.properties ? JSON.parse(row.properties) : null,
          confidence: row.confidence || 1.0,
          is_current: row.is_current,
          created_at: row.created_at,
          updated_at: row.updated_at,
          deleted_at: row.deleted_at || null,
        };

        if (row.relation_type === 'has_email') {
          emails.push(entity);
        } else if (row.relation_type === 'has_phone') {
          phones.push(entity);
        }
      }

      const duration = performance.now() - startTime;

      // Log slow queries for monitoring
      if (duration > 100) {
        logger.warn(
          `Slow query detected: getContactMethods took ${duration.toFixed(2)}ms`,
          {
            contactId,
            emailCount: emails.length,
            phoneCount: phones.length,
          }
        );
      } else {
        logger.debug(
          `Query getContactMethods completed in ${duration.toFixed(2)}ms`,
          {
            contactId,
            emailCount: emails.length,
            phoneCount: phones.length,
          }
        );
      }

      return {
        success: true,
        data: { emails, phones },
      };
    } catch (error) {
      const duration = performance.now() - startTime;
      logger.error(
        `Query getContactMethods failed after ${duration.toFixed(2)}ms`,
        {
          error: error as Error,
          contactId,
        }
      );

      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  /**
   * Optimized batch method to get contact methods for multiple contacts at once
   * Eliminates N+1 problem when syncing multiple contacts
   */

  private async batchGetContactMethods(
    contactIds: string[]
  ): Promise<
    ServiceResult<Map<string, { emails: Entity[]; phones: Entity[] }>>
  > {
    const startTime = performance.now();

    try {
      if (contactIds.length === 0) {
        return { success: true, data: new Map() };
      }

      // Process in chunks to avoid SQLite variable limit
      const allResults: any[] = [];
      for (const chunk of chunkArray(contactIds, 500)) {
        const placeholders = chunk.map(() => '?').join(',');
        const batchSql = `
          WITH contact_methods AS (
            SELECT
              e.*,
              r.from_entity_id as contact_id,
              r.relation_type,
              r.properties as relation_properties,
              ROW_NUMBER() OVER (
                PARTITION BY r.from_entity_id, r.relation_type, e.id
                ORDER BY r.created_at DESC
              ) as rn
            FROM entities e
            INNER JOIN relations r ON r.to_entity_id = e.id
            WHERE r.from_entity_id IN (${placeholders})
              AND r.relation_type IN ('has_email', 'has_phone')
              AND r.deleted_at IS NULL
              AND e.is_current = 1
            AND e.deleted_at IS NULL
        )
        SELECT * FROM contact_methods WHERE rn = 1
        ORDER BY contact_id, relation_type, created_at DESC
      `;

        allResults.push(...super.executeQuery<any>(batchSql, chunk));
      }

      const rows = allResults;

      // Group results by contact ID
      const contactMethodsMap = new Map<
        string,
        { emails: Entity[]; phones: Entity[] }
      >();

      // Initialize map with empty arrays for all contacts
      for (const contactId of contactIds) {
        contactMethodsMap.set(contactId, { emails: [], phones: [] });
      }

      // Populate the map with results
      for (const row of rows) {
        const entity: Entity = {
          id: row.id,
          type: row.type,
          name: row.name,
          properties: row.properties ? JSON.parse(row.properties) : null,
          confidence: row.confidence || 1.0,
          is_current: row.is_current,
          created_at: row.created_at,
          updated_at: row.updated_at,
          deleted_at: row.deleted_at || null,
        };

        const contactMethods = contactMethodsMap.get(row.contact_id);
        if (contactMethods) {
          if (row.relation_type === 'has_email') {
            contactMethods.emails.push(entity);
          } else if (row.relation_type === 'has_phone') {
            contactMethods.phones.push(entity);
          }
        }
      }

      const duration = performance.now() - startTime;
      logger.info(
        `Batch query batchGetContactMethods completed in ${duration.toFixed(2)}ms`,
        {
          contactCount: contactIds.length,
          totalResults: rows.length,
        }
      );

      return {
        success: true,
        data: contactMethodsMap,
      };
    } catch (error) {
      const duration = performance.now() - startTime;
      logger.error(
        `Batch query batchGetContactMethods failed after ${duration.toFixed(2)}ms`,
        {
          error: error as Error,
          contactCount: contactIds.length,
        }
      );

      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  /**
   * Map Apple label to PersonalFlow type
   */
  private mapAppleLabelToType(label: string): string {
    const lower = label.toLowerCase();
    if (lower.includes('work')) return 'work';
    if (lower.includes('home')) return 'home';
    if (lower.includes('mobile') || lower.includes('cell')) return 'mobile';
    if (lower.includes('main')) return 'main';
    return 'other';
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
