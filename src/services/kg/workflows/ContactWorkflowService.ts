/* eslint-disable max-params, max-lines-per-function, complexity, sonarjs/cognitive-complexity */
/**
 * Contact Workflow Service
 * Handles contact-specific workflow operations including creation, deduplication, and relation management
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import type { Entity, CreateEntityOptions } from '../EntityService';
import type { Relation, CreateRelationOptions } from '../RelationshipService';
import { TransactionManager } from '../TransactionManager';
import { ValidationService } from '../ValidationService';
import type { OpikService } from '../integrations/OpikService';
import { logger } from '../../../utils/logger';

// Contact workflow types
export interface ContactCreationWorkflowOptions {
  contact_data: {
    first_name: string;
    last_name: string;
    // Email fields - accept both formats
    email?: string;
    emails?: Array<{ address: string; type?: string; is_primary?: boolean; is_verified?: boolean }>;
    // Phone fields - accept both formats
    phone?: string;
    phones?: Array<{ number: string; type?: string; is_primary?: boolean; country_code?: string }>;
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

      const result = await this.transactionManager.executeWithRetry(
        async () => {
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
            };

            const duplicateSearch =
              await this.searchService.findDuplicateContacts(
                duplicateSearchData
              );

            await this.opikService?.endSpan(dedupSpan!);

            if (duplicateSearch.data && duplicateSearch.data.length > 0) {
              result.duplicates_found = duplicateSearch.data;

              if (auto_merge) {
                // Auto-merge with highest confidence duplicate
                const bestMatch = duplicateSearch.data.reduce(
                  (best, current) =>
                    (current.confidence || 0) > (best.confidence || 0)
                      ? current
                      : best
                );

                const mergeSpan = await this.opikService?.startSpan(
                  traceId!,
                  'auto_merge'
                );

                const mergeResult = await this.entityService.updateEntity(
                  bestMatch.id,
                  {
                    ...contact_data,
                    properties: {
                      ...bestMatch.properties,
                      ...contact_data.properties,
                    },
                  },
                  { userId: user_id }
                );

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
            // Accept job_title OR title (frontend uses job_title, some legacy code uses title)
            title: contact_data.title || contact_data.job_title,
            job_title: contact_data.job_title || contact_data.title,
            company: contact_data.company,
            linkedin_url: contact_data.linkedin_url,
            // Pass through any additional fields from frontend
            notes: contact_data.notes,
            tags: contact_data.tags,
            meetingIds: contact_data.meetingIds || contact_data.meeting_ids,
            // Spread any other properties
            ...contact_data.properties,
          };

          const contactResult = await this.entityService.createEntity(
            'Contact',
            contactProperties,
            { userId: user_id } as CreateEntityOptions
          );

          await this.opikService?.endSpan(createSpan!);

          if (!contactResult.data) {
            throw new Error('Failed to create contact entity');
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
          const emailResult = await this.entityService.createEntity(
            'Email',
            {
              address: emailData.address,
              type: emailData.type || 'work',
              is_verified: emailData.is_verified || false,
            },
            { userId } as CreateEntityOptions
          );

          if (emailResult.data) {
            emailEntity = emailResult.data;
          } else {
            continue;
          }
        }

        // Create relationship
        const relationResult = await this.relationshipService.createRelation(
          contact.id,
          emailEntity.id,
          'has_email',
          {
            is_primary: emailData.is_primary || false,
            type: emailData.type || 'work',
          },
          { userId } as CreateRelationOptions
        );

        if (relationResult.data) {
          createdRelations.push(relationResult.data);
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
        const emailResult = await this.entityService.createEntity(
          'Email',
          {
            address: contact.properties.email,
            type: 'work',
            is_verified: false,
          },
          { userId } as CreateEntityOptions
        );

        if (emailResult.data) {
          emailEntity = emailResult.data;
        } else {
          return createdRelations;
        }
      }

      const relationResult = await this.relationshipService.createRelation(
        contact.id,
        emailEntity.id,
        'has_email',
        { is_primary: true, type: 'work' },
        { userId } as CreateRelationOptions
      );

      if (relationResult.data) {
        createdRelations.push(relationResult.data);
      }
    }

    // Phone relationships
    if (contact.properties.phones && Array.isArray(contact.properties.phones)) {
      for (const phoneData of contact.properties.phones) {
        const phoneResult = await this.entityService.createEntity(
          'Phone',
          {
            number: phoneData.number,
            type: phoneData.type || 'work',
            country_code: phoneData.country_code,
          },
          { userId } as CreateEntityOptions
        );

        if (phoneResult.data) {
          const relationResult = await this.relationshipService.createRelation(
            contact.id,
            phoneResult.data.id,
            'has_phone',
            {
              is_primary: phoneData.is_primary || false,
              type: phoneData.type || 'work',
            },
            { userId } as CreateRelationOptions
          );

          if (relationResult.data) {
            createdRelations.push(relationResult.data);
          }
        }
      }
    }

    // Single phone (for backward compatibility)
    if (
      contact.properties.phone &&
      typeof contact.properties.phone === 'string'
    ) {
      const phoneResult = await this.entityService.createEntity(
        'Phone',
        {
          number: contact.properties.phone,
          type: 'work',
        },
        { userId } as CreateEntityOptions
      );

      if (phoneResult.data) {
        const relationResult = await this.relationshipService.createRelation(
          contact.id,
          phoneResult.data.id,
          'has_phone',
          { is_primary: true, type: 'work' },
          { userId } as CreateRelationOptions
        );

        if (relationResult.data) {
          createdRelations.push(relationResult.data);
        }
      }
    }

    // Meeting relationships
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
          const tagResult = await this.entityService.createEntity(
            'Tag',
            {
              name: tagName,
              color: this.generateTagColor(tagName),
            },
            { userId } as CreateEntityOptions
          );

          if (tagResult.data) {
            tagEntity = tagResult.data;
          } else {
            continue;
          }
        }

        // Create tag relationship
        const relationResult = await this.relationshipService.createRelation(
          contact.id,
          tagEntity.id,
          'tagged_with',
          {},
          { userId } as CreateRelationOptions
        );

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

    // Company relationship
    if (contact.properties.company) {
      // Search for existing company
      const companySearch = await this.searchService.searchByName(
        contact.properties.company,
        'Company'
      );

      let companyEntity: Entity;
      if (companySearch.data && companySearch.data.length > 0) {
        companyEntity = companySearch.data[0];
      } else {
        // Create new company
        const companyResult = await this.entityService.createEntity(
          'Company',
          {
            name: contact.properties.company,
            industry: contact.properties.industry || '',
          },
          { userId } as CreateEntityOptions
        );

        if (companyResult.data) {
          companyEntity = companyResult.data;
        } else {
          return createdRelations;
        }
      }

      // Create works_at relationship
      const relationResult = await this.relationshipService.createRelation(
        contact.id,
        companyEntity.id,
        'works_at',
        {
          title: contact.properties.title || '',
          start_date: contact.properties.start_date || new Date().toISOString(),
        },
        { userId } as CreateRelationOptions
      );

      if (relationResult.data) {
        createdRelations.push(relationResult.data);
      }
    }

    return createdRelations;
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
