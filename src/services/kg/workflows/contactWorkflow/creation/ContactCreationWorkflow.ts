// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable complexity, sonarjs/cognitive-complexity, max-lines-per-function, max-depth -- createContact orchestrates dedupe + creation + relations + background checks; named-stage decomposition is queued for Phase 2.4b */
/**
 * Contact creation sub-service.
 *
 * Owns `createContact` (the deduplication-aware contact creation pipeline)
 * extracted from the monolithic `ContactWorkflowService` in Phase 2.4a.
 * Behaviour, logging, span/trace names, and error semantics are preserved
 * verbatim — this is a structural move only.
 */

import type {
  ServiceResult,
  DuplicateDetectionServiceInterface,
} from '../../../../../types/services';
import type { Entity } from '../../../EntityService.types';
import type { Relation } from '../../../RelationshipService.types';
import type { TransactionManager } from '../../../TransactionManager';
import type { ValidationService } from '../../../ValidationService';
import type { OpikService } from '../../../integrations/OpikService';
import type { DedupeKeyService } from '../../deduplication/DedupeKeyService';
import type { EntityService } from '../../../EntityServiceFacade';
import { logger } from '../../../../../utils/logger';
import { DatabaseError } from '../../../../../utils/errors';
import type {
  ContactCreationWorkflowOptions,
  ContactCreationResult,
} from '../ContactWorkflowFacade.types';
import type { ContactCreationWorkflowServices } from './ContactCreationWorkflow.types';

// Minimal structural types matching the methods this workflow actually
// calls. They give Sonar S6326 / @typescript-eslint/await-thenable a real
// Promise return type instead of awaiting `any`. The constructor still
// receives `any` from `ContactCreationWorkflowServices` (Phase 3.1
// deferral); structural compatibility lets the assignment stay loose.
interface SearchServiceLike {
  findDuplicates(
    options: unknown,
    context?: unknown
  ): Promise<ServiceResult<any[]>>;
}

interface ContactRelationServiceLike {
  createContactRelations(contact: Entity, userId?: string): Promise<Relation[]>;
}

export class ContactCreationWorkflow {
  private readonly entityService: EntityService;
  private readonly searchService: SearchServiceLike;
  private readonly transactionManager: TransactionManager;
  private readonly validationService: ValidationService;
  private readonly contactRelationService: ContactRelationServiceLike;
  private readonly opikService?: OpikService;
  private readonly dedupeKeyService?: DedupeKeyService;
  private readonly duplicateDetectionService?: DuplicateDetectionServiceInterface;

  constructor(services: ContactCreationWorkflowServices) {
    this.entityService = services.entityService;
    this.searchService = services.searchService;
    this.transactionManager = services.transactionManager;
    this.validationService = services.validationService;
    this.contactRelationService = services.contactRelationService;
    this.opikService = services.opikService;
    this.dedupeKeyService = services.dedupeKeyService;
    this.duplicateDetectionService = services.duplicateDetectionService;
  }

  /**
   * Opik trace/span guards. Wraps the optional `opikService` so call sites
   * never `await` an `undefined` (Sonar S6326 / @typescript-eslint/await-
   * thenable). When no Opik provider is configured, every helper resolves
   * to `undefined`/void and downstream span IDs propagate as `undefined`,
   * which the same helpers safely no-op on.
   */
  private async opikStartTrace(
    name: string,
    metadata?: Record<string, unknown>
  ): Promise<string | undefined> {
    if (!this.opikService) return undefined;
    return this.opikService.startTrace(name, metadata);
  }

  private async opikStartSpan(
    parentTraceId: string | undefined,
    name: string
  ): Promise<string | undefined> {
    if (!this.opikService || !parentTraceId) return undefined;
    return this.opikService.startSpan(parentTraceId, name);
  }

  private async opikEndSpan(spanId: string | undefined): Promise<void> {
    if (!this.opikService || !spanId) return;
    await this.opikService.endSpan(spanId);
  }

  private async opikEndTrace(
    traceId: string | undefined,
    result?: unknown,
    error?: string
  ): Promise<void> {
    if (!this.opikService || !traceId) return;
    await this.opikService.endTrace(traceId, result, error);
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
    const traceId = await this.opikStartTrace(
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
      const validationSpan = await this.opikStartSpan(traceId,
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

      await this.opikEndSpan(validationSpan);

      if (!validationResult.isValid) {
        await this.opikEndTrace(traceId,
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
            const dedupSpan = await this.opikStartSpan(traceId,
              'deduplication'
            );

            // 1a. Fast O(1) hash-based duplicate lookup (if DedupeKeyService available)
            let hashMatchFound = false;
            if (this.dedupeKeyService) {
              const hashSpan = await this.opikStartSpan(traceId,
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
                await this.opikEndSpan(hashSpan);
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
                    const mergeSpan = await this.opikStartSpan(traceId,
                      'auto_merge_hash'
                    );

                    const mergeResult = await this.entityService.updateEntity({
                      id: bestMatch.id,
                      data: { ...contact_data, ...bestMatch.properties },
                      userId: user_id,
                    });

                    await this.opikEndSpan(mergeSpan);

                    if (mergeResult.data) {
                      result.contact = mergeResult.data;
                      result.was_merged = true;
                      await this.opikEndSpan(hashSpan);
                      await this.opikEndSpan(dedupSpan);
                      await this.opikEndTrace(traceId, result);
                      return result;
                    }
                  } else if (matchedEntities.length > 0) {
                    result.warnings.push(
                      `Found ${matchedEntities.length} exact duplicate(s) via hash match`
                    );
                  }
                }
                await this.opikEndSpan(hashSpan);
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

                  const mergeSpan = await this.opikStartSpan(traceId,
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

                  await this.opikEndSpan(mergeSpan);

                  if (mergeResult.data) {
                    result.contact = mergeResult.data;
                    result.was_merged = true;
                    await this.opikEndSpan(dedupSpan);
                    await this.opikEndTrace(traceId, result);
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

            await this.opikEndSpan(dedupSpan);
          }

          // check_only mode: return results without creating any entities
          if (check_only) {
            if (result.duplicates_found.length > 0) {
              result.requires_confirmation = true;
            }
            await this.opikEndTrace(traceId, result);
            return result;
          }

          // 2. Create new contact
          const createSpan = await this.opikStartSpan(traceId,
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

          await this.opikEndSpan(createSpan);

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
            const keyGenSpan = await this.opikStartSpan(traceId,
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

            await this.opikEndSpan(keyGenSpan);
          }

          // 3. Create related entities and relationships
          if (create_relations) {
            const relationsSpan = await this.opikStartSpan(traceId,
              'create_relations'
            );
            const relations =
              await this.contactRelationService.createContactRelations(
                result.contact,
                user_id
              );
            result.created_relations = relations;
            await this.opikEndSpan(relationsSpan);
          }

          // 4. Run background duplicate detection (Story 4.1, Task 4, Subtask 4.1)
          // This runs asynchronously after contact save to queue potential duplicates
          if (this.duplicateDetectionService && result.contact.id) {
            const dupCheckSpan = await this.opikStartSpan(traceId,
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
                await this.opikEndSpan(dupCheckSpan);
              });
          }

          await this.opikEndTrace(traceId, result);
          return result;
        }
      );

      return { success: true, data: result };
    } catch (error) {
      await this.opikEndTrace(traceId,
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
}
