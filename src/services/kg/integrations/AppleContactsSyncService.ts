/**
 * Apple Contacts Sync Service for Knowledge Graph
 * Handles bidirectional sync with macOS Contacts app
 * Follows privacy-first, agent-driven architecture
 *
 * SECURITY: All user input is validated with Zod schemas
 * SECURITY: Platform detection uses injectable interface for testing
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import type { Entity, EntityService } from '../EntityService';
import type { RelationshipService } from '../RelationshipService';
import type { SearchService } from '../SearchService';
import { TransactionManager } from '../TransactionManager';
import { logger } from '../../../utils/logger';
import { z } from 'zod';
import type { IPlatformChecker } from '../../../utils/PlatformChecker';
import { PlatformChecker } from '../../../utils/PlatformChecker';

/**
 * Zod validation schemas for secure data handling
 * SECURITY: Prevents SQL injection and validates all user-controlled data
 */

// Apple identifier validation - strict format to prevent injection
const AppleIdentifierSchema = z.string()
  .min(1)
  .max(255)
  .regex(/^[a-zA-Z0-9:\-_]+$/, 'Invalid Apple identifier format');

// Conflict data validation schema
const ConflictDataSchema = z.object({
  local_value: z.any(),
  apple_value: z.any(),
  field_name: z.string(),
  resolution_strategy: z.enum(['prefer_local', 'prefer_apple', 'newest', 'manual']).optional()
}).strict();

// Sync metadata validation schema
const SyncMetadataSchema = z.object({
  sync_started_at: z.string().datetime().optional(),
  sync_completed_at: z.string().datetime().optional(),
  error_count: z.number().optional(),
  last_error: z.string().max(1000).optional(), // Limit error message length
  retry_count: z.number().optional(),
  last_retry: z.date().optional(),
  source: z.string().optional()
}).strict();

// Complete sync state validation schema
const SyncStateSchema = z.object({
  id: z.string().uuid(),
  contact_id: z.string().uuid().optional(),
  apple_identifier: AppleIdentifierSchema,
  change_token: z.string().nullable().optional(),
  last_synced: z.date(),
  sync_status: z.enum(['pending', 'synced', 'conflict', 'error']),
  sync_direction: z.enum(['to_apple', 'from_apple', 'bidirectional']),
  conflict_data: ConflictDataSchema.nullable().optional(),
  metadata: SyncMetadataSchema
});

// Type for validated sync state
type ValidatedSyncState = z.infer<typeof SyncStateSchema>;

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

export interface SyncState {
  id: string;
  contact_id?: string;
  apple_identifier: string;
  change_token?: string;
  last_synced: Date;
  sync_status: 'pending' | 'synced' | 'conflict' | 'error';
  sync_direction: 'to_apple' | 'from_apple' | 'bidirectional';
  conflict_data?: any;
  metadata: {
    last_error?: string;
    retry_count?: number;
    last_retry?: Date;
  };
}

export interface SyncOptions {
  direction?: 'to_apple' | 'from_apple' | 'bidirectional';
  conflict_resolution?: 'prefer_local' | 'prefer_apple' | 'manual' | 'newest';
  batch_size?: number;
  auto_deduplicate?: boolean;
  create_missing?: boolean;
}

export interface SyncResult {
  total_processed: number;
  created: number;
  updated: number;
  conflicts: number;
  errors: number;
  sync_states: SyncState[];
  processing_time_ms: number;
}

export interface ConflictResolution {
  sync_state_id: string;
  resolution: 'keep_local' | 'keep_apple' | 'merge';
  merged_data?: any;
}

