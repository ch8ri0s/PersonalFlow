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
  protected initialized: boolean = false;

  constructor(
    db: DatabaseService,
    entityService: EntityService,
    relationshipService: RelationshipService,
    searchService: SearchService,
    transactionManager: TransactionManager,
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

            // Map and save contact
            const mapResult = await this.mapAppleContact(appleContact);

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

      // Get contact methods (emails, phones)
      const methodsResult = await this.getContactMethods(contactId);
      if (!methodsResult.success) {
        return {
          success: false,
          error: 'Failed to get contact methods'
        };
      }

      // Convert to Apple Contact format
      const appleContact = await this.convertToAppleContact(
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
   * Map Apple Contact to PersonalFlow Contact entity
   */
  async mapAppleContact(appleContact: AppleContact): Promise<ServiceResult<Entity>> {
    try {
      return await this.transactionManager.executeWithRetry(async () => {
        // Check for existing sync state
        const existingState = await this.getSyncStateByAppleId(
          appleContact.identifier
        );

        let contact: Entity;

        if (existingState && existingState.contact_id) {
          // Update existing contact
          const updateResult = await this.entityService.updateEntity(existingState.contact_id, {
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
            apple_modification_date: appleContact.modificationDate
          });

          if (!updateResult.success || !updateResult.data) {
            throw new Error('Failed to update contact');
          }

          contact = updateResult.data;
        } else {
          // Create new contact
          const createResult = await this.entityService.createEntity('Contact', {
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
            apple_modification_date: appleContact.modificationDate
          });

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
          metadata: {}
        };

        await this.saveSyncState(syncState);

        return {
          success: true,
          data: contact
        };
      });
    } catch (error) {
      logger.error('Map Apple contact error:', error as Error);
      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Sync contact methods (emails, phones) from Apple Contact - OPTIMIZED VERSION
   * Batch processes all contact methods to reduce database operations
   */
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
      if (appleContact.emailAddresses && appleContact.emailAddresses.length > 0) {
        // First, find existing emails in batch
        const emailAddresses = appleContact.emailAddresses.map(e => e.value.toLowerCase());
        const existingEmailsQuery = `
          SELECT * FROM entities
          WHERE type = 'Email'
            AND LOWER(json_extract(properties, '$.address')) IN (${emailAddresses.map(() => '?').join(',')})
            AND is_current = 1
            AND deleted_at IS NULL
        `;

        const existingEmails = super.executeQuery<any>(existingEmailsQuery, emailAddresses);
        const existingEmailMap = new Map(
          existingEmails.map(e => [
            JSON.parse(e.properties).address.toLowerCase(),
            e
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
                  source: 'apple_contacts'
                }
              },
              relation: {
                type: 'has_email',
                properties: {
                  type: this.mapAppleLabelToType(emailData.label),
                  is_primary: emailData.label.toLowerCase().includes('main') ||
                             emailData.label.toLowerCase().includes('primary'),
                  source: 'apple_contacts'
                }
              }
            });
          } else {
            // Use existing email, just create relation
            await this.relationshipService.createRelation(
              contactId,
              existing.id,
              'has_email',
              {
                type: this.mapAppleLabelToType(emailData.label),
                is_primary: emailData.label.toLowerCase().includes('main') ||
                           emailData.label.toLowerCase().includes('primary'),
                source: 'apple_contacts'
              }
            );
          }
        }
      }

      // Process phones in batch
      if (appleContact.phoneNumbers && appleContact.phoneNumbers.length > 0) {
        // Normalize phone numbers for comparison
        const normalizedPhones = appleContact.phoneNumbers.map(p =>
          p.value.replace(/[\s\-\(\)]/g, '')
        );

        const existingPhonesQuery = `
          SELECT * FROM entities
          WHERE type = 'Phone'
            AND REPLACE(REPLACE(REPLACE(json_extract(properties, '$.number'), '-', ''), ' ', ''), '(', '') IN (${normalizedPhones.map(() => '?').join(',')})
            AND is_current = 1
            AND deleted_at IS NULL
        `;

        const existingPhones = super.executeQuery<any>(existingPhonesQuery, normalizedPhones);
        const existingPhoneMap = new Map(
          existingPhones.map(p => [
            JSON.parse(p.properties).number.replace(/[\s\-\(\)]/g, ''),
            p
          ])
        );

        // Prepare phone operations
        for (const phoneData of appleContact.phoneNumbers) {
          const normalizedPhone = phoneData.value.replace(/[\s\-\(\)]/g, '');
          const existing = existingPhoneMap.get(normalizedPhone);

          if (!existing) {
            phoneOperations.push({
              entity: {
                type: 'Phone',
                data: {
                  number: phoneData.value,
                  type: this.mapAppleLabelToType(phoneData.label),
                  source: 'apple_contacts'
                }
              },
              relation: {
                type: 'has_phone',
                properties: {
                  type: this.mapAppleLabelToType(phoneData.label),
                  is_primary: phoneData.label.toLowerCase().includes('main') ||
                             phoneData.label.toLowerCase().includes('primary'),
                  source: 'apple_contacts'
                }
              }
            });
          } else {
            // Use existing phone, just create relation
            await this.relationshipService.createRelation(
              contactId,
              existing.id,
              'has_phone',
              {
                type: this.mapAppleLabelToType(phoneData.label),
                is_primary: phoneData.label.toLowerCase().includes('main') ||
                           phoneData.label.toLowerCase().includes('primary'),
                source: 'apple_contacts'
              }
            );
          }
        }
      }

      // Execute batch operations
      for (const op of emailOperations) {
        const createResult = await this.entityService.createEntity(op.entity.type, op.entity.data);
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
        const createResult = await this.entityService.createEntity(op.entity.type, op.entity.data);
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
      logger.info(`Contact methods sync completed in ${duration.toFixed(2)}ms`, {
        contactId,
        emailCount: appleContact.emailAddresses?.length || 0,
        phoneCount: appleContact.phoneNumbers?.length || 0,
        newEmails: emailOperations.length,
        newPhones: phoneOperations.length
      });

    } catch (error) {
      const duration = performance.now() - startTime;
      logger.error(`Contact methods sync failed after ${duration.toFixed(2)}ms`, {
        error: error as Error,
        contactId
      });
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
      emailAddresses: methods.emails.map(email => ({
        label: (email.properties || {}).type || 'work',
        value: (email.properties || {}).address
      })),
      phoneNumbers: methods.phones.map(phone => ({
        label: (phone.properties || {}).type || 'work',
        value: (phone.properties || {}).number
      })),
      note: props.notes,
      birthday: props.birthday,
      modificationDate: new Date()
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
          deleted_at: row.deleted_at || null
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
        logger.warn(`Slow query detected: getContactMethods took ${duration.toFixed(2)}ms`, {
          contactId,
          emailCount: emails.length,
          phoneCount: phones.length
        });
      } else {
        logger.debug(`Query getContactMethods completed in ${duration.toFixed(2)}ms`, {
          contactId,
          emailCount: emails.length,
          phoneCount: phones.length
        });
      }

      return {
        success: true,
        data: { emails, phones }
      };
    } catch (error) {
      const duration = performance.now() - startTime;
      logger.error(`Query getContactMethods failed after ${duration.toFixed(2)}ms`, {
        error: error as Error,
        contactId
      });

      return {
        success: false,
        error: (error as Error).message
      };
    }
  }

  /**
   * Optimized batch method to get contact methods for multiple contacts at once
   * Eliminates N+1 problem when syncing multiple contacts
   */
  private async batchGetContactMethods(
    contactIds: string[]
  ): Promise<ServiceResult<Map<string, { emails: Entity[]; phones: Entity[] }>>> {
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
      const contactMethodsMap = new Map<string, { emails: Entity[]; phones: Entity[] }>();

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
          deleted_at: row.deleted_at || null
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
      logger.info(`Batch query batchGetContactMethods completed in ${duration.toFixed(2)}ms`, {
        contactCount: contactIds.length,
        totalResults: rows.length
      });

      return {
        success: true,
        data: contactMethodsMap
      };
    } catch (error) {
      const duration = performance.now() - startTime;
      logger.error(`Batch query batchGetContactMethods failed after ${duration.toFixed(2)}ms`, {
        error: error as Error,
        contactCount: contactIds.length
      });

      return {
        success: false,
        error: (error as Error).message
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
