/* eslint-disable max-params, max-lines-per-function, max-lines, complexity, sonarjs/cognitive-complexity */
/**
 * Contact Workflow Service
 * Handles contact-specific workflow operations including creation, deduplication, and relation management
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import type { Entity } from '../EntityService';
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
  private opikService?: OpikService;

  constructor(
    db: DatabaseService,
    entityService: any,
    relationshipService: any,
    searchService: any,
    validationService: ValidationService,
    transactionManager: TransactionManager,
    opikService?: OpikService
  ) {
    super('ContactWorkflowService', db);
    this.entityService = entityService;
    this.relationshipService = relationshipService;
    this.searchService = searchService;
    this.validationService = validationService;
    this.transactionManager = transactionManager;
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
              result.duplicates_found = duplicateSearch.data;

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
            throw new DatabaseError(`Failed to create contact entity: ${contactResult.error || 'Unknown error'}`, {
              contactData: {
                firstName: contact_data.first_name,
                lastName: contact_data.last_name,
              },
              operation: 'createContact',
              error: contactResult.error,
            });
          }

          result.contact = contactResult.data;

          // 3. Create related entities and relationships
          if (create_relations) {
            const relationsSpan = await this.opikService?.startSpan(
              traceId!,
              'create_relations'
            );
            const relations = await this.createContactRelations(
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
   * Create all relations for a contact entity
   */
  private async createContactRelations(
    contact: Entity,
    userId?: string
  ): Promise<Relation[]> {
    const createdRelations: Relation[] = [];

    // Email relationships
    if (contact.properties.emails && Array.isArray(contact.properties.emails)) {
      for (const emailData of contact.properties.emails) {
        // Create or find Email entity
        let emailEntity: Entity;
        const existingEmailResult = await this.searchService.findByEmail(
          emailData.address
        );

        if (existingEmailResult.data && existingEmailResult.data.length > 0) {
          emailEntity = existingEmailResult.data[0];
        } else {
          const emailResult = await this.entityService.createEntity({
            type: 'Email',
            data: {
              address: emailData.address,
              type: emailData.type || 'work',
              is_verified: emailData.is_verified || false,
            },
            userId,
          });

          if (emailResult.data) {
            emailEntity = emailResult.data;
          } else {
            logger.error(
              'Failed to create email entity during contact creation',
              {
                contactId: contact.id,
                emailAddress: emailData.address,
                emailType: emailData.type,
                operation: 'createContactRelations',
                error: emailResult.error,
              }
            );
            throw new DatabaseError(
              `Failed to create email entity: ${emailResult.error || 'Unknown error'}`,
              {
                contactId: contact.id,
                emailAddress: emailData.address,
                operation: 'createContactRelations',
              }
            );
          }
        }

        // Create relationship
        const relationResult = await this.relationshipService.createRelation({
          from: contact.id,
          to: emailEntity.id,
          type: 'has_email',
          properties: {
            is_primary: emailData.is_primary || false,
            type: emailData.type || 'work',
          },
          userId,
        });

        if (relationResult.data) {
          createdRelations.push(relationResult.data);
        } else {
          logger.error(
            'Failed to create email relationship during contact creation',
            {
              contactId: contact.id,
              emailEntityId: emailEntity.id,
              emailAddress: emailData.address,
              operation: 'createContactRelations',
              error: relationResult.error,
            }
          );
          throw new DatabaseError(
            `Failed to create email relationship: ${relationResult.error || 'Unknown error'}`,
            {
              contactId: contact.id,
              emailEntityId: emailEntity.id,
              operation: 'createContactRelations',
            }
          );
        }
      }
    }

    // Single email (for backward compatibility)
    if (
      contact.properties.email &&
      typeof contact.properties.email === 'string'
    ) {
      const existingEmailResult = await this.searchService.findByEmail(
        contact.properties.email
      );
      let emailEntity: Entity;

      if (existingEmailResult.data && existingEmailResult.data.length > 0) {
        emailEntity = existingEmailResult.data[0];
      } else {
        const emailResult = await this.entityService.createEntity({
          type: 'Email',
          data: {
            address: contact.properties.email,
            type: 'work',
            is_verified: false,
          },
          userId,
        });

        if (emailResult.data) {
          emailEntity = emailResult.data;
        } else {
          logger.error(
            'Failed to create email entity for single email during contact creation',
            {
              contactId: contact.id,
              emailAddress: contact.properties.email,
              operation: 'createContactRelations',
              error: emailResult.error,
            }
          );
          throw new DatabaseError(
            `Failed to create email entity for single email: ${emailResult.error || 'Unknown error'}`,
            {
              contactId: contact.id,
              emailAddress: contact.properties.email,
              operation: 'createContactRelations',
            }
          );
        }
      }

      const relationResult = await this.relationshipService.createRelation({
        from: contact.id,
        to: emailEntity.id,
        type: 'has_email',
        properties: { is_primary: true, type: 'work' },
        userId,
      });

      if (relationResult.data) {
        createdRelations.push(relationResult.data);
      } else {
        logger.error(
          'Failed to create single email relationship during contact creation',
          {
            contactId: contact.id,
            emailEntityId: emailEntity.id,
            emailAddress: contact.properties.email,
            operation: 'createContactRelations',
            error: relationResult.error,
          }
        );
        throw new DatabaseError(
          `Failed to create single email relationship: ${relationResult.error || 'Unknown error'}`,
          {
            contactId: contact.id,
            emailEntityId: emailEntity.id,
            operation: 'createContactRelations',
          }
        );
      }
    }

    // Phone relationships
    if (contact.properties.phones && Array.isArray(contact.properties.phones)) {
      for (const phoneData of contact.properties.phones) {
        const phoneResult = await this.entityService.createEntity({
          type: 'Phone',
          data: {
            number: phoneData.number,
            type: phoneData.type || 'work',
            country_code: phoneData.country_code,
          },
          userId,
        });

        if (phoneResult.data) {
          const relationResult = await this.relationshipService.createRelation({
            from: contact.id,
            to: phoneResult.data.id,
            type: 'has_phone',
            properties: {
              is_primary: phoneData.is_primary || false,
              type: phoneData.type || 'work',
            },
            userId,
          });

          if (relationResult.data) {
            createdRelations.push(relationResult.data);
          } else {
            logger.error(
              'Failed to create phone relationship during contact creation',
              {
                contactId: contact.id,
                phoneEntityId: phoneResult.data.id,
                phoneNumber: phoneData.number,
                operation: 'createContactRelations',
                error: relationResult.error,
              }
            );
            throw new DatabaseError(
              `Failed to create phone relationship: ${relationResult.error || 'Unknown error'}`,
              {
                contactId: contact.id,
                phoneEntityId: phoneResult.data.id,
                operation: 'createContactRelations',
              }
            );
          }
        } else {
          logger.error(
            'Failed to create phone entity during contact creation',
            {
              contactId: contact.id,
              phoneNumber: phoneData.number,
              phoneType: phoneData.type,
              operation: 'createContactRelations',
              error: phoneResult.error,
            }
          );
          throw new DatabaseError(
            `Failed to create phone entity: ${phoneResult.error || 'Unknown error'}`,
            {
              contactId: contact.id,
              phoneNumber: phoneData.number,
              operation: 'createContactRelations',
            }
          );
        }
      }
    }

    // Single phone (for backward compatibility)
    if (
      contact.properties.phone &&
      typeof contact.properties.phone === 'string'
    ) {
      const phoneResult = await this.entityService.createEntity({
        type: 'Phone',
        data: {
          number: contact.properties.phone,
          type: 'work',
        },
        userId,
      });

      if (phoneResult.data) {
        const relationResult = await this.relationshipService.createRelation({
          from: contact.id,
          to: phoneResult.data.id,
          type: 'has_phone',
          properties: { is_primary: true, type: 'work' },
          userId,
        });

        if (relationResult.data) {
          createdRelations.push(relationResult.data);
        } else {
          logger.error(
            'Failed to create single phone relationship during contact creation',
            {
              contactId: contact.id,
              phoneEntityId: phoneResult.data.id,
              phoneNumber: contact.properties.phone,
              operation: 'createContactRelations',
              error: relationResult.error,
            }
          );
          throw new DatabaseError(
            `Failed to create single phone relationship: ${relationResult.error || 'Unknown error'}`,
            {
              contactId: contact.id,
              phoneEntityId: phoneResult.data.id,
              operation: 'createContactRelations',
            }
          );
        }
      } else {
        logger.error(
          'Failed to create single phone entity during contact creation',
          {
            contactId: contact.id,
            phoneNumber: contact.properties.phone,
            operation: 'createContactRelations',
            error: phoneResult.error,
          }
        );
        throw new DatabaseError(
          `Failed to create single phone entity: ${phoneResult.error || 'Unknown error'}`,
          {
            contactId: contact.id,
            phoneNumber: contact.properties.phone,
            operation: 'createContactRelations',
          }
        );
      }
    }

    // Video account relationships (if provided in video_accounts array)
    if (
      contact.properties.video_accounts &&
      Array.isArray(contact.properties.video_accounts)
    ) {
      for (const videoData of contact.properties.video_accounts) {
        // Create VideoConferenceAccount entity
        const videoResult = await this.entityService.createEntity({
          type: 'VideoConferenceAccount',
          data: {
            platform: videoData.platform,
            account_id: videoData.account_id,
            personal_link: videoData.personal_link,
            display_name: videoData.display_name,
            type: videoData.type || 'work',
            is_active: true,
          },
          userId,
        });

        if (videoResult.data) {
          // Create relationship
          const relationResult = await this.relationshipService.createRelation({
            from: contact.id,
            to: videoResult.data.id,
            type: 'has_video_account',
            properties: {
              is_primary: videoData.is_primary || false,
              type: videoData.type || 'work',
            },
            userId,
          });

          if (relationResult.data) {
            createdRelations.push(relationResult.data);
          } else {
            logger.error(
              'Failed to create video account relationship during contact creation',
              {
                contactId: contact.id,
                videoAccountId: videoResult.data.id,
                platform: videoData.platform,
                operation: 'createContactRelations',
                error: relationResult.error,
              }
            );
            throw new DatabaseError(
              `Failed to create video account relationship: ${relationResult.error || 'Unknown error'}`,
              {
                contactId: contact.id,
                videoAccountId: videoResult.data.id,
                operation: 'createContactRelations',
              }
            );
          }
        } else {
          logger.error(
            'Failed to create video account entity during contact creation',
            {
              contactId: contact.id,
              platform: videoData.platform,
              accountId: videoData.account_id,
              operation: 'createContactRelations',
              error: videoResult.error,
            }
          );
          throw new DatabaseError(
            `Failed to create video account entity: ${videoResult.error || 'Unknown error'}`,
            {
              contactId: contact.id,
              platform: videoData.platform,
              operation: 'createContactRelations',
            }
          );
        }
      }
    }

    // Meeting relationships (legacy support for meetingIds array)
    if (
      contact.properties.meetingIds &&
      Array.isArray(contact.properties.meetingIds)
    ) {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      for (const _meetingData of contact.properties.meetingIds) {
        // Assume meeting entities already exist
        // Create relationship to existing meeting
      }
    }

    // Tag relationships
    if (contact.properties.tags && Array.isArray(contact.properties.tags)) {
      for (const tagName of contact.properties.tags) {
        // Find or create tag
        const tagSearch = await this.searchService.searchByName(tagName, 'Tag');

        let tagEntity: Entity;
        if (tagSearch.data && tagSearch.data.length > 0) {
          tagEntity = tagSearch.data[0];
        } else {
          // Create new tag
          const tagResult = await this.entityService.createEntity({
            type: 'Tag',
            data: {
              name: tagName,
              color: this.generateTagColor(tagName),
            },
            userId,
          });

          if (tagResult.data) {
            tagEntity = tagResult.data;
          } else {
            continue;
          }
        }

        // Create tag relationship
        const relationResult = await this.relationshipService.createRelation({
          from: contact.id,
          to: tagEntity.id,
          type: 'tagged_with',
          properties: {},
          userId,
        });

        if (relationResult.data) {
          createdRelations.push(relationResult.data);
        }
      }
    }

    // Company extraction from email domain (if no company provided)
    let extractedCompanyDomain: string | null = null;
    let companySuggestions: Entity[] = [];

    if (!contact.properties.company) {
      // Try to extract company from primary email
      const primaryEmail =
        contact.properties.emails?.find((e: any) => e.isPrimary || e.is_primary)
          ?.value ||
        contact.properties.emails?.[0]?.value ||
        contact.properties.email;

      if (primaryEmail && typeof primaryEmail === 'string') {
        const emailParts = primaryEmail.split('@');
        if (emailParts.length === 2) {
          extractedCompanyDomain = emailParts[1];

          // Search for companies by domain
          const domainSearchResult =
            await this.searchService.findCompanyByDomain(
              extractedCompanyDomain
            );

          if (domainSearchResult.data && domainSearchResult.data.length > 0) {
            companySuggestions = domainSearchResult.data;
            logger.info('Company suggestions found from email domain', {
              domain: extractedCompanyDomain,
              count: companySuggestions.length,
              companies: companySuggestions.map((c) => c.name),
            });

            // TODO: Return these suggestions for user confirmation
            // For now, we just log them and don't auto-create the relationship
          }
        }
      }
    }

    // Company relationship (ALWAYS RUNS AS LAST STEP)
    // Priority: company_id > company name > skip
    // TODO: Consider refactoring this entire file (1,548 lines) - see CONTACTWORKFLOWSERVICE_DECOMPOSITION_ANALYSIS.md
    const companyRelation = await this.createCompanyRelation(
      contact,
      {
        company_id: contact.properties.company_id,
        company: contact.properties.company,
        job_title: contact.properties.job_title,
        industry: contact.properties.industry,
        start_date: contact.properties.start_date,
      },
      userId
    );

    if (companyRelation) {
      createdRelations.push(companyRelation);
    }

    return createdRelations;
  }

  /**
   * Create company relationship for a contact
   * Priority: company_id > company name search > skip
   */
  private async createCompanyRelation(
    contact: Entity,
    companyData: {
      company_id?: string;
      company?: string;
      job_title?: string;
      industry?: string;
      start_date?: string;
    },
    userId?: string
  ): Promise<Relation | null> {
    // Priority 1: Use company_id if provided (user selected existing company)
    if (companyData.company_id) {
      const companyResult = await this.entityService.getEntity(
        companyData.company_id
      );
      if (companyResult.data?.type === 'Company') {
        logger.info('Using company selected by user', {
          contactId: contact.id,
          companyId: companyData.company_id,
          companyName: companyResult.data.name,
        });
        return this.createWorksAtRelation(
          contact,
          companyResult.data,
          companyData.job_title,
          companyData.start_date,
          userId
        );
      }
      logger.warn('Company ID provided but company not found', {
        contactId: contact.id,
        companyId: companyData.company_id,
      });
    }

    // Priority 2: Search by name with confidence threshold
    if (companyData.company?.trim()) {
      const company = await this.findOrCreateCompany(
        companyData.company,
        companyData.industry,
        userId
      );
      if (company) {
        return this.createWorksAtRelation(
          contact,
          company,
          companyData.job_title,
          companyData.start_date,
          userId
        );
      }
    }

    return null;
  }

  /**
   * Find existing company or create new one with confidence threshold
   */
  private async findOrCreateCompany(
    companyName: string,
    industry?: string,
    userId?: string
  ): Promise<Entity | null> {
    // Use exact name matching for companies to prevent duplicates
    // searchByName returns Entity[] without similarity scores, so we check for exact matches
    const searchResult = await this.searchService.searchByName(
      companyName,
      'Company'
    );

    if (searchResult.data?.length > 0) {
      // Find exact matches (case-insensitive)
      const exactMatches = searchResult.data.filter(
        (c: any) =>
          c.name?.toLowerCase().trim() === companyName.toLowerCase().trim()
      );

      if (exactMatches.length === 1) {
        logger.info('Found exact company match', {
          companyName,
          companyId: exactMatches[0].id,
        });
        return exactMatches[0];
      }

      if (exactMatches.length > 1) {
        logger.warn('Multiple exact company matches, using first', {
          companyName,
          matchCount: exactMatches.length,
        });
        return exactMatches[0];
      }

      logger.info('No exact company match found, creating new', {
        companyName,
        partialMatches: searchResult.data.length,
      });
    }

    // Create new company if no high-confidence match
    const result = await this.entityService.createEntity({
      type: 'Company',
      data: {
        name: companyName,
        industry: industry || '',
      },
      userId,
    });

    if (result.data) {
      logger.info('Created new company', {
        companyName,
        companyId: result.data.id,
      });
      return result.data;
    }

    logger.error('Failed to create company', {
      companyName,
      error: result.error,
    });
    return null;
  }

  /**
   * Create works_at relationship between contact and company
   */
  private async createWorksAtRelation(
    contact: Entity,
    company: Entity,
    jobTitle?: string,
    startDate?: string,
    userId?: string
  ): Promise<Relation | null> {
    const result = await this.relationshipService.createRelation({
      from: contact.id,
      to: company.id,
      type: 'works_at',
      properties: {
        title: jobTitle || '',
        start_date: startDate || new Date().toISOString(),
      },
      userId,
    });

    if (result.data) {
      logger.info('Created works_at relationship', {
        contactId: contact.id,
        companyId: company.id,
        relationId: result.data.id,
        jobTitle: jobTitle || 'N/A',
      });
      return result.data;
    }

    logger.error('Failed to create works_at relationship', {
      contactId: contact.id,
      companyId: company.id,
      error: result.error,
    });
    return null;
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
              data: options.contact_data,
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
              const emailEntity = await this.createEmailEntity(
                emailData,
                options.user_id
              );
              updateResult.entities_added.push(emailEntity);

              const relation = await this.createContactRelation(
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
              await this.removeContactRelation(contactId, emailId, 'has_email');
              updateResult.relations_removed.push(emailId);

              // Check if email is orphaned (no other relationships)
              const isOrphaned = await this.isEntityOrphaned(emailId);
              if (isOrphaned) {
                await this.entityService.deleteEntity({
                  id: emailId,
                  userId: options.user_id,
                });
                updateResult.entities_removed.push(emailId);
              }
            }
          }

          // Update email properties
          if (options.update_emails) {
            for (const emailUpdate of options.update_emails) {
              await this.updateContactRelationProperties(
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
              const phoneEntity = await this.createPhoneEntity(
                phoneData,
                options.user_id
              );
              updateResult.entities_added.push(phoneEntity);

              const relation = await this.createContactRelation(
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
              await this.removeContactRelation(contactId, phoneId, 'has_phone');
              updateResult.relations_removed.push(phoneId);

              const isOrphaned = await this.isEntityOrphaned(phoneId);
              if (isOrphaned) {
                await this.entityService.deleteEntity({
                  id: phoneId,
                  userId: options.user_id,
                });
                updateResult.entities_removed.push(phoneId);
              }
            }
          }

          // Update phone properties
          if (options.update_phones) {
            for (const phoneUpdate of options.update_phones) {
              await this.updateContactRelationProperties(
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
              const videoEntity = await this.createVideoAccountEntity(
                videoData,
                options.user_id
              );
              updateResult.entities_added.push(videoEntity);

              const relation = await this.createContactRelation(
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
              await this.removeContactRelation(
                contactId,
                videoId,
                'has_video_account'
              );
              updateResult.relations_removed.push(videoId);

              const isOrphaned = await this.isEntityOrphaned(videoId);
              if (isOrphaned) {
                await this.entityService.deleteEntity({
                  id: videoId,
                  userId: options.user_id,
                });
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
                  personal_link: videoUpdate.personal_link,
                  display_name: videoUpdate.display_name,
                },
                userId: options.user_id,
              });

              // Update relation properties
              await this.updateContactRelationProperties(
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
   * Helper: Create email entity
   */
  private async createEmailEntity(
    emailData: any,
    userId?: string
  ): Promise<Entity> {
    const result = await this.entityService.createEntity({
      type: 'Email',
      name: emailData.address,
      data: {
        address: emailData.address,
        type: emailData.type || 'work',
        is_verified: emailData.is_verified || false,
      },
      userId,
    });

    if (!result.success) {
      logger.error('Failed to create email entity in helper method', {
        emailAddress: emailData.address,
        operation: 'createEmailEntity',
        error: result.error,
      });
      throw new DatabaseError(`Failed to create email: ${result.error}`, {
        emailAddress: emailData.address,
        operation: 'createEmailEntity',
        error: result.error,
      });
    }

    return result.data!;
  }

  /**
   * Helper: Create phone entity
   */
  private async createPhoneEntity(
    phoneData: any,
    userId?: string
  ): Promise<Entity> {
    const result = await this.entityService.createEntity({
      type: 'Phone',
      name: phoneData.number,
      data: {
        number: phoneData.number,
        type: phoneData.type || 'work',
        country_code: phoneData.country_code,
      },
      userId,
    });

    if (!result.success) {
      logger.error('Failed to create phone entity in helper method', {
        phoneNumber: phoneData.number,
        operation: 'createPhoneEntity',
        error: result.error,
      });
      throw new DatabaseError(`Failed to create phone: ${result.error}`, {
        phoneNumber: phoneData.number,
        operation: 'createPhoneEntity',
        error: result.error,
      });
    }

    return result.data!;
  }

  /**
   * Helper: Create video account entity
   */
  private async createVideoAccountEntity(
    videoData: any,
    userId?: string
  ): Promise<Entity> {
    const result = await this.entityService.createEntity({
      type: 'VideoConferenceAccount',
      name: `${videoData.platform}: ${videoData.account_id}`,
      data: {
        platform: videoData.platform,
        account_id: videoData.account_id,
        personal_link: videoData.personal_link,
        display_name: videoData.display_name,
        type: videoData.type || 'work',
        is_active: true,
      },
      userId,
    });

    if (!result.success) {
      logger.error('Failed to create video account entity in helper method', {
        platform: videoData.platform,
        accountId: videoData.account_id,
        operation: 'createVideoAccountEntity',
        error: result.error,
      });
      throw new DatabaseError(
        `Failed to create video account: ${result.error}`,
        {
          platform: videoData.platform,
          accountId: videoData.account_id,
          operation: 'createVideoAccountEntity',
          error: result.error,
        }
      );
    }

    return result.data!;
  }

  /**
   * Helper: Create contact relation
   */
  private async createContactRelation(
    fromId: string,
    toId: string,
    type: string,
    properties: any,
    userId?: string
  ): Promise<Relation> {
    const result = await this.relationshipService.createRelation({
      from: fromId,
      to: toId,
      type,
      properties,
      userId,
    });

    if (!result.success) {
      logger.error('Failed to create relation in helper method', {
        fromId,
        toId,
        relationType: type,
        operation: 'createContactRelation',
        error: result.error,
      });
      throw new DatabaseError(`Failed to create relation: ${result.error}`, {
        fromId,
        toId,
        relationType: type,
        operation: 'createContactRelation',
        error: result.error,
      });
    }

    return result.data!;
  }

  /**
   * Helper: Remove contact relation
   */
  private async removeContactRelation(
    fromId: string,
    toId: string,
    type: string
  ): Promise<void> {
    const relationsResult = await this.relationshipService.getRelations(fromId);

    if (!relationsResult.success || !relationsResult.data) {
      logger.error('Failed to get relations when removing contact relation', {
        fromId,
        toId,
        relationType: type,
        operation: 'removeContactRelation',
        error: relationsResult.error,
      });
      throw new DatabaseError(
        `Failed to get relations: ${relationsResult.error}`,
        {
          fromId,
          toId,
          relationType: type,
          operation: 'removeContactRelation',
          error: relationsResult.error,
        }
      );
    }

    const relation = relationsResult.data.find(
      (r: any) => r.to_entity_id === toId && r.relation_type === type
    );

    if (relation) {
      const result = await this.relationshipService.deleteRelation({
        id: relation.id,
      });
      if (!result.success) {
        logger.error(
          'Failed to delete relation when removing contact relation',
          {
            relationId: relation.id,
            fromId,
            toId,
            relationType: type,
            operation: 'removeContactRelation',
            error: result.error,
          }
        );
        throw new DatabaseError(`Failed to delete relation: ${result.error}`, {
          relationId: relation.id,
          fromId,
          toId,
          relationType: type,
          operation: 'removeContactRelation',
          error: result.error,
        });
      }
    }
  }

  /**
   * Helper: Check if entity is orphaned (has no relationships)
   */
  private async isEntityOrphaned(entityId: string): Promise<boolean> {
    const relationsResult =
      await this.relationshipService.getRelationsByEntity(entityId);

    if (!relationsResult.success) {
      logger.error('Failed to check orphan status for entity', {
        entityId,
        operation: 'isEntityOrphaned',
        error: relationsResult.error,
      });
      throw new DatabaseError(
        `Failed to check orphan status: ${relationsResult.error}`,
        {
          entityId,
          operation: 'isEntityOrphaned',
          error: relationsResult.error,
        }
      );
    }

    return relationsResult.data?.length === 0;
  }

  /**
   * Helper: Update contact relation properties
   */
  private async updateContactRelationProperties(
    fromId: string,
    toId: string,
    type: string,
    properties: any
  ): Promise<Relation> {
    const relationsResult = await this.relationshipService.getRelations(fromId);

    if (!relationsResult.success || !relationsResult.data) {
      logger.error(
        'Failed to get relations when updating contact relation properties',
        {
          fromId,
          toId,
          relationType: type,
          operation: 'updateContactRelationProperties',
          error: relationsResult.error,
        }
      );
      throw new DatabaseError(
        `Failed to get relations: ${relationsResult.error}`,
        {
          fromId,
          toId,
          relationType: type,
          operation: 'updateContactRelationProperties',
          error: relationsResult.error,
        }
      );
    }

    const relation = relationsResult.data.find(
      (r: any) => r.to_entity_id === toId && r.relation_type === type
    );

    if (!relation) {
      logger.error(
        'Relation not found when updating contact relation properties',
        {
          fromId,
          toId,
          relationType: type,
          operation: 'updateContactRelationProperties',
        }
      );
      throw new ValidationError(
        `Relation not found: ${fromId} -> ${toId} (${type})`,
        {
          fromId,
          toId,
          relationType: type,
          operation: 'updateContactRelationProperties',
        }
      );
    }

    const result = await this.relationshipService.updateRelation({
      id: relation.id,
      properties: { ...relation.properties, ...properties },
    });

    if (!result.success) {
      logger.error('Failed to update relation properties', {
        relationId: relation.id,
        fromId,
        toId,
        relationType: type,
        operation: 'updateContactRelationProperties',
        error: result.error,
      });
      throw new DatabaseError(`Failed to update relation: ${result.error}`, {
        relationId: relation.id,
        fromId,
        toId,
        relationType: type,
        operation: 'updateContactRelationProperties',
        error: result.error,
      });
    }

    return result.data!;
  }

  /**
   * Generate a color for a tag based on its name
   */
  private generateTagColor(tagName: string): string {
    const colors = [
      '#FF6B6B',
      '#4ECDC4',
      '#45B7D1',
      '#96CEB4',
      '#FFEAA7',
      '#DDA0DD',
      '#98D8C8',
      '#F7DC6F',
      '#BB8FCE',
      '#85C1E9',
    ];
    const index =
      tagName.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0) %
      colors.length;
    return colors[index];
  }
}
