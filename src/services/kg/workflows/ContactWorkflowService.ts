/* eslint-disable max-params, max-lines-per-function, max-lines, complexity, sonarjs/cognitive-complexity */
/**
 * Contact Workflow Service
 * Handles contact-specific workflow operations including creation, deduplication, and relation management
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import type { Entity } from '../EntityService.types';
import type { Relation } from '../RelationshipService';
import { TransactionManager } from '../TransactionManager';
import { ValidationService } from '../ValidationService';
import type { OpikService } from '../integrations/OpikService';
import { logger } from '../../../utils/logger';
import { DatabaseError, ValidationError } from '../../../utils/errors';

// Contact workflow types
export interface ContactCreationWorkflowOptions {
  contact_data: {
    first_name: string;
    last_name: string;
    // Email fields - accept both formats
    email?: string;
    emails?: Array<{
      address: string;
      type?: string;
      is_primary?: boolean;
      is_verified?: boolean;
    }>;
    // Phone fields - accept both formats
    phone?: string;
    phones?: Array<{
      number: string;
      type?: string;
      is_primary?: boolean;
      country_code?: string;
    }>;
    // Video account fields
    video_accounts?: Array<{
      platform: 'zoom' | 'teams' | 'google_meet' | 'webex' | 'other';
      account_id: string;
      personal_link?: string;
      display_name?: string;
      is_primary?: boolean;
      type?: 'personal' | 'work';
    }>;
    // Company field
    company?: string;
    company_id?: string;
    // Title fields - accept both job_title and title
    title?: string;
    job_title?: string;
    // LinkedIn
    linkedin_url?: string;
    // Additional fields
    notes?: string;
    tags?: string[];
    meetingIds?: string[];
    meeting_ids?: string[];
    // Any other properties passed from frontend
    properties?: Record<string, any>;
    [key: string]: any; // Accept any additional fields
  };
  auto_deduplicate?: boolean;
  skip_deduplication?: boolean;
  auto_merge?: boolean;
  create_relations?: boolean;
  user_id?: string;
}

export interface ContactCreationResult {
  contact: Entity;
  was_merged: boolean;
  created_relations: Relation[];
  duplicates_found: Entity[];
  warnings: string[];
}

export interface ContactUpdateOptions {
  contact_data?: {
    first_name?: string;
    last_name?: string;
    title?: string;
    job_title?: string;
    notes?: string;
    linkedin_url?: string;
    [key: string]: any;
  };

  // Email operations
  add_emails?: Array<{
    address: string;
    type?: string;
    is_primary?: boolean;
    is_verified?: boolean;
  }>;
  remove_emails?: string[]; // Entity IDs to remove
  update_emails?: Array<{
    id: string;
    type?: string;
    is_primary?: boolean;
  }>;

  // Phone operations
  add_phones?: Array<{
    number: string;
    type?: string;
    is_primary?: boolean;
    country_code?: string;
  }>;
  remove_phones?: string[]; // Entity IDs to remove
  update_phones?: Array<{
    id: string;
    type?: string;
    is_primary?: boolean;
  }>;

  // Video account operations
  add_video_accounts?: Array<{
    platform: 'zoom' | 'teams' | 'google_meet' | 'webex' | 'other';
    account_id: string;
    personal_link?: string;
    display_name?: string;
    is_primary?: boolean;
    type?: 'personal' | 'work';
  }>;
  remove_video_accounts?: string[]; // Entity IDs to remove
  update_video_accounts?: Array<{
    id: string;
    personal_link?: string;
    display_name?: string;
    is_primary?: boolean;
    type?: 'personal' | 'work';
  }>;

  user_id?: string;
}

export interface ContactUpdateResult {
  contact: Entity;
  entities_added: Entity[];
  entities_removed: string[];
  entities_updated: string[];
  relations_added: Relation[];
  relations_removed: string[];
  warnings: string[];
}

export class ContactWorkflowService extends BaseService {
  private entityService: any;
  private relationshipService: any;
  private searchService: any;
  private transactionManager: TransactionManager;
  private validationService: ValidationService;
  private contactRelationService: any;
  private opikService?: OpikService;

  constructor(
    db: DatabaseService,
    entityService: any,
    relationshipService: any,
    searchService: any,
    validationService: ValidationService,
    transactionManager: TransactionManager,
    contactRelationService: any,
    opikService?: OpikService
  ) {
    super('ContactWorkflowService', db);
    this.entityService = entityService;
    this.relationshipService = relationshipService;
    this.searchService = searchService;
    this.validationService = validationService;
    this.transactionManager = transactionManager;
    this.contactRelationService = contactRelationService;
    this.opikService = opikService;
  }

  protected async initializeService(): Promise<void> {
    // Initialize validation service if it has initialize method
    if (typeof (this.validationService as any).initialize === 'function') {
      await (this.validationService as any).initialize();
    }

    logger.info('ContactWorkflowService initialized');
  }

  /**
   * Create a contact with advanced workflow capabilities
   */
  async createContact(
    options: ContactCreationWorkflowOptions
  ): Promise<ServiceResult<ContactCreationResult>> {
    // Start Opik trace for contact creation workflow
    const traceId = await this.opikService?.startTrace(
      'contact_creation_workflow',
      {
        has_dedup: options.auto_deduplicate ?? true,
        skip_dedup: options.skip_deduplication || false,
        auto_merge: options.auto_merge || false,
        create_relations: options.create_relations ?? true,
      }
    );

    try {
      // Validate input data first using Zod schemas with regional support
      const validationSpan = await this.opikService?.startSpan(
        traceId!,
        'validation'
      );

      const validationResult = await this.validationService.validateContactForm(
        options.contact_data,
        {
          region: this.validationService.getRegion(),
          skipDeduplication: options.skip_deduplication || false,
          allowPartialData: false,
        }
      );

      await this.opikService?.endSpan(validationSpan!);

      if (!validationResult.isValid) {
        await this.opikService?.endTrace(
          traceId!,
          undefined,
          'Validation failed'
        );
        return {
          success: false,
          error: validationResult.errors.map((e) => e.message).join(', '),
          data: undefined,
        };
      }

      const result = await this.transactionManager.withTransaction(
        async (_tx) => {
          const {
            contact_data,
            auto_deduplicate = true,
            skip_deduplication = false,
            auto_merge = false,
            create_relations = true,
            user_id,
          } = options;

          const result: ContactCreationResult = {
            contact: {} as Entity,
            was_merged: false,
            created_relations: [],
            duplicates_found: [],
            warnings: [],
          };

          // 1. Deduplication check (unless explicitly skipped)
          if (auto_deduplicate && !skip_deduplication) {
            const dedupSpan = await this.opikService?.startSpan(
              traceId!,
              'deduplication'
            );

            const duplicateSearchData = {
              first_name: contact_data.first_name,
              last_name: contact_data.last_name,
              email: contact_data.email,
              emails: contact_data.emails,
              phone: contact_data.phone,
              phones: contact_data.phones,
            };

            const duplicateSearch = await this.searchService.findDuplicates({
              entity_type: 'Contact',
              properties: duplicateSearchData,
              similarity_threshold: 0.7,
              max_results: 10,
            });

            await this.opikService?.endSpan(dedupSpan!);

            if (duplicateSearch.data && duplicateSearch.data.length > 0) {
              // Extract entities from search results (format: { entity, similarity })
              result.duplicates_found = duplicateSearch.data.map(
                (result: any) => result.entity
              );

              if (auto_merge) {
                // Auto-merge with highest similarity duplicate
                const bestMatch = duplicateSearch.data.reduce(
                  (best: any, current: any) =>
                    (current.similarity || 0) > (best.similarity || 0)
                      ? current
                      : best
                );

                const mergeSpan = await this.opikService?.startSpan(
                  traceId!,
                  'auto_merge'
                );

                const mergeResult = await this.entityService.updateEntity({
                  id: bestMatch.entity.id,
                  data: {
                    ...contact_data,
                    ...bestMatch.entity.properties,
                  },
                  userId: user_id,
                });

                await this.opikService?.endSpan(mergeSpan!);

                if (mergeResult.data) {
                  result.contact = mergeResult.data;
                  result.was_merged = true;
                  await this.opikService?.endTrace(traceId!, result);
                  return result;
                }
              } else {
                // Return duplicate warning but continue with creation
                result.warnings.push(
                  `Found ${duplicateSearch.data.length} potential duplicate(s)`
                );
              }
            }
          }

          // 2. Create new contact
          const createSpan = await this.opikService?.startSpan(
            traceId!,
            'create_entity'
          );

          // Normalize field names - accept data as-is from frontend
          const contactProperties = {
            first_name: contact_data.first_name,
            last_name: contact_data.last_name,
            // Accept both email formats (backward compatibility)
            email: contact_data.email,
            emails: contact_data.emails,
            phone: contact_data.phone,
            phones: contact_data.phones,
            // Video accounts
            video_accounts: contact_data.video_accounts,
            // Accept job_title OR title (frontend uses job_title, some legacy code uses title)
            title: contact_data.title || contact_data.job_title,
            job_title: contact_data.job_title || contact_data.title,
            company: contact_data.company,
            company_id: contact_data.company_id,
            linkedin_url: contact_data.linkedin_url,
            // Pass through any additional fields from frontend
            notes: contact_data.notes,
            tags: contact_data.tags,
            meetingIds: contact_data.meetingIds || contact_data.meeting_ids,
            // Spread any other properties
            ...contact_data.properties,
          };

          const contactResult = await this.entityService.createEntity({
            type: 'Contact',
            data: contactProperties,
            userId: user_id,
          });

          await this.opikService?.endSpan(createSpan!);

          if (!contactResult.data) {
            logger.error('Failed to create contact entity', {
              contactData: contact_data,
              operation: 'createContact',
              error: contactResult.error,
              fullResult: contactResult,
            });
            throw new DatabaseError(
              `Failed to create contact entity: ${contactResult.error || 'Unknown error'}`,
              {
                contactData: {
                  firstName: contact_data.first_name,
                  lastName: contact_data.last_name,
                },
                operation: 'createContact',
                error: contactResult.error,
              }
            );
          }

          result.contact = contactResult.data;

          // 3. Create related entities and relationships
          if (create_relations) {
            const relationsSpan = await this.opikService?.startSpan(
              traceId!,
              'create_relations'
            );
            const relations =
              await this.contactRelationService.createContactRelations(
                result.contact,
                user_id
              );
            result.created_relations = relations;
            await this.opikService?.endSpan(relationsSpan!);
          }

          await this.opikService?.endTrace(traceId!, result);
          return result;
        }
      );

      return { success: true, data: result };
    } catch (error) {
      await this.opikService?.endTrace(
        traceId!,
        undefined,
        (error as Error).message
      );
      logger.error('Contact creation workflow failed:', error as Error);
      return {
        success: false,
        error: (error as Error).message,
        data: undefined,
      };
    }
  }

  /**
   * Update contact with emails, phones, and video accounts atomically
   */
  async updateContact(
    contactId: string,
    options: ContactUpdateOptions
  ): Promise<ServiceResult<ContactUpdateResult>> {
    const traceId = await this.opikService?.startTrace(
      'contact_update_workflow',
      {
        contactId,
        hasContactUpdates: !!options.contact_data,
        addEmailsCount: options.add_emails?.length || 0,
        removeEmailsCount: options.remove_emails?.length || 0,
        addPhonesCount: options.add_phones?.length || 0,
        removePhonesCount: options.remove_phones?.length || 0,
        addVideoAccountsCount: options.add_video_accounts?.length || 0,
        removeVideoAccountsCount: options.remove_video_accounts?.length || 0,
      }
    );

    try {
      // PHASE 1: ALL VALIDATION (before transaction)
      // Normalize options to handle null/undefined arrays
      const normalizedOptions = {
        ...options,
        add_emails: options.add_emails || [],
        add_phones: options.add_phones || [],
        add_video_accounts: options.add_video_accounts || [],
        remove_emails: options.remove_emails || [],
        remove_phones: options.remove_phones || [],
        remove_video_accounts: options.remove_video_accounts || [],
        update_emails: options.update_emails || [],
        update_phones: options.update_phones || [],
        update_video_accounts: options.update_video_accounts || [],
      };

      // Validate contactId format first
      const idValidation = this.validationService.validateContactId(contactId);
      if (!idValidation.valid) {
        await this.opikService?.endTrace(
          traceId!,
          undefined,
          idValidation.error
        );
        return {
          success: false,
          error: idValidation.error!,
          data: undefined,
        };
      }

      // Validate email addresses in add_emails
      if (normalizedOptions.add_emails.length > 0) {
        for (const emailData of normalizedOptions.add_emails) {
          if (
            !emailData.address ||
            !this.validationService.checkEmailFormat(emailData.address)
          ) {
            await this.opikService?.endTrace(
              traceId!,
              undefined,
              `Invalid email address: ${emailData.address}`
            );
            return {
              success: false,
              error: `Invalid email address: ${emailData.address || 'missing'}`,
              data: undefined,
            };
          }
        }
      }

      // Validate phone numbers in add_phones
      if (normalizedOptions.add_phones.length > 0) {
        for (const phoneData of normalizedOptions.add_phones) {
          const phoneValidation = await this.validationService.validateEntity(
            'Phone',
            phoneData
          );
          if (!phoneValidation.success) {
            await this.opikService?.endTrace(
              traceId!,
              undefined,
              `Invalid phone number: ${phoneValidation.error}`
            );
            return {
              success: false,
              error: `Invalid phone number: ${phoneValidation.error}`,
              data: undefined,
            };
          }
        }
      }

      // Validate video platform types in add_video_accounts
      if (normalizedOptions.add_video_accounts.length > 0) {
        const validPlatforms = [
          'zoom',
          'teams',
          'google_meet',
          'webex',
          'other',
        ];
        for (const videoData of normalizedOptions.add_video_accounts) {
          if (!validPlatforms.includes(videoData.platform)) {
            await this.opikService?.endTrace(
              traceId!,
              undefined,
              `Invalid video platform: ${videoData.platform}`
            );
            return {
              success: false,
              error: `Invalid video platform: ${videoData.platform}. Must be one of: ${validPlatforms.join(', ')}`,
              data: undefined,
            };
          }
        }
      }

      // Check for duplicate primary email
      const primaryEmailValidation = await this.validatePrimaryEmailAddition(
        contactId,
        normalizedOptions.add_emails,
        traceId
      );
      if (!primaryEmailValidation.valid) {
        return {
          success: false,
          error: primaryEmailValidation.error!,
          data: undefined,
        };
      }

      // PHASE 2: Transaction (all validation passed)
      // Use normalizedOptions instead of options
      const updatedOptions = normalizedOptions;
      // Use TransactionManager for atomic updates
      const result = await this.transactionManager.withTransaction(
        async (_tx) => {
          const updateResult: ContactUpdateResult = {
            contact: null as any,
            entities_added: [],
            entities_removed: [],
            entities_updated: [],
            relations_added: [],
            relations_removed: [],
            warnings: [],
          };

          // 1. Update contact entity properties if provided
          if (updatedOptions.contact_data) {
            const updateSpan = await this.opikService?.startSpan(
              traceId!,
              'update_contact_entity'
            );

            const contactUpdate = await this.entityService.updateEntity({
              id: contactId,
              data: updatedOptions.contact_data,
              userId: updatedOptions.user_id,
            });

            await this.opikService?.endSpan(updateSpan!);

            if (!contactUpdate.success) {
              logger.error('Failed to update contact entity', {
                contactId,
                operation: 'updateContact',
                error: contactUpdate.error,
              });
              throw new DatabaseError(
                `Failed to update contact: ${contactUpdate.error}`,
                {
                  contactId,
                  operation: 'updateContact',
                  error: contactUpdate.error,
                }
              );
            }

            updateResult.contact = contactUpdate.data!;
          } else {
            // Fetch current contact
            const contactResult = await this.entityService.getEntity(contactId);
            if (!contactResult.success || !contactResult.data) {
              logger.error('Contact not found during update operation', {
                contactId,
                operation: 'updateContact',
              });
              throw new ValidationError(`Contact ${contactId} not found`, {
                contactId,
                operation: 'updateContact',
              });
            }
            updateResult.contact = contactResult.data;
          }

          // 2. Handle email operations
          const emailSpan = await this.opikService?.startSpan(
            traceId!,
            'email_operations'
          );

          // Add new emails
          if (
            updatedOptions.add_emails &&
            updatedOptions.add_emails.length > 0
          ) {
            for (const emailData of updatedOptions.add_emails) {
              const emailEntity =
                await this.contactRelationService.createEmailEntity(
                  emailData,
                  updatedOptions.user_id
                );
              updateResult.entities_added.push(emailEntity);

              const relation =
                await this.contactRelationService.createContactRelation(
                  contactId,
                  emailEntity.id,
                  'has_email',
                  {
                    is_primary: emailData.is_primary || false,
                    type: emailData.type || 'work',
                  },
                  updatedOptions.user_id
                );
              updateResult.relations_added.push(relation);
            }
          }

          // Remove emails
          if (
            updatedOptions.remove_emails &&
            updatedOptions.remove_emails.length > 0
          ) {
            for (const emailId of updatedOptions.remove_emails) {
              await this.contactRelationService.removeContactRelation(
                contactId,
                emailId,
                'has_email'
              );
              updateResult.relations_removed.push(emailId);

              // Check if email is orphaned (no other relationships)
              const isOrphaned =
                await this.contactRelationService.isEntityOrphaned(emailId);
              if (isOrphaned) {
                await this.entityService.deleteEntity({
                  id: emailId,
                  userId: updatedOptions.user_id,
                });
                updateResult.entities_removed.push(emailId);
              }
            }
          }

          // Update email properties
          if (
            updatedOptions.update_emails &&
            updatedOptions.update_emails.length > 0
          ) {
            for (const emailUpdate of updatedOptions.update_emails) {
              await this.contactRelationService.updateContactRelationProperties(
                contactId,
                emailUpdate.id,
                'has_email',
                { is_primary: emailUpdate.is_primary, type: emailUpdate.type }
              );
              updateResult.entities_updated.push(emailUpdate.id);
            }
          }

          await this.opikService?.endSpan(emailSpan!);

          // 3. Handle phone operations
          const phoneSpan = await this.opikService?.startSpan(
            traceId!,
            'phone_operations'
          );

          // Add new phones
          if (
            updatedOptions.add_phones &&
            updatedOptions.add_phones.length > 0
          ) {
            for (const phoneData of updatedOptions.add_phones) {
              const phoneEntity =
                await this.contactRelationService.createPhoneEntity(
                  phoneData,
                  updatedOptions.user_id
                );
              updateResult.entities_added.push(phoneEntity);

              const relation =
                await this.contactRelationService.createContactRelation(
                  contactId,
                  phoneEntity.id,
                  'has_phone',
                  {
                    is_primary: phoneData.is_primary || false,
                    type: phoneData.type || 'work',
                  },
                  updatedOptions.user_id
                );
              updateResult.relations_added.push(relation);
            }
          }

          // Remove phones
          if (
            updatedOptions.remove_phones &&
            updatedOptions.remove_phones.length > 0
          ) {
            for (const phoneId of updatedOptions.remove_phones) {
              await this.contactRelationService.removeContactRelation(
                contactId,
                phoneId,
                'has_phone'
              );
              updateResult.relations_removed.push(phoneId);

              const isOrphaned =
                await this.contactRelationService.isEntityOrphaned(phoneId);
              if (isOrphaned) {
                await this.entityService.deleteEntity({
                  id: phoneId,
                  userId: updatedOptions.user_id,
                });
                updateResult.entities_removed.push(phoneId);
              }
            }
          }

          // Update phone properties
          if (
            updatedOptions.update_phones &&
            updatedOptions.update_phones.length > 0
          ) {
            for (const phoneUpdate of updatedOptions.update_phones) {
              await this.contactRelationService.updateContactRelationProperties(
                contactId,
                phoneUpdate.id,
                'has_phone',
                { is_primary: phoneUpdate.is_primary, type: phoneUpdate.type }
              );
              updateResult.entities_updated.push(phoneUpdate.id);
            }
          }

          await this.opikService?.endSpan(phoneSpan!);

          // 4. Handle video account operations
          const videoSpan = await this.opikService?.startSpan(
            traceId!,
            'video_account_operations'
          );

          // Add new video accounts
          if (
            updatedOptions.add_video_accounts &&
            updatedOptions.add_video_accounts.length > 0
          ) {
            for (const videoData of updatedOptions.add_video_accounts) {
              const videoEntity =
                await this.contactRelationService.createVideoAccountEntity(
                  videoData,
                  updatedOptions.user_id
                );
              updateResult.entities_added.push(videoEntity);

              const relation =
                await this.contactRelationService.createContactRelation(
                  contactId,
                  videoEntity.id,
                  'has_video_account',
                  {
                    is_primary: videoData.is_primary || false,
                    type: videoData.type || 'work',
                  },
                  updatedOptions.user_id
                );
              updateResult.relations_added.push(relation);
            }
          }

          // Remove video accounts
          if (
            updatedOptions.remove_video_accounts &&
            updatedOptions.remove_video_accounts.length > 0
          ) {
            for (const videoId of updatedOptions.remove_video_accounts) {
              await this.contactRelationService.removeContactRelation(
                contactId,
                videoId,
                'has_video_account'
              );
              updateResult.relations_removed.push(videoId);

              const isOrphaned =
                await this.contactRelationService.isEntityOrphaned(videoId);
              if (isOrphaned) {
                await this.entityService.deleteEntity({
                  id: videoId,
                  userId: updatedOptions.user_id,
                });
                updateResult.entities_removed.push(videoId);
              }
            }
          }

          // Update video account properties
          if (
            updatedOptions.update_video_accounts &&
            updatedOptions.update_video_accounts.length > 0
          ) {
            for (const videoUpdate of updatedOptions.update_video_accounts) {
              // Update entity properties
              await this.entityService.updateEntity({
                id: videoUpdate.id,
                data: {
                  personal_link: videoUpdate.personal_link,
                  display_name: videoUpdate.display_name,
                },
                userId: updatedOptions.user_id,
              });

              // Update relation properties
              await this.contactRelationService.updateContactRelationProperties(
                contactId,
                videoUpdate.id,
                'has_video_account',
                { is_primary: videoUpdate.is_primary, type: videoUpdate.type }
              );
              updateResult.entities_updated.push(videoUpdate.id);
            }
          }

          await this.opikService?.endSpan(videoSpan!);

          return updateResult;
        }
      );

      await this.opikService?.endTrace(traceId!, result);

      return { success: true, data: result };
    } catch (error) {
      await this.opikService?.endTrace(
        traceId!,
        undefined,
        (error as Error).message
      );
      logger.error('Contact update workflow failed:', error as Error);
      return {
        success: false,
        error: (error as Error).message,
        data: undefined,
      };
    }
  }

  /**
   * Check if contact already has a primary email
   * Used to prevent duplicate primary emails
   */
  private async checkForDuplicatePrimaryEmail(
    contactId: string
  ): Promise<boolean> {
    try {
      const relationsResult = await this.relationshipService.queryRelations({
        from_entity_id: contactId,
      });

      if (relationsResult.success && relationsResult.data) {
        const emailRelations = relationsResult.data.filter(
          (r: any) =>
            r.relation_type === 'has_email' && r.properties?.is_primary === true
        );
        return emailRelations.length > 0;
      }

      return false;
    } catch (error) {
      logger.error('Error checking for duplicate primary email', {
        contactId,
        error,
      });
      return false; // Fail open to avoid blocking legitimate operations
    }
  }

  /**
   * Validate that adding primary emails won't create duplicates
   */
  private async validatePrimaryEmailAddition(
    contactId: string,
    addEmails: ContactUpdateOptions['add_emails'],
    traceId?: string
  ): Promise<{ valid: boolean; error?: string }> {
    if (!addEmails || addEmails.length === 0) {
      return { valid: true };
    }

    const hasPrimaryEmail = addEmails.some((email) => email.is_primary);
    if (!hasPrimaryEmail) {
      return { valid: true };
    }

    const hasPrimary = await this.checkForDuplicatePrimaryEmail(contactId);
    if (hasPrimary) {
      await this.opikService?.endTrace(
        traceId!,
        undefined,
        'Cannot add primary email: primary email already exists'
      );
      return {
        valid: false,
        error:
          'Cannot add primary email: primary email already exists for this contact',
      };
    }

    return { valid: true };
  }
}
