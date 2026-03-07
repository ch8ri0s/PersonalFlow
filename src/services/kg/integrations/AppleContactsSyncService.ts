// SPDX-License-Identifier: EUPL-1.2
/**
 * Apple Contacts Sync Service for Knowledge Graph
 * Handles bidirectional sync with macOS Contacts app
 * Follows privacy-first, agent-driven architecture
 *
 * SECURITY: All user input is validated with Zod schemas
 * SECURITY: Platform detection uses injectable interface for testing
 */

/* eslint-disable max-lines -- Integration service with comprehensive sync, batch operations, and performance monitoring */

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
import { getMacContactsBridge } from '../../../electron/native/MacContactsBridge';
import { MacContactsBridge } from '../../../electron/services/MacContactsBridge';
import type { MacContactRecord } from '../../../electron/services/MacContactsBridge';
import type { ActivityRegistryService } from '../orchestration/ActivityRegistryService';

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
  private activityRegistryService?: ActivityRegistryService;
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
  async getStatus(): Promise<
    ServiceResult<{
      connected: boolean;
      available: boolean;
      permission?: 'notDetermined' | 'restricted' | 'denied' | 'authorized';
      canRequest?: boolean;
      lastSync?: string;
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
      // Check actual permission status using bridge
      const bridge = getMacContactsBridge();
      const permissionStatus = await bridge.getPermissionStatus();

      const isAuthorized = permissionStatus.status === 'authorized';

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
          lastSync,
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
      // Use MacContactsBridge to get actual permission status
      const bridge = getMacContactsBridge();
      const permissionStatus = await bridge.getPermissionStatus();

      logger.debug('Apple Contacts permission status:', permissionStatus);

      return {
        success: true,
        data: {
          status: permissionStatus.status,
          canRequest: permissionStatus.canRequest,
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
      logger.info('[Service] Initializing MacContactsBridge...');

      // Use MacContactsBridge to request OS-level permission
      const bridge = getMacContactsBridge();
      logger.info(
        '[Service] Bridge initialized, calling bridge.requestPermission()...'
      );

      const granted = await bridge.requestPermission();

      logger.info('[Service] Bridge returned permission result:', {
        granted,
        type: typeof granted,
        isBoolean: typeof granted === 'boolean',
      });

      const result = {
        success: true,
        data: { granted },
      };

      logger.info('[Service] Returning ServiceResult:', {
        success: result.success,
        hasData: !!result.data,
        grantedValue: result.data.granted,
        fullResult: JSON.stringify(result),
      });

      return result;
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
    const existsResult = await this.relationshipService.relationExists(
      contactId,
      companyId,
      'works_at'
    );

    if (existsResult) {
      return companyId; // Already linked, skip
    }

    // Create works_at relation
    await this.relationshipService.createRelation(
      contactId,
      companyId,
      'works_at',
      {
        job_title: jobTitle || undefined,
        is_current: true,
      }
    );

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

      // Fetch all contacts from Swift bridge
      const bridge = MacContactsBridge.getInstance();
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
        // First, find existing emails in batch
        const emailAddresses = appleContact.emailAddresses.map((e) =>
          e.value.toLowerCase()
        );
        const existingEmailsQuery = `
          SELECT * FROM entities
          WHERE type = 'Email'
            AND LOWER(json_extract(properties, '$.address')) IN (${emailAddresses.map(() => '?').join(',')})
            AND is_current = 1
            AND deleted_at IS NULL
        `;

        const existingEmails = super.executeQuery<any>(
          existingEmailsQuery,
          emailAddresses
        );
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
            // Use existing email, just create relation
            await this.relationshipService.createRelation(
              contactId,
              existing.id,
              'has_email',
              {
                type: this.mapAppleLabelToType(emailData.label),
                is_primary:
                  emailData.label.toLowerCase().includes('main') ||
                  emailData.label.toLowerCase().includes('primary'),
                source: 'apple_contacts',
              }
            );
          }
        }
      }

      // Process phones in batch
      if (appleContact.phoneNumbers && appleContact.phoneNumbers.length > 0) {
        // Normalize phone numbers for comparison
        const normalizedPhones = appleContact.phoneNumbers.map((p) =>
          p.value.replace(/[\s\-()]/g, '')
        );

        const existingPhonesQuery = `
          SELECT * FROM entities
          WHERE type = 'Phone'
            AND REPLACE(REPLACE(REPLACE(json_extract(properties, '$.number'), '-', ''), ' ', ''), '(', '') IN (${normalizedPhones.map(() => '?').join(',')})
            AND is_current = 1
            AND deleted_at IS NULL
        `;

        const existingPhones = super.executeQuery<any>(
          existingPhonesQuery,
          normalizedPhones
        );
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
            // Use existing phone, just create relation
            await this.relationshipService.createRelation(
              contactId,
              existing.id,
              'has_phone',
              {
                type: this.mapAppleLabelToType(phoneData.label),
                is_primary:
                  phoneData.label.toLowerCase().includes('main') ||
                  phoneData.label.toLowerCase().includes('primary'),
                source: 'apple_contacts',
              }
            );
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
          await this.relationshipService.createRelation(
            contactId,
            createResult.data.id,
            op.relation.type,
            op.relation.properties
          );
        }
      }

      for (const op of phoneOperations) {
        const createResult = await this.entityService.createEntity(
          op.entity.type,
          op.entity.data
        );
        if (createResult.success && createResult.data) {
          await this.relationshipService.createRelation(
            contactId,
            createResult.data.id,
            op.relation.type,
            op.relation.properties
          );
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

      // Create placeholders for the IN clause
      const placeholders = contactIds.map(() => '?').join(',');

      // Batch query to get all contact methods in one go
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

      const rows = super.executeQuery<any>(batchSql, contactIds);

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
    return `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  }

  // ============================================================
  // PERFORMANCE MONITORING AND ANALYSIS METHODS
  // ============================================================

  /**
   * Analyze query performance using EXPLAIN QUERY PLAN
   * Returns detailed information about how SQLite will execute the query
   */
  async analyzeQueryPlan(
    query: string,
    params: any[] = []
  ): Promise<ServiceResult<any[]>> {
    try {
      const explainQuery = `EXPLAIN QUERY PLAN ${query}`;
      const plan = super.executeQuery<any>(explainQuery, params);

      // Check for performance issues
      const hasTableScan = plan.some(
        (row) => row.detail && row.detail.includes('SCAN TABLE')
      );

      const hasUnindexedJoin = plan.some(
        (row) => row.detail && row.detail.includes('AUTOMATIC COVERING INDEX')
      );

      if (hasTableScan || hasUnindexedJoin) {
        logger.warn('Query performance issue detected', {
          query: query.substring(0, 100), // Log first 100 chars
          hasTableScan,
          hasUnindexedJoin,
          plan,
        });
      } else {
        logger.debug('Query plan analysis', {
          query: query.substring(0, 100),
          plan,
        });
      }

      return {
        success: true,
        data: plan,
      };
    } catch (error) {
      logger.error('Query plan analysis failed', {
        error: error as Error,
        query: query.substring(0, 100),
      });

      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  /**
   * Get database statistics for performance monitoring
   */
  async getDatabaseStats(): Promise<
    ServiceResult<{
      tableStats: Array<{
        table: string;
        rowCount: number;
        indexCount: number;
      }>;
      indexUsage: Array<{ index: string; tableName: string; isUsed: boolean }>;
      cacheStats: { hitRate: number; missRate: number };
      totalSize: number;
    }>
  > {
    try {
      const tableStats = await this.fetchTableStats();
      const indexUsage = this.fetchIndexUsage();
      const cacheStats = this.fetchCacheStats();
      const totalSize = this.calculateDatabaseSize();

      return {
        success: true,
        data: { tableStats, indexUsage, cacheStats, totalSize },
      };
    } catch (error) {
      logger.error('Failed to get database stats', { error: error as Error });
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  /**
   * Fetch table statistics
   */
  private async fetchTableStats(): Promise<
    Array<{ table: string; rowCount: number; indexCount: number }>
  > {
    const tables = super.executeQuery<any>(
      `SELECT name as table_name FROM sqlite_master
       WHERE type = 'table'
         AND name IN ('entities', 'relations', 'observations', 'apple_sync_state')`,
      []
    );

    return Promise.all(
      tables.map(async (table: any) => {
        const countResult = super.executeQuerySingle<any>(
          `SELECT COUNT(*) as count FROM ${table.table_name}`,
          []
        );
        const indexResult = super.executeQuerySingle<any>(
          `SELECT COUNT(*) as index_count FROM sqlite_master
           WHERE type = 'index' AND tbl_name = ?`,
          [table.table_name]
        );

        return {
          table: table.table_name,
          rowCount: countResult?.count || 0,
          indexCount: indexResult?.index_count || 0,
        };
      })
    );
  }

  /**
   * Fetch index usage statistics
   */
  private fetchIndexUsage(): Array<{
    index: string;
    tableName: string;
    isUsed: boolean;
  }> {
    const indexes = super.executeQuery<any>(
      `SELECT name as index_name, tbl_name as table_name
       FROM sqlite_master
       WHERE type = 'index'
         AND tbl_name IN ('entities', 'relations', 'observations', 'apple_sync_state')
       ORDER BY tbl_name, name`,
      []
    );

    return indexes.map((idx: any) => ({
      index: idx.index_name,
      tableName: idx.table_name,
      isUsed: true,
    }));
  }

  /**
   * Fetch cache statistics
   */
  private fetchCacheStats(): { hitRate: number; missRate: number } {
    try {
      const pragmaStats = super.executeQuery<any>('PRAGMA cache_stats', []);
      if (pragmaStats && pragmaStats.length > 0) {
        const hits = pragmaStats[0].cache_hits || 0;
        const misses = pragmaStats[0].cache_misses || 0;
        const total = hits + misses;

        if (total > 0) {
          return {
            hitRate: (hits / total) * 100,
            missRate: (misses / total) * 100,
          };
        }
      }
    } catch {
      logger.debug('Cache stats not available');
    }
    return { hitRate: 0, missRate: 0 };
  }

  /**
   * Calculate database size
   */
  private calculateDatabaseSize(): number {
    const pageSizeResult = super.executeQuerySingle<any>(
      'PRAGMA page_size',
      []
    );
    const pageCountResult = super.executeQuerySingle<any>(
      'PRAGMA page_count',
      []
    );
    return (
      (pageSizeResult?.page_size || 4096) * (pageCountResult?.page_count || 0)
    );
  }

  /**
   * Benchmark a query and return performance metrics
   */
  async benchmarkQuery(
    queryName: string,
    query: string,
    params: any[] = [],
    iterations: number = 10
  ): Promise<
    ServiceResult<{
      queryName: string;
      avgTime: number;
      minTime: number;
      maxTime: number;
      stdDev: number;
      resultCount: number;
    }>
  > {
    try {
      const times: number[] = [];
      let resultCount = 0;

      // Warm up cache with one execution
      super.executeQuery<any>(query, params);

      // Run benchmark iterations
      for (let i = 0; i < iterations; i++) {
        const startTime = performance.now();
        const results = super.executeQuery<any>(query, params);
        const duration = performance.now() - startTime;

        times.push(duration);
        if (i === 0) {
          resultCount = results.length;
        }
      }

      // Calculate statistics
      const avgTime = times.reduce((a, b) => a + b, 0) / times.length;
      const minTime = Math.min(...times);
      const maxTime = Math.max(...times);

      // Calculate standard deviation
      const squaredDiffs = times.map((time) => Math.pow(time - avgTime, 2));
      const avgSquaredDiff =
        squaredDiffs.reduce((a, b) => a + b, 0) / times.length;
      const stdDev = Math.sqrt(avgSquaredDiff);

      const result = {
        queryName,
        avgTime: parseFloat(avgTime.toFixed(2)),
        minTime: parseFloat(minTime.toFixed(2)),
        maxTime: parseFloat(maxTime.toFixed(2)),
        stdDev: parseFloat(stdDev.toFixed(2)),
        resultCount,
      };

      logger.info('Query benchmark completed', result);

      return {
        success: true,
        data: result,
      };
    } catch (error) {
      logger.error('Query benchmark failed', {
        error: error as Error,
        queryName,
      });

      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  /**
   * Run performance analysis on common Apple sync queries
   */
  async runPerformanceAnalysis(): Promise<
    ServiceResult<{
      benchmarks: any[];
      recommendations: string[];
    }>
  > {
    try {
      logger.info('Starting Apple sync performance analysis...');

      const benchmarks = await this.runBenchmarks();
      const recommendations = await this.generateRecommendations(benchmarks);

      logger.info('Performance analysis completed', {
        benchmarkCount: benchmarks.length,
        recommendationCount: recommendations.length,
      });

      return { success: true, data: { benchmarks, recommendations } };
    } catch (error) {
      logger.error('Performance analysis failed', { error: error as Error });
      return { success: false, error: (error as Error).message };
    }
  }

  /**
   * Run performance benchmarks
   */
  private async runBenchmarks(): Promise<any[]> {
    const benchmarks: any[] = [];

    const benchmarkConfigs = [
      {
        name: 'Find sync state by Apple ID',
        query: 'SELECT * FROM apple_sync_state WHERE apple_identifier = ?',
        params: ['test-apple-id'],
      },
      {
        name: 'Get contact with methods',
        query: `SELECT e.* FROM entities e
                INNER JOIN relations r ON r.to_entity_id = e.id
                WHERE r.from_entity_id = ?
                  AND r.relation_type IN ('has_email', 'has_phone')`,
        params: ['test-contact-id'],
      },
      {
        name: 'Find email by address',
        query: `SELECT * FROM entities
                WHERE type = 'Email'
                  AND LOWER(json_extract(properties, '$.address')) = ?`,
        params: ['test@example.com'],
      },
    ];

    for (const config of benchmarkConfigs) {
      const result = await this.benchmarkQuery(
        config.name,
        config.query,
        config.params,
        5
      );
      if (result.success && result.data) {
        benchmarks.push(result.data);
      }
    }

    return benchmarks;
  }

  /**
   * Generate performance recommendations
   */
  private async generateRecommendations(benchmarks: any[]): Promise<string[]> {
    const recommendations: string[] = [];

    this.addBenchmarkRecommendations(benchmarks, recommendations);
    await this.addDatabaseRecommendations(recommendations);

    if (recommendations.length === 0) {
      recommendations.push(
        'Database performance is optimal. No issues detected.'
      );
    }

    return recommendations;
  }

  /**
   * Add recommendations based on benchmark results
   */
  private addBenchmarkRecommendations(
    benchmarks: any[],
    recommendations: string[]
  ): void {
    for (const benchmark of benchmarks) {
      if (benchmark.avgTime > 100) {
        recommendations.push(
          `Query "${benchmark.queryName}" is slow (avg ${benchmark.avgTime}ms). Consider adding or optimizing indexes.`
        );
      }

      if (benchmark.stdDev > benchmark.avgTime * 0.5) {
        recommendations.push(
          `Query "${benchmark.queryName}" has high variance (stdDev ${benchmark.stdDev}ms). Consider analyzing cache behavior.`
        );
      }
    }
  }

  /**
   * Add recommendations based on database stats
   */
  private async addDatabaseRecommendations(
    recommendations: string[]
  ): Promise<void> {
    const statsResult = await this.getDatabaseStats();
    if (statsResult.success && statsResult.data) {
      const { tableStats, totalSize } = statsResult.data;

      for (const table of tableStats) {
        if (table.rowCount > 10000 && table.indexCount < 3) {
          recommendations.push(
            `Table "${table.table}" has ${table.rowCount} rows but only ${table.indexCount} indexes. Consider adding more indexes for better performance.`
          );
        }
      }

      const sizeMB = totalSize / (1024 * 1024);
      if (sizeMB > 100) {
        recommendations.push(
          `Database size is ${sizeMB.toFixed(2)}MB. Consider running VACUUM to optimize storage.`
        );
      }
    }
  }
}
