// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-params, max-lines, complexity, sonarjs/cognitive-complexity -- Service orchestrates multiple specialized services requiring many parameters and complex deduplication/merge logic */
/**
 * Contact Workflow Service
 * Handles contact-specific workflow operations including creation, deduplication, and relation management
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { Entity } from '../EntityService.types';
import type { Relation } from '../RelationshipService.types';
import { TransactionManager } from '../TransactionManager';
import { ValidationService } from '../ValidationService';
import type { OpikService } from '../integrations/OpikService';
import { logger } from '../../../utils/logger';
import { DatabaseError, ValidationError } from '../../../utils/errors';
import type { DedupeKeyService } from './deduplication/DedupeKeyService';
import type { DuplicateDetectionServiceInterface } from '../../../types/services';
import type { NoteFileService, NoteFileMetadata } from '../NoteFileService';
import { stripHtmlTags } from '../validators/SanitizationHelpers';
import { extractWikiLinks } from '../../../utils/wikiLinks';
import { normalizePhoneToE164 } from '../contacts/phoneNumberUtils';
import type { EntityService } from '../EntityServiceFacade';
import type { SearchServiceFacade } from '../SearchServiceFacade';
import type { RelationshipServiceFacade } from '../RelationshipServiceFacade';
import type { ContactRelationService } from './ContactRelationService';

type SearchServiceDep = SearchServiceFacade;
type ContactRelationServiceDep = ContactRelationService;
type RelationshipServiceDep = RelationshipServiceFacade;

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
  /** When true, only run the duplicate check — do NOT create any entities */
  check_only?: boolean;
  user_id?: string;
}

export interface ContactCreationResult {
  contact: Entity;
  was_merged: boolean;
  created_relations: Relation[];
  duplicates_found: Entity[];
  warnings: string[];
  /** Set to true when check_only found duplicates — caller should confirm before creating */
  requires_confirmation?: boolean;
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
    address?: string;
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
    number?: string;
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
  private entityService: EntityService;
  private searchService: SearchServiceDep;
  private transactionManager: TransactionManager;
  private validationService: ValidationService;
  private contactRelationService: ContactRelationServiceDep;
  private relationshipService: RelationshipServiceDep;
  private opikService?: OpikService;
  private dedupeKeyService?: DedupeKeyService;
  private duplicateDetectionService?: DuplicateDetectionServiceInterface; // Story 4.1: Background duplicate detection
  private noteFileService: NoteFileService | null = null;

  constructor(
    db: IDatabaseAccess,
    entityService: EntityService,
    relationshipService: RelationshipServiceDep,
    searchService: SearchServiceDep,
    validationService: ValidationService,
    transactionManager: TransactionManager,
    contactRelationService: ContactRelationServiceDep,
    opikService?: OpikService,
    dedupeKeyService?: DedupeKeyService,
    duplicateDetectionService?: DuplicateDetectionServiceInterface // Story 4.1: Background duplicate detection
  ) {
    super('ContactWorkflowService', db as any);
    this.entityService = entityService;
    this.relationshipService = relationshipService;
    this.searchService = searchService;
    this.validationService = validationService;
    this.transactionManager = transactionManager;
    this.contactRelationService = contactRelationService;
    this.opikService = opikService;
    this.dedupeKeyService = dedupeKeyService;
    this.duplicateDetectionService = duplicateDetectionService;
  }

  /**
   * Set the NoteFileService (injected after construction due to initialization order)
   */
  setNoteFileService(service: NoteFileService): void {
    this.noteFileService = service;
  }

  protected async initializeService(): Promise<void> {
    // Initialize validation service if it has initialize method
    if (typeof (this.validationService as any).initialize === 'function') {
      await (this.validationService as any).initialize();
    }

    logger.info('ContactWorkflowService initialized');
  }

