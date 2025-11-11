/**
 * Apple Contacts Mapper
 *
 * Handles bidirectional data transformation between Apple Contacts and PersonalFlow entities.
 * Responsible for:
 * - Converting Apple contacts to PersonalFlow Contact entities
 * - Converting PersonalFlow contacts to Apple Contact format
 * - Syncing contact methods (emails, phones)
 * - Retrieving and mapping contact methods
 */

import { logger } from '../../../utils/logger';
import type { Entity, EntityService } from '../EntityService';
import type { RelationshipService } from '../RelationshipService';
import type { TransactionManager } from '../TransactionManager';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import { DatabaseService as BaseServiceDB } from '../../BaseService';
import type { SyncState } from '../../../types/sync';
import type { AppleSyncStateRepository } from '../../../repositories/AppleSyncStateRepository';
import type { DeduplicationService } from '../workflows/deduplication/DeduplicationService';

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

export class AppleContactsMapper extends BaseServiceDB {
  constructor(
    db: DatabaseService,
    private entityService: EntityService,
    private relationshipService: RelationshipService,
    private transactionManager: TransactionManager,
    private syncStateRepo: AppleSyncStateRepository,
    private deduplicationService: DeduplicationService | null,
    private generateId: () => string
  ) {
    super('AppleContactsMapper', db);
  }

  /**
   * Check if Apple contact already exists in PersonalFlow
   * Returns best duplicate match if found
   */
  private async checkForDuplicates(
    appleContact: AppleContact
  ): Promise<ServiceResult<{ hasDuplicate: boolean; bestMatch?: Entity; confidence?: number }>> {
    try {
      // Skip if deduplication service not available
      if (!this.deduplicationService) {
        return {
          success: true,
          data: { hasDuplicate: false }
        };
      }

      // Build entity representation for duplicate checking
      const candidateEntity: Partial<Entity> = {
        id: 'temp-check-' + appleContact.identifier,
        type: 'Contact',
        name: [appleContact.givenName, appleContact.familyName].filter(Boolean).join(' '),
        properties: {
          first_name: appleContact.givenName,
          last_name: appleContact.familyName,
          email: appleContact.emailAddresses?.[0]?.value,
          phone: appleContact.phoneNumbers?.[0]?.value,
          company: appleContact.organizationName,
        },
        confidence: 1.0,
        created_at: new Date(),
      };

      // Use DeduplicationService to find duplicates
      const dedupeResult = await this.deduplicationService.findDuplicates({
        entity: candidateEntity as Entity,
        entityType: 'Contact',
        threshold: 0.8, // 80% confidence threshold
      });

      if (!dedupeResult.success || !dedupeResult.data.hasDuplicates) {
        return {
          success: true,
          data: { hasDuplicate: false }
        };
      }

      // Get the best match from the entity's cluster
      const cluster = dedupeResult.data.entityCluster;
      if (cluster && cluster.entities.length > 1) {
        // Find the entity that's not our temp entity
        const bestMatch = cluster.entities.find(e => e.id !== candidateEntity.id);

        if (bestMatch) {
          logger.info('Duplicate found during Apple sync', {
            appleId: appleContact.identifier,
            existingContactId: bestMatch.id,
            confidence: cluster.avgSimilarity
          });

          return {
            success: true,
            data: {
              hasDuplicate: true,
              bestMatch,
              confidence: cluster.avgSimilarity
            }
          };
        }
      }

      return {
        success: true,
        data: { hasDuplicate: false }
      };
    } catch (error) {
      logger.error('Duplicate check failed:', error as Error);
      // Fail open - continue with sync if dedup fails
      return {
        success: true,
        data: { hasDuplicate: false }
      };
    }
  }