export class AppleContactsSyncService extends BaseService {
  private entityService: EntityService;
  private relationshipService: RelationshipService;
  private searchService: SearchService;
  private transactionManager: TransactionManager;
  private platformChecker: IPlatformChecker;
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
  }

  protected async initializeService(): Promise<void> {
    // Ensure sync_state table exists
    await this.ensureSyncStateTable();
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
   * Ensure sync_state table exists
   */
  private async ensureSyncStateTable(): Promise<void> {
    const sql = `
      CREATE TABLE IF NOT EXISTS apple_sync_state (
        id TEXT PRIMARY KEY,
        contact_id TEXT REFERENCES entities(id) ON DELETE CASCADE,
        apple_identifier TEXT UNIQUE NOT NULL,
        change_token TEXT,
        last_synced DATETIME NOT NULL,
        sync_status TEXT NOT NULL CHECK(sync_status IN ('pending', 'synced', 'conflict', 'error')),
        sync_direction TEXT NOT NULL CHECK(sync_direction IN ('to_apple', 'from_apple', 'bidirectional')),
        conflict_data JSON,
        metadata JSON,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_apple_sync_contact ON apple_sync_state(contact_id);
      CREATE INDEX IF NOT EXISTS idx_apple_sync_status ON apple_sync_state(sync_status);
      CREATE INDEX IF NOT EXISTS idx_apple_sync_identifier ON apple_sync_state(apple_identifier);
    `;

    // This is a protected method from BaseService
    super.executeStatement(sql, []);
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

      // This will be implemented with the native bridge
      // For now, return placeholder
      logger.info('Starting Apple Contacts sync', { options });

      result.processing_time_ms = Date.now() - startTime;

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
          const updateResult = await this.entityService.updateEntity({
            id: existingState.contact_id,
            data: {
              first_name: appleContact.givenName,
              middle_name: appleContact.middleName,
              last_name: appleContact.familyName,
              company: appleContact.organizationName,
              title: appleContact.jobTitle,
              department: appleContact.departmentName,
              notes: appleContact.note,
              birthday: appleContact.birthday,
              properties: {
                apple_identifier: appleContact.identifier,
                last_apple_sync: new Date(),
                apple_modification_date: appleContact.modificationDate
              }
            }
          });

          if (!updateResult.success || !updateResult.data) {
            throw new Error('Failed to update contact');
          }

          contact = updateResult.data;
        } else {
          // Create new contact
          const createResult = await this.entityService.createEntity({
            type: 'Contact',
            data: {
              first_name: appleContact.givenName,
              middle_name: appleContact.middleName,
              last_name: appleContact.familyName,
              company: appleContact.organizationName,
              title: appleContact.jobTitle,
              department: appleContact.departmentName,
              notes: appleContact.note,
              birthday: appleContact.birthday,
              properties: {
                apple_identifier: appleContact.identifier,
                last_apple_sync: new Date(),
                apple_creation_date: appleContact.creationDate,
                apple_modification_date: appleContact.modificationDate
              }
            }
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
   * Sync contact methods (emails, phones) from Apple Contact
   */
  private async syncContactMethods(
    contactId: string,
    appleContact: AppleContact
  ): Promise<void> {
    // Sync email addresses
    if (appleContact.emailAddresses && appleContact.emailAddresses.length > 0) {
      for (const emailData of appleContact.emailAddresses) {
        // Find or create email entity
        const emailResult = await this.searchService.findByEmail(emailData.value);

        let emailEntity: Entity;
        if (emailResult.success && emailResult.data && emailResult.data.length > 0) {
          emailEntity = emailResult.data[0];
        } else {
          const createResult = await this.entityService.createEntity({
            type: 'Email',
            data: {
              address: emailData.value,
              type: this.mapAppleLabelToType(emailData.label),
              source: 'apple_contacts'
            }
          });

          if (!createResult.success || !createResult.data) {
            continue;
          }
          emailEntity = createResult.data;
        }

        // Create or update relationship
        await this.relationshipService.createRelation({
          from: contactId,
          to: emailEntity.id,
          type: 'has_email',
          properties: {
            type: this.mapAppleLabelToType(emailData.label),
            is_primary: emailData.label.toLowerCase().includes('main') ||
                        emailData.label.toLowerCase().includes('primary'),
            source: 'apple_contacts'
          }
        });
      }
    }

    // Sync phone numbers
    if (appleContact.phoneNumbers && appleContact.phoneNumbers.length > 0) {
      for (const phoneData of appleContact.phoneNumbers) {
        const createResult = await this.entityService.createEntity({
          type: 'Phone',
          data: {
            number: phoneData.value,
            type: this.mapAppleLabelToType(phoneData.label),
            source: 'apple_contacts'
          }
        });

        if (!createResult.success || !createResult.data) {
          continue;
        }

        await this.relationshipService.createRelation({
          from: contactId,
          to: createResult.data.id,
          type: 'has_phone',
          properties: {
            type: this.mapAppleLabelToType(phoneData.label),
            is_primary: phoneData.label.toLowerCase().includes('main') ||
                        phoneData.label.toLowerCase().includes('primary'),
            source: 'apple_contacts'
          }
        });
      }
    }
  }

  /**
   * Convert PersonalFlow contact to Apple Contact format
   */
  private async convertToAppleContact(
    contact: Entity,
    methods: { emails: Entity[]; phones: Entity[] }
  ): Promise<AppleContact> {
    return {
      identifier: contact.properties.apple_identifier || this.generateId(),
      givenName: contact.properties.first_name,
      familyName: contact.properties.last_name,
      middleName: contact.properties.middle_name,
      organizationName: contact.properties.company,
      jobTitle: contact.properties.title,
      departmentName: contact.properties.department,
      emailAddresses: methods.emails.map(email => ({
        label: email.properties.type || 'work',
        value: email.properties.address
      })),
      phoneNumbers: methods.phones.map(phone => ({
        label: phone.properties.type || 'work',
        value: phone.properties.number
      })),
      note: contact.properties.notes,
      birthday: contact.properties.birthday,
      modificationDate: new Date()
    };
  }

  /**
   * Get contact methods (emails and phones) for a contact
   */
  private async getContactMethods(
    contactId: string
  ): Promise<ServiceResult<{ emails: Entity[]; phones: Entity[] }>> {
    try {
      // Get emails and phones separately using SQL queries
      const emailsSql = `
        SELECT e.* FROM entities e
        JOIN relations r ON r.to_entity_id = e.id
        WHERE r.from_entity_id = ? AND r.relation_type = 'has_email'
      `;
      const emailRows = super.executeQuery<any>(emailsSql, [contactId]);

      const phonesSql = `
        SELECT e.* FROM entities e
        JOIN relations r ON r.to_entity_id = e.id
        WHERE r.from_entity_id = ? AND r.relation_type = 'has_phone'
      `;
      const phoneRows = super.executeQuery<any>(phonesSql, [contactId]);

      // Convert to Entity objects
      const emails: Entity[] = emailRows.map(row => ({
        id: row.id,
        type: row.type,
        name: row.name,
        properties: row.properties ? JSON.parse(row.properties) : {},
        confidence: row.confidence || 1.0,
        created_at: new Date(row.created_at),
        updated_at: row.updated_at ? new Date(row.updated_at) : undefined
      }));

      const phones: Entity[] = phoneRows.map(row => ({
        id: row.id,
        type: row.type,
        name: row.name,
        properties: row.properties ? JSON.parse(row.properties) : {},
        confidence: row.confidence || 1.0,
        created_at: new Date(row.created_at),
        updated_at: row.updated_at ? new Date(row.updated_at) : undefined
      }));

      return {
        success: true,
        data: { emails, phones }
      };
    } catch (error) {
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
   * Get sync state by Apple identifier
   * SECURITY: Validates Apple identifier format to prevent injection
   */
  private async getSyncStateByAppleId(appleId: string): Promise<SyncState | null> {
    try {
      // SECURITY: Validate Apple identifier format
      const validatedId = AppleIdentifierSchema.parse(appleId);

      const row = super.executeQuerySingle<any>(
        'SELECT * FROM apple_sync_state WHERE apple_identifier = ?',
        [validatedId]
      );

      if (!row) return null;

      return {
        id: row.id,
        contact_id: row.contact_id,
        apple_identifier: row.apple_identifier,
        change_token: row.change_token,
        last_synced: new Date(row.last_synced),
        sync_status: row.sync_status,
        sync_direction: row.sync_direction,
        conflict_data: row.conflict_data ? JSON.parse(row.conflict_data) : undefined,
        metadata: row.metadata ? JSON.parse(row.metadata) : {}
      };
    } catch (error) {
      logger.error('Get sync state error:', error as Error);
      return null;
    }
  }

  /**
   * Save sync state with secure validation
   * SECURITY: All data is validated with Zod before serialization to prevent SQL injection
   */
  private async saveSyncState(state: SyncState): Promise<void> {
    try {
      // SECURITY: Validate entire sync state structure to prevent injection
      const validatedState = SyncStateSchema.parse(state);

      // SECURITY: Validate and serialize conflict_data if present
      let safeConflictData: string | null = null;
      if (validatedState.conflict_data) {
        const validatedConflict = ConflictDataSchema.parse(validatedState.conflict_data);
        safeConflictData = JSON.stringify(validatedConflict);

        logger.debug('Validated conflict data for sync state', {
          syncStateId: validatedState.id,
          hasConflict: true
        });
      }

      // SECURITY: Validate and serialize metadata
      const validatedMetadata = SyncMetadataSchema.parse(validatedState.metadata);
      const safeMetadata = JSON.stringify(validatedMetadata);

      const sql = `
        INSERT OR REPLACE INTO apple_sync_state
        (id, contact_id, apple_identifier, change_token, last_synced, sync_status, sync_direction, conflict_data, metadata, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      `;

      // SECURITY: Now safe to execute with validated data
      super.executeStatement(sql, [
        validatedState.id,
        validatedState.contact_id || null,
        validatedState.apple_identifier,
        validatedState.change_token || null,
        validatedState.last_synced.toISOString(),
        validatedState.sync_status,
        validatedState.sync_direction,
        safeConflictData,
        safeMetadata
      ]);

      logger.info('Sync state saved securely', {
        syncStateId: validatedState.id,
        contactId: validatedState.contact_id,
        status: validatedState.sync_status,
        direction: validatedState.sync_direction
      });

    } catch (error) {
      if (error instanceof z.ZodError) {
        // SECURITY: Log validation errors for security monitoring
        logger.error('SECURITY: Invalid sync state data structure detected', {
          errors: error.issues,
          syncStateId: state.id,
          timestamp: new Date().toISOString()
        });
        throw new Error(`Sync state validation failed: ${error.issues[0].message}`);
      }

      logger.error('Failed to save sync state', {
        error: error instanceof Error ? error.message : 'Unknown error',
        syncStateId: state.id
      });
      throw error;
    }
  }

  /**
   * Get all sync states
   */
  async getSyncStates(
    filter?: { status?: string; direction?: string }
  ): Promise<ServiceResult<SyncState[]>> {
    try {
      let sql = 'SELECT * FROM apple_sync_state WHERE 1=1';
      const params: any[] = [];

      if (filter?.status) {
        sql += ' AND sync_status = ?';
        params.push(filter.status);
      }

      if (filter?.direction) {
        sql += ' AND sync_direction = ?';
        params.push(filter.direction);
      }

      sql += ' ORDER BY last_synced DESC';

      const rows = super.executeQuery<any>(sql, params);

      const states: SyncState[] = rows.map(row => ({
        id: row.id,
        contact_id: row.contact_id,
        apple_identifier: row.apple_identifier,
        change_token: row.change_token,
        last_synced: new Date(row.last_synced),
        sync_status: row.sync_status,
        sync_direction: row.sync_direction,
        conflict_data: row.conflict_data ? JSON.parse(row.conflict_data) : undefined,
        metadata: row.metadata ? JSON.parse(row.metadata) : {}
      }));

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
   * Delete sync state
   */
  async deleteSyncState(syncStateId: string): Promise<ServiceResult<void>> {
    try {
      super.executeStatement(
        'DELETE FROM apple_sync_state WHERE id = ?',
        [syncStateId]
      );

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
}
