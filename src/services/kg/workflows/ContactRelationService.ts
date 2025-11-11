/* eslint-disable max-lines-per-function, max-lines, max-depth, complexity, sonarjs/cognitive-complexity, security/detect-object-injection */
/**
 * Contact Relation Service
 * Handles relationship management for contacts including emails, phones, companies, video accounts, and tags
 * Extracted from ContactWorkflowService to follow Single Responsibility Principle
 */

import { BaseService } from '../../BaseService';
import type { DatabaseService } from '../../../types/services';
import type { Entity, EntityService } from '../EntityService';
import type { Relation, RelationshipService } from '../RelationshipService';
import type { SearchService } from '../SearchService';
import { logger } from '../../../utils/logger';
import { DatabaseError, ValidationError } from '../../../utils/errors';

/**
 * Contact Relation Service
 * Manages all relationship operations for contact entities
 */
export class ContactRelationService extends BaseService {
  private entityService: EntityService;
  private relationshipService: RelationshipService;
  private searchService: SearchService;

  constructor(
    db: DatabaseService,
    entityService: EntityService,
    relationshipService: RelationshipService,
    searchService: SearchService
  ) {
    super('ContactRelationService', db);
    this.entityService = entityService;
    this.relationshipService = relationshipService;
    this.searchService = searchService;
  }

  protected async initializeService(): Promise<void> {
    logger.info('ContactRelationService initialized');
  }

  /**
   * Create all relations for a contact entity
   * Handles emails, phones, video accounts, tags, and company relationships
   *
   * @returns Object containing created relations and any warnings about failed operations
   */
  async createContactRelations(
    contact: Entity,
    userId?: string
  ): Promise<{ relations: Relation[]; warnings: string[] }> {
    const createdRelations: Relation[] = [];
    const warnings: string[] = [];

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
        // Find or create tag with EXACT name matching
        const tagSearch = await this.searchService.searchByName(tagName, 'Tag');

        let tagEntity: Entity;
        if (tagSearch.data && tagSearch.data.length > 0) {
          // Filter for exact matches (case-insensitive) to prevent wrong tag reuse
          const exactMatches = tagSearch.data.filter(
            (tag: Entity) =>
              tag.properties.name?.toLowerCase().trim() ===
              tagName.toLowerCase().trim()
          );

          if (exactMatches.length > 0) {
            // Use existing tag with exact name match
            tagEntity = exactMatches[0];
            logger.debug('Reusing existing tag', {
              tagName,
              tagId: tagEntity.id,
              contactId: contact.id,
            });
          } else {
            // No exact match found - create new tag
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
              logger.debug('Created new tag (no exact match)', {
                tagName,
                tagId: tagEntity.id,
                contactId: contact.id,
              });
            } else {
              // FIXED: Add warning instead of silent failure
              const errorMsg = `Failed to create tag "${tagName}": ${tagResult.error || 'Unknown error'}`;
              logger.warn(errorMsg, { contactId: contact.id, tagName });
              warnings.push(errorMsg);
              continue;
            }
          }
        } else {
          // No tags found - create new tag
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
            logger.debug('Created new tag', {
              tagName,
              tagId: tagEntity.id,
              contactId: contact.id,
            });
          } else {
            // FIXED: Add warning instead of silent failure
            const errorMsg = `Failed to create tag "${tagName}": ${tagResult.error || 'Unknown error'}`;
            logger.warn(errorMsg, { contactId: contact.id, tagName });
            warnings.push(errorMsg);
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

    return { relations: createdRelations, warnings };
  }

  /**
   * Create company relationship for a contact
   * Priority: company_id > company name search > skip
   */
  async createCompanyRelation(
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
  async findOrCreateCompany(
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
  async createWorksAtRelation(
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
   * Generic helper: Create or find entity and establish relationship
   * Reduces code duplication for email/phone/video account creation
   */
  private async createOrFindEntityWithRelation(params: {
    contactId: string;
    entityType: 'Email' | 'Phone' | 'VideoConferenceAccount';
    entityData: Record<string, any>;
    relationType: 'has_email' | 'has_phone' | 'has_video_account';
    relationProperties?: Record<string, any>;
    findExisting?: () => Promise<ServiceResult<Entity[]>>;
    userId?: string;
  }): Promise<{ entity: Entity; relation: Relation }> {
    const { contactId, entityType, entityData, relationType, relationProperties, findExisting, userId } = params;

    let entity: Entity;

    // Try to find existing entity if finder function provided
    if (findExisting) {
      const existingResult = await findExisting();
      if (existingResult.data && existingResult.data.length > 0) {
        entity = existingResult.data[0];
      } else {
        // Create new entity if not found
        const createResult = await this.entityService.createEntity({
          type: entityType,
          data: entityData,
          userId,
        });

        if (!createResult.success || !createResult.data) {
          throw new DatabaseError(
            `Failed to create ${entityType} entity: ${createResult.error || 'Unknown error'}`,
            { contactId, entityType, operation: 'createOrFindEntityWithRelation' }
          );
        }
        entity = createResult.data;
      }
    } else {
      // Create entity directly (no deduplication needed)
      const createResult = await this.entityService.createEntity({
        type: entityType,
        data: entityData,
        userId,
      });

      if (!createResult.success || !createResult.data) {
        throw new DatabaseError(
          `Failed to create ${entityType} entity: ${createResult.error || 'Unknown error'}`,
          { contactId, entityType, operation: 'createOrFindEntityWithRelation' }
        );
      }
      entity = createResult.data;
    }

    // Create relationship
    const relationResult = await this.relationshipService.createRelation({
      from: contactId,
      to: entity.id,
      type: relationType,
      properties: relationProperties || {},
      userId,
    });

    if (!relationResult.success || !relationResult.data) {
      throw new DatabaseError(
        `Failed to create ${relationType} relationship: ${relationResult.error || 'Unknown error'}`,
        { contactId, entityId: entity.id, relationType, operation: 'createOrFindEntityWithRelation' }
      );
    }

    return { entity, relation: relationResult.data };
  }

  /**
   * Helper: Create email entity
   */
  async createEmailEntity(emailData: any, userId?: string): Promise<Entity> {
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
  async createPhoneEntity(phoneData: any, userId?: string): Promise<Entity> {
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
  async createVideoAccountEntity(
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
  async createContactRelation(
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
  async removeContactRelation(
    fromId: string,
    toId: string,
    type: string
  ): Promise<void> {
    const relationsResult = await this.relationshipService.queryRelations({
      from_entity_id: fromId,
    });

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
      const result = await this.relationshipService.deleteRelation(
        relation.id
      );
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
  async isEntityOrphaned(entityId: string): Promise<boolean> {
    const relationsResult =
      await this.relationshipService.getEntityRelations(entityId);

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
  async updateContactRelationProperties(
    fromId: string,
    toId: string,
    type: string,
    properties: any
  ): Promise<Relation> {
    const relationsResult = await this.relationshipService.queryRelations({
      from_entity_id: fromId,
    });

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

    const result = await this.relationshipService.updateRelation(
      relation.id,
      {
        properties: { ...relation.properties, ...properties },
      }
    );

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
  generateTagColor(tagName: string): string {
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