  /**
   * Fetch entities by their IDs using batch API (avoids N+1 query problem)
   */
  private async fetchEntitiesByIds(entityIds: string[]): Promise<Entity[]> {
    if (entityIds.length === 0) return [];

    // Use batch get for O(1) database query instead of N sequential queries
    const batchResult = await this.entityService.batchGet(entityIds);
    if (batchResult.success && batchResult.data) {
      return batchResult.data;
    }
    return [];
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
            check_only = false,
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

            // 1a. Fast O(1) hash-based duplicate lookup (if DedupeKeyService available)
            let hashMatchFound = false;
            if (this.dedupeKeyService) {
              const hashSpan = await this.opikService?.startSpan(
                traceId!,
                'hash_lookup'
              );

              // Collect all emails and phones for key generation
              const primaryEmail = contact_data.email || '';
              const primaryPhone = contact_data.phone || '';
              const allEmails = [
                primaryEmail,
                ...(contact_data.emails?.map((e) => e.address) || []),
              ].filter(Boolean);
              const allPhones = [
                primaryPhone,
                ...(contact_data.phones?.map((p) => p.number) || []),
              ].filter(Boolean);

              // Generate dedupe keys for the new contact
              const keysResult = this.dedupeKeyService.generateKeys({
                primaryEmail,
                primaryPhone,
                allEmails,
                allPhones,
              });

              // Skip if key generation failed
              if (!keysResult.success || !keysResult.data) {
                await this.opikService?.endSpan(hashSpan!);
              } else {
                // Find matches using O(1) hash lookup
                const matchResult = await this.dedupeKeyService.findMatches({
                  keys: keysResult.data,
                  limit: 10,
                });

                const hasMatches =
                  matchResult.success &&
                  matchResult.data &&
                  matchResult.data.matchedEntityIds.length > 0;

                if (hasMatches) {
                  hashMatchFound = true;
                  const matchedIds = matchResult.data!.matchedEntityIds;
                  const matchedEntities =
                    await this.fetchEntitiesByIds(matchedIds);
                  result.duplicates_found = matchedEntities;

                  // Handle auto-merge for hash matches
                  if (auto_merge && matchedEntities.length > 0) {
                    const bestMatch = matchedEntities[0];
                    const mergeSpan = await this.opikService?.startSpan(
                      traceId!,
                      'auto_merge_hash'
                    );

                    const mergeResult = await this.entityService.updateEntity({
                      id: bestMatch.id,
                      data: { ...contact_data, ...bestMatch.properties },
                      userId: user_id,
                    });

                    await this.opikService?.endSpan(mergeSpan!);

                    if (mergeResult.data) {
                      result.contact = mergeResult.data;
                      result.was_merged = true;
                      await this.opikService?.endSpan(hashSpan!);
                      await this.opikService?.endSpan(dedupSpan!);
                      await this.opikService?.endTrace(traceId!, result);
                      return result;
                    }
                  } else if (matchedEntities.length > 0) {
                    result.warnings.push(
                      `Found ${matchedEntities.length} exact duplicate(s) via hash match`
                    );
                  }
                }
                await this.opikService?.endSpan(hashSpan!);
              }
            }

            // 1b. Fallback to slower similarity-based search if no hash match found
            if (!hashMatchFound) {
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

              if (duplicateSearch.data && duplicateSearch.data.length > 0) {
                // Extract entities from search results (format: { entity, similarity })
                result.duplicates_found = duplicateSearch.data.map(
                  (r: any) => r.entity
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
                    await this.opikService?.endSpan(dedupSpan!);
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

            await this.opikService?.endSpan(dedupSpan!);
          }

          // check_only mode: return results without creating any entities
          if (check_only) {
            if (result.duplicates_found.length > 0) {
              result.requires_confirmation = true;
            }
            await this.opikService?.endTrace(traceId!, result);
            return result;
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
            // LinkedIn extension fields
            location: contact_data.location,
            profile_photo_url: contact_data.profile_photo_url,
            company_logo_url: contact_data.company_logo_url,
            headline: contact_data.headline,
            source: contact_data.source,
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

          // 2b. Generate dedupe keys for the new contact (if DedupeKeyService available)
          if (this.dedupeKeyService && result.contact.id) {
            const keyGenSpan = await this.opikService?.startSpan(
              traceId!,
              'generate_dedupe_keys'
            );

            const keyGenResult =
              await this.dedupeKeyService.generateAndSaveKeys(
                result.contact.id
              );

            if (!keyGenResult.success) {
              // Log warning but don't fail the creation
              logger.warn('Failed to generate dedupe keys for new contact', {
                contactId: result.contact.id,
                error: keyGenResult.error,
              });
              result.warnings.push('Failed to generate dedupe keys');
            }

            await this.opikService?.endSpan(keyGenSpan!);
          }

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

          // 4. Run background duplicate detection (Story 4.1, Task 4, Subtask 4.1)
          // This runs asynchronously after contact save to queue potential duplicates
          if (this.duplicateDetectionService && result.contact.id) {
            const dupCheckSpan = await this.opikService?.startSpan(
              traceId!,
              'background_duplicate_check'
            );

            // Run in background - don't block contact creation
            this.duplicateDetectionService
              .checkSingleContact({
                contact_id: result.contact.id,
                skip_recent_check: true, // Always check new contacts
                time_window_days: 90, // Check last 90 days of contacts
              })
              .then((dupResult) => {
                if (
                  dupResult.success &&
                  dupResult.data &&
                  dupResult.data.duplicates_found > 0
                ) {
                  // Subtask 4.4: Event emission for new duplicates
                  logger.info('Background duplicate check found matches', {
                    contactId: result.contact.id,
                    duplicatesFound: dupResult.data.duplicates_found,
                  });
                  // Event system can listen to this log or we can emit an event here
                  // TODO: Emit event when event system is implemented
                }
              })
              .catch((error: Error) => {
                // Don't fail contact creation if background check fails
                // Code Review Fix: Track errors for monitoring
                logger.error('Background duplicate check failed', {
                  contactId: result.contact.id,
                  error: error.message,
                  stack: error.stack,
                  operation: 'background_duplicate_check',
                });
              })
              .finally(async () => {
                await this.opikService?.endSpan(dupCheckSpan!);
              });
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
          if (options.contact_data) {
            const updateSpan = await this.opikService?.startSpan(
              traceId!,
              'update_contact_entity'
            );

            const contactUpdate = await this.entityService.updateEntity({
              id: contactId,
              data: { properties: options.contact_data },
              userId: options.user_id,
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
          if (options.add_emails) {
            for (const emailData of options.add_emails) {
              const emailEntity =
                await this.contactRelationService.createEmailEntity(
                  emailData,
                  options.user_id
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
                  options.user_id
                );
              updateResult.relations_added.push(relation);
            }
          }

          // Remove emails
          if (options.remove_emails) {
            for (const emailId of options.remove_emails) {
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
                await this.entityService.deleteEntity(emailId, options.user_id);
                updateResult.entities_removed.push(emailId);
              }
            }
          }

          // Update email properties
          if (options.update_emails) {
            for (const emailUpdate of options.update_emails) {
              // Update the Email entity's address when it changed
              if (emailUpdate.address !== undefined) {
                await this.entityService.updateEntity({
                  id: emailUpdate.id,
                  data: { properties: { address: emailUpdate.address } },
                  userId: options.user_id,
                });
              }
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
          if (options.add_phones) {
            for (const phoneData of options.add_phones) {
              const phoneEntity =
                await this.contactRelationService.createPhoneEntity(
                  phoneData,
                  options.user_id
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
                  options.user_id
                );
              updateResult.relations_added.push(relation);
            }
          }

          // Remove phones
          if (options.remove_phones) {
            for (const phoneId of options.remove_phones) {
              await this.contactRelationService.removeContactRelation(
                contactId,
                phoneId,
                'has_phone'
              );
              updateResult.relations_removed.push(phoneId);

              const isOrphaned =
                await this.contactRelationService.isEntityOrphaned(phoneId);
              if (isOrphaned) {
                await this.entityService.deleteEntity(phoneId, options.user_id);
                updateResult.entities_removed.push(phoneId);
              }
            }
          }

          // Update phone properties
          if (options.update_phones) {
            for (const phoneUpdate of options.update_phones) {
              // Update the Phone entity's number (normalized to E.164)
              // when it changed. Also refresh country when the new number
              // parses to a different region.
              if (phoneUpdate.number !== undefined) {
                const normalized = normalizePhoneToE164(phoneUpdate.number);
                const number = normalized?.e164 ?? phoneUpdate.number;
                const country = normalized?.country;
                await this.entityService.updateEntity({
                  id: phoneUpdate.id,
                  data: {
                    properties: {
                      number,
                      country: country ?? undefined,
                      country_code: country ?? undefined,
                    },
                  },
                  userId: options.user_id,
                });
              }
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
          if (options.add_video_accounts) {
            for (const videoData of options.add_video_accounts) {
              const videoEntity =
                await this.contactRelationService.createVideoAccountEntity(
                  videoData,
                  options.user_id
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
                  options.user_id
                );
              updateResult.relations_added.push(relation);
            }
          }

          // Remove video accounts
          if (options.remove_video_accounts) {
            for (const videoId of options.remove_video_accounts) {
              await this.contactRelationService.removeContactRelation(
                contactId,
                videoId,
                'has_video_account'
              );
              updateResult.relations_removed.push(videoId);

              const isOrphaned =
                await this.contactRelationService.isEntityOrphaned(videoId);
              if (isOrphaned) {
                await this.entityService.deleteEntity(videoId, options.user_id);
                updateResult.entities_removed.push(videoId);
              }
            }
          }

          // Update video account properties
          if (options.update_video_accounts) {
            for (const videoUpdate of options.update_video_accounts) {
              // Update entity properties
              await this.entityService.updateEntity({
                id: videoUpdate.id,
                data: {
                  properties: {
                    personal_link: videoUpdate.personal_link,
                    display_name: videoUpdate.display_name,
                  },
                },
                userId: options.user_id,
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

          // 5. Regenerate dedupe keys if emails or phones were modified
          const emailsOrPhonesChanged =
            options.add_emails?.length ||
            options.remove_emails?.length ||
            options.add_phones?.length ||
            options.remove_phones?.length;

          if (this.dedupeKeyService && emailsOrPhonesChanged) {
            const keyRegenSpan = await this.opikService?.startSpan(
              traceId!,
              'regenerate_dedupe_keys'
            );

            const keyRegenResult =
              await this.dedupeKeyService.regenerateKeys(contactId);

            if (!keyRegenResult.success) {
              // Log warning but don't fail the update
              logger.warn(
                'Failed to regenerate dedupe keys for updated contact',
                {
                  contactId,
                  error: keyRegenResult.error,
                }
              );
              updateResult.warnings.push('Failed to regenerate dedupe keys');
            }

            await this.opikService?.endSpan(keyRegenSpan!);
          }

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
   * Add a note to a contact atomically.
   * File write + all DB operations wrapped in a transaction with compensating cleanup.
   */
  async addNote(params: {
    contactId: string;
    content: string;
    title?: string;
    format?: 'plain' | 'markdown';
    userId?: string;
  }): Promise<ServiceResult<Entity>> {
    const { contactId, content, title, format = 'markdown', userId } = params;

    // Sanitize user-provided strings
    const sanitizedContent = stripHtmlTags(content);
    const sanitizedTitle = stripHtmlTags(title || '');
    const now = new Date().toISOString();

    // Pre-transaction reads
    const entityName = await this.resolveEntityName(contactId);
    let entityType = 'Contact';
    try {
      const parentResult = await this.entityService.getEntity(contactId);
      if (parentResult.success && parentResult.data) {
        entityType = parentResult.data.type || 'Contact';
      }
    } catch {
      /* default to Contact */
    }

    // Track file path for compensating cleanup on failure
    let writtenFilePath: string | undefined;

    try {
      const noteEntity = await this.transactionManager.withTransaction(
        async () => {
          // 1. Create KG entity to get the note ID
          const noteResult = await this.entityService.createEntity({
            type: 'Note',
            data: {
              title: sanitizedTitle,
              format,
              entity_id: contactId,
              entity_type: entityType,
              entity_name: entityName,
              created_by: userId,
            },
          });

          if (!noteResult.success || !noteResult.data) {
            throw new DatabaseError(
              `Failed to create note entity: ${noteResult.error || 'Unknown error'}`,
              { operation: 'addNote', contactId }
            );
          }

          const noteId = noteResult.data.id;

          // 2. Write .md file to disk (if NoteFileService available)
          if (this.noteFileService) {
            const metadata: NoteFileMetadata = {
              id: noteId,
              entityId: contactId,
              entityType,
              entityName,
              title: sanitizedTitle,
              createdAt: now,
              updatedAt: now,
              format,
              tags: [],
            };

            writtenFilePath = await this.noteFileService.writeNote(
              metadata,
              sanitizedContent
            );

            // 3. Update entity with file_path
            await this.entityService.updateEntity({
              id: noteId,
              data: {
                properties: {
                  ...noteResult.data.properties,
                  file_path: writtenFilePath,
                },
              },
            });
          } else {
            // Legacy mode: store content in DB
            await this.entityService.updateEntity({
              id: noteId,
              data: {
                properties: {
                  ...noteResult.data.properties,
                  content: sanitizedContent,
                },
              },
            });
          }

          // 4. Create has_note relation
          const relationResult = await this.relationshipService.createRelation({
            from: contactId,
            to: noteId,
            type: 'has_note',
            properties: {},
          });

          if (!relationResult.success) {
            throw new DatabaseError(
              `Failed to create note relation: ${relationResult.error || 'Unknown error'}`,
              { operation: 'addNote', contactId, noteId }
            );
          }

          // 5. Sync references relations for backlinks
          await this.syncReferencesRelations(noteId, sanitizedContent);

          return {
            ...noteResult.data,
            properties: {
              ...noteResult.data.properties,
              content: sanitizedContent,
              file_path: writtenFilePath,
            },
          };
        }
      );

      return { success: true, data: noteEntity };
    } catch (error) {
      // Compensating action: delete orphan file on transaction failure
      if (writtenFilePath && this.noteFileService) {
        try {
          await this.noteFileService.deleteNote(writtenFilePath);
        } catch (cleanupErr) {
          logger.warn('Failed to clean up orphan note file', {
            filePath: writtenFilePath,
            error: cleanupErr,
          });
        }
      }

      logger.error('Add note workflow failed:', error as Error);
      return {
        success: false,
        error: (error as Error).message,
        data: undefined,
      };
    }
  }

  /**
   * Update a note atomically.
   * File update + all DB operations with compensating cleanup on failure.
   */
  async updateNote(params: {
    noteId: string;
    content?: string;
    title?: string;
    format?: 'plain' | 'markdown';
    userId?: string;
  }): Promise<ServiceResult<Entity>> {
    const { noteId, userId } = params;

    // Pre-transaction: verify note exists
    const existing = await this.entityService.getEntity(noteId);
    if (!existing.success || !existing.data || existing.data.type !== 'Note') {
      return { success: false, error: 'Note not found', data: undefined };
    }

    const sanitizedContent =
      params.content !== undefined ? stripHtmlTags(params.content) : undefined;
    const sanitizedTitle =
      params.title !== undefined ? stripHtmlTags(params.title) : undefined;

    const existingProps = existing.data.properties || {};
    const filePath = existingProps.file_path;

    // Read old content for backlink diffing
    let oldContent = '';
    if (filePath && this.noteFileService) {
      try {
        const noteFile = await this.noteFileService.readNote(filePath);
        oldContent = noteFile.content;
      } catch {
        oldContent = existingProps.content || '';
      }
    } else {
      oldContent = existingProps.content || '';
    }

    let newFilePath = filePath;

    try {
      // Pre-transaction: update file on disk
      if (this.noteFileService && filePath) {
        const metaUpdates: Partial<NoteFileMetadata> = {};
        if (sanitizedTitle !== undefined) metaUpdates.title = sanitizedTitle;
        if (params.format !== undefined) metaUpdates.format = params.format;

        newFilePath = await this.noteFileService.updateNote(
          filePath,
          metaUpdates,
          sanitizedContent
        );
      }

      const result = await this.transactionManager.withTransaction(async () => {
        // Update KG entity properties
        const updateData: Record<string, any> = { ...existingProps };
        if (sanitizedTitle !== undefined) updateData.title = sanitizedTitle;
        if (params.format !== undefined) updateData.format = params.format;
        if (newFilePath && newFilePath !== filePath) {
          updateData.file_path = newFilePath;
        }

        // If no NoteFileService, store content in DB
        if (!this.noteFileService) {
          if (sanitizedContent !== undefined)
            updateData.content = sanitizedContent;
        }

        const updateResult = await this.entityService.updateEntity({
          id: noteId,
          data: { properties: updateData },
          userId,
        });

        if (!updateResult.success || !updateResult.data) {
          throw new DatabaseError(
            `Failed to update note: ${updateResult.error || 'Unknown error'}`,
            { operation: 'updateNote', noteId }
          );
        }

        // Sync references if content changed
        const finalContent =
          sanitizedContent !== undefined ? sanitizedContent : oldContent;
        if (sanitizedContent !== undefined && sanitizedContent !== oldContent) {
          await this.syncReferencesRelations(noteId, finalContent);
        }

        const updatedEntity = updateResult.data;
        return {
          ...updatedEntity,
          properties: {
            ...updatedEntity.properties,
            content:
              sanitizedContent !== undefined ? sanitizedContent : oldContent,
          },
        };
      });

      return { success: true, data: result };
    } catch (error) {
      // Compensating action: revert file if we wrote a new path
      if (
        this.noteFileService &&
        newFilePath &&
        newFilePath !== filePath &&
        filePath
      ) {
        try {
          // Best-effort: rename back
          const absNew = this.noteFileService.getAbsolutePath(newFilePath);
          const absOld = this.noteFileService.getAbsolutePath(filePath);
          const fs = await import('fs');
          fs.renameSync(absNew, absOld);
        } catch (cleanupErr) {
          logger.warn('Failed to revert note file rename', {
            newFilePath,
            oldFilePath: filePath,
            error: cleanupErr,
          });
        }
      }

      logger.error('Update note workflow failed:', error as Error);
      return {
        success: false,
        error: (error as Error).message,
        data: undefined,
      };
    }
  }

  /**
   * Resolve the display name for a parent entity (Contact or Company).
   */
  private async resolveEntityName(entityId: string): Promise<string> {
    try {
      const result = await this.entityService.getEntity(entityId);
      if (!result.success || !result.data) return 'Unknown';
      const props = result.data.properties || {};
      if (props.first_name || props.last_name) {
        return [props.first_name, props.last_name].filter(Boolean).join(' ');
      }
      return props.name || props.display_name || entityId;
    } catch {
      return 'Unknown';
    }
  }

  /**
   * Sync `references` relations for a note entity.
   * Diffs current vs previous backlinks, adds/removes relations atomically.
   */
  private async syncReferencesRelations(
    noteId: string,
    newContent: string
  ): Promise<void> {
    const newNames = extractWikiLinks(newContent);

    // Get existing references relations from this note
    const existingRefs = await this.relationshipService.queryRelations({
      from_entity_id: noteId,
      relation_type: 'references',
    });

    const existingMap = new Map<
      string,
      { id: string; display_name: string; to_entity_id: string }
    >();
    if (existingRefs.success && existingRefs.data) {
      for (const rel of existingRefs.data) {
        const displayName = rel.properties?.display_name || '';
        existingMap.set(displayName, {
          id: rel.id,
          display_name: displayName,
          to_entity_id: rel.to_entity_id,
        });
      }
    }

    // Determine which names to add and which to remove
    const newNamesSet = new Set(newNames);
    const existingNamesSet = new Set(existingMap.keys());

    const toAdd = newNames.filter((name) => !existingNamesSet.has(name));
    const toRemove = [...existingMap.entries()].filter(
      ([name]) => !newNamesSet.has(name)
    );

    // Resolve new names to entity IDs via search
    for (const name of toAdd) {
      try {
        const searchResult = await this.searchService.searchByName(name);

        if (
          searchResult.success &&
          searchResult.data &&
          searchResult.data.length > 0
        ) {
          const entity = searchResult.data[0];
          await this.relationshipService.createRelation({
            from: noteId,
            to: entity.id,
            type: 'references',
            properties: { display_name: name },
          });
        }
      } catch (err) {
        logger.warn('Failed to resolve backlink for name', {
          name,
          error: err,
        });
      }
    }

    // Remove stale references relations
    for (const [, rel] of toRemove) {
      try {
        await this.relationshipService.deleteRelation(rel.id);
      } catch (err) {
        logger.warn('Failed to remove stale references relation', {
          relationId: rel.id,
          error: err,
        });
      }
    }
  }
}