  /**
   * Map Apple Contact to PersonalFlow Contact entity
   * Handles both create and update scenarios with transaction support
   */
  async mapAppleContact(appleContact: AppleContact): Promise<ServiceResult<Entity>> {
    try {
      return await this.transactionManager.executeWithRetry(async () => {
        // Check for existing sync state
        const existingState = await this.syncStateRepo.findByAppleId(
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
          // Check for duplicates before creating new contact
          const duplicateCheck = await this.checkForDuplicates(appleContact);

          if (duplicateCheck.success && duplicateCheck.data.hasDuplicate && duplicateCheck.data.bestMatch) {
            // Found a duplicate - link to existing contact instead of creating new
            contact = duplicateCheck.data.bestMatch;

            logger.info('Linking Apple contact to existing PersonalFlow contact', {
              appleId: appleContact.identifier,
              existingContactId: contact.id,
              confidence: duplicateCheck.data.confidence
            });

            // Create sync state to link Apple ID to existing contact
            const linkSyncState: SyncState = {
              id: this.generateId(),
              contact_id: contact.id,
              apple_identifier: appleContact.identifier,
              last_synced: new Date(),
              sync_status: 'linked_to_existing',
              sync_direction: 'from_apple',
              metadata: {
                duplicate_confidence: duplicateCheck.data.confidence,
                linked_at: new Date().toISOString(),
                original_apple_data: {
                  givenName: appleContact.givenName,
                  familyName: appleContact.familyName,
                  email: appleContact.emailAddresses?.[0]?.value
                }
              }
            };

            await this.syncStateRepo.save(linkSyncState);

            // Sync contact methods (emails, phones) to the existing contact
            await this.syncContactMethods(contact.id, appleContact);

            return {
              success: true,
              data: contact
            };
          }

          // No duplicate found - create new contact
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

        await this.syncStateRepo.save(syncState);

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
   * Convert PersonalFlow contact to Apple Contact format
   */
  async convertToAppleContact(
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
      emailAddresses: methods.emails.map((email) => ({
        label: email.properties.type || 'work',
        value: email.properties.address
      })),
      phoneNumbers: methods.phones.map((phone) => ({
        label: phone.properties.type || 'work',
        value: phone.properties.number
      })),
      note: contact.properties.notes,
      birthday: contact.properties.birthday,
      modificationDate: new Date()
    };
  }

  /**
   * Sync contact methods (emails, phones) from Apple Contact
   * Simplified version - creates/updates contact methods and links them
   */
  private async syncContactMethods(
    contactId: string,
    appleContact: AppleContact
  ): Promise<void> {
    try {
      // Sync emails
      if (appleContact.emailAddresses && appleContact.emailAddresses.length > 0) {
        for (const emailData of appleContact.emailAddresses) {
          // Find or create email entity
          const emailResult = await this.entityService.createEntity({
            type: 'Email',
            data: {
              address: emailData.value,
              type: this.mapAppleLabelToType(emailData.label)
            }
          });

          if (emailResult.success && emailResult.data) {
            // Link to contact
            await this.relationshipService.createRelation({
              from: contactId,
              to: emailResult.data.id,
              type: 'has_email',
              properties: {
                label: emailData.label
              }
            });
          }
        }
      }

      // Sync phones
      if (appleContact.phoneNumbers && appleContact.phoneNumbers.length > 0) {
        for (const phoneData of appleContact.phoneNumbers) {
          // Find or create phone entity
          const phoneResult = await this.entityService.createEntity({
            type: 'Phone',
            data: {
              number: phoneData.value,
              type: this.mapAppleLabelToType(phoneData.label)
            }
          });

          if (phoneResult.success && phoneResult.data) {
            // Link to contact
            await this.relationshipService.createRelation({
              from: contactId,
              to: phoneResult.data.id,
              type: 'has_phone',
              properties: {
                label: phoneData.label
              }
            });
          }
        }
      }
    } catch (error) {
      logger.error('Sync contact methods error:', error as Error);
      throw error;
    }
  }

  /**
   * Get contact methods (emails and phones) for a contact
   * Uses optimized query with window functions
   */
  async getContactMethods(
    contactId: string
  ): Promise<ServiceResult<{ emails: Entity[]; phones: Entity[] }>> {
    const startTime = performance.now();

    try {
      // Optimized query to get both emails and phones using window functions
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
          properties: row.properties ? JSON.parse(row.properties) : {},
          confidence: row.confidence || 1.0,
          created_at: new Date(row.created_at),
          updated_at: row.updated_at ? new Date(row.updated_at) : undefined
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
            phoneCount: phones.length
          }
        );
      }

      return {
        success: true,
        data: { emails, phones }
      };
    } catch (error) {
      const duration = performance.now() - startTime;
      logger.error(
        `Query getContactMethods failed after ${duration.toFixed(2)}ms`,
        {
          error: error as Error,
          contactId
        }
      );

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
}
