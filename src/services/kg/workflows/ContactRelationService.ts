// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines-per-function, max-lines, complexity, sonarjs/cognitive-complexity */
/**
 * Contact Relation Service
 * Handles relationship management for contacts including emails, phones, companies, video accounts, and tags
 * Extracted from ContactWorkflowService to follow Single Responsibility Principle
 */

import { BaseService } from '../../BaseService';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { Entity } from '../EntityService.types';
import type { Relation } from '../RelationshipService.types';
import type { TransactionManager } from '../TransactionManager';
import { logger } from '../../../utils/logger';
import { DatabaseError, ValidationError } from '../../../utils/errors';
import { generateTagColor } from '../utils/tagUtils';
import { normalizePhoneToE164 } from '../contacts/phoneNumberUtils';

/**
 * Contact Relation Service
 * Manages all relationship operations for contact entities
 */
export class ContactRelationService extends BaseService {
  private entityService: any;
  private relationshipService: any;
  private searchService: any;
  private transactionManager?: TransactionManager;

  constructor(
    db: IDatabaseAccess,
    entityService: any,
    relationshipService: any,
    searchService: any,
    transactionManager?: TransactionManager
  ) {
    super('ContactRelationService', db as any);
    this.entityService = entityService;
    this.relationshipService = relationshipService;
    this.searchService = searchService;
    this.transactionManager = transactionManager;
  }

  protected async initializeService(): Promise<void> {
    logger.info('ContactRelationService initialized');
  }

  /**
   * Create all relations for a contact entity
   * Handles emails, phones, video accounts, tags, and company relationships
   */
  async createContactRelations(
    contact: Entity,
    userId?: string
  ): Promise<Relation[]> {
    const createdRelations: Relation[] = [];
    const props = contact.properties || {};

    // Email relationships
    if (props.emails && Array.isArray(props.emails)) {
      for (const emailData of props.emails) {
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
    if (props.email && typeof props.email === 'string') {
      const existingEmailResult = await this.searchService.findByEmail(
        props.email
      );
      let emailEntity: Entity;

      if (existingEmailResult.data && existingEmailResult.data.length > 0) {
        emailEntity = existingEmailResult.data[0];
      } else {
        const emailResult = await this.entityService.createEntity({
          type: 'Email',
          data: {
            address: props.email,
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
              emailAddress: props.email,
              operation: 'createContactRelations',
              error: emailResult.error,
            }
          );
          throw new DatabaseError(
            `Failed to create email entity for single email: ${emailResult.error || 'Unknown error'}`,
            {
              contactId: contact.id,
              emailAddress: props.email,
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
            emailAddress: props.email,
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
    if (props.phones && Array.isArray(props.phones)) {
      for (const phoneData of props.phones) {
        const normalized = normalizePhoneToE164(
          phoneData.number,
          phoneData.country_code
        );
        const phoneNumber = normalized?.e164 ?? phoneData.number;
        const phoneCountry = normalized?.country ?? phoneData.country_code;
        const phoneResult = await this.entityService.createEntity({
          type: 'Phone',
          data: {
            number: phoneNumber,
            type: phoneData.type || 'work',
            country: phoneCountry ?? undefined,
            country_code: phoneCountry ?? undefined,
            original_number:
              normalized && normalized.e164 !== phoneData.number
                ? phoneData.number
                : undefined,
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
    if (props.phone && typeof props.phone === 'string') {
      const normalized = normalizePhoneToE164(props.phone);
      const phoneNumber = normalized?.e164 ?? props.phone;
      const phoneCountry = normalized?.country;
      const phoneResult = await this.entityService.createEntity({
        type: 'Phone',
        data: {
          number: phoneNumber,
          type: 'work',
          country: phoneCountry ?? undefined,
          country_code: phoneCountry ?? undefined,
          original_number:
            normalized && normalized.e164 !== props.phone
              ? props.phone
              : undefined,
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
              phoneNumber: props.phone,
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
            phoneNumber: props.phone,
            operation: 'createContactRelations',
            error: phoneResult.error,
          }
        );
        throw new DatabaseError(
          `Failed to create single phone entity: ${phoneResult.error || 'Unknown error'}`,
          {
            contactId: contact.id,
            phoneNumber: props.phone,
            operation: 'createContactRelations',
          }
        );
      }
    }

    // Video account relationships (if provided in video_accounts array)
    if (props.video_accounts && Array.isArray(props.video_accounts)) {
      for (const videoData of props.video_accounts) {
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
    if (props.meetingIds && Array.isArray(props.meetingIds)) {
      for (const _meetingData of props.meetingIds) {
        // Assume meeting entities already exist
        // Create relationship to existing meeting
      }
    }

    // Tag relationships
    if (props.tags && Array.isArray(props.tags)) {
      for (const tagName of props.tags) {
        // Find or create tag with EXACT name matching
        const tagSearch = await this.searchService.searchByName(tagName, 'Tag');

        let tagEntity: Entity;
        if (tagSearch.data && tagSearch.data.length > 0) {
          // Filter for exact matches (case-insensitive) to prevent wrong tag reuse
          const exactMatches = tagSearch.data.filter((tag: Entity) => {
            const tagProps = tag.properties || {};
            return (
              tagProps.name?.toLowerCase().trim() ===
              tagName.toLowerCase().trim()
            );
          });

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
                color: generateTagColor(tagName),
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
              continue;
            }
          }
        } else {
          // No tags found - create new tag
          const tagResult = await this.entityService.createEntity({
            type: 'Tag',
            data: {
              name: tagName,
              color: generateTagColor(tagName),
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

    if (!props.company) {
      // Try to extract company from primary email
      const primaryEmail =
        props.emails?.find((e: any) => e.isPrimary || e.is_primary)?.value ||
        props.emails?.[0]?.value ||
        props.email;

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
        company_id: props.company_id,
        company: props.company,
        job_title: props.job_title,
        industry: props.industry,
        start_date: props.start_date,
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
        return this.createWorksAtRelation(contact, companyResult.data, {
          jobTitle: companyData.job_title,
          startDate: companyData.start_date,
          userId,
        });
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
        return this.createWorksAtRelation(contact, company, {
          jobTitle: companyData.job_title,
          startDate: companyData.start_date,
          userId,
        });
      }
    }

    return null;
  }

  /**
   * Normalize a company name for consistent matching.
   * Trims whitespace and collapses internal whitespace runs.
   */
  private normalizeCompanyName(name: string): string {
    return name.trim().replace(/\s+/g, ' ');
  }

  /**
   * Find existing company or create new one with confidence threshold
   */
  async findOrCreateCompany(
    companyName: string,
    industry?: string,
    userId?: string
  ): Promise<Entity | null> {
    const normalized = this.normalizeCompanyName(companyName);

    const findOrCreate = async (): Promise<Entity | null> => {
      const searchResult = await this.searchService.searchByName(
        normalized,
        'Company'
      );

      if (searchResult.data?.length > 0) {
        const exactMatches = searchResult.data.filter(
          (c: any) =>
            this.normalizeCompanyName(c.name || '').toLowerCase() ===
            normalized.toLowerCase()
        );

        if (exactMatches.length >= 1) {
          if (exactMatches.length > 1) {
            logger.warn('Multiple exact company matches, using first', {
              companyName: normalized,
              matchCount: exactMatches.length,
            });
          } else {
            logger.info('Found exact company match', {
              companyName: normalized,
              companyId: exactMatches[0].id,
            });
          }
          return exactMatches[0];
        }

        logger.info('No exact company match found, creating new', {
          companyName: normalized,
          partialMatches: searchResult.data.length,
        });
      }

      const result = await this.entityService.createEntity({
        type: 'Company',
        data: {
          name: normalized,
          industry: industry || '',
        },
        userId,
      });

      if (result.data) {
        logger.info('Created new company', {
          companyName: normalized,
          companyId: result.data.id,
        });
        return result.data;
      }

      logger.error('Failed to create company', {
        companyName: normalized,
        error: result.error,
      });
      return null;
    };

    // Wrap in transaction to prevent TOCTOU duplicate creation
    if (this.transactionManager) {
      return this.transactionManager.withTransaction(findOrCreate);
    }
    return findOrCreate();
  }

  /**
   * Create works_at relationship between contact and company
   * Story 1.6: Sets is_current: true by default and updates previous company
   * relationships to is_current: false with end_date
   * Story 1.8: Added endDate and isCurrent parameters for non-current positions
   *
   * @param contact - Contact entity
   * @param company - Company entity
   * @param options - Optional parameters for employment details
   */
  async createWorksAtRelation(
    contact: Entity,
    company: Entity,
    options: {
      jobTitle?: string;
      startDate?: string;
      userId?: string;
      endDate?: string;
      isCurrent?: boolean;
    } = {}
  ): Promise<Relation | null> {
    const { jobTitle, startDate, userId, endDate, isCurrent } = options;
    // Determine is_current value
    // Story 1.8 AC #3: If endDate is set and isCurrent not explicitly true, set is_current = false
    let isCurrentValue = isCurrent ?? true;
    if (endDate && isCurrent !== true) {
      isCurrentValue = false;
    }

    const executeRelationChange = async (): Promise<Relation | null> => {
      // Step 1: Find and update existing current employment relationships
      // Only close previous employment if this is a current position
      if (isCurrentValue) {
        await this.closePreviousEmployment(contact.id, userId);
      }

      // Step 2: Create new relationship
      const result = await this.relationshipService.createRelation({
        from: contact.id,
        to: company.id,
        type: 'works_at',
        properties: {
          title: jobTitle || '',
          start_date: startDate || new Date().toISOString(),
          end_date: isCurrentValue ? undefined : endDate,
          is_current: isCurrentValue,
        },
        userId,
      });

      if (result.data) {
        logger.info('Created works_at relationship', {
          contactId: contact.id,
          companyId: company.id,
          relationId: result.data.id,
          jobTitle: jobTitle || 'N/A',
          is_current: isCurrentValue,
          start_date: startDate,
          end_date: isCurrentValue ? undefined : endDate,
        });
        return result.data;
      }

      throw new Error(
        `Failed to create works_at relationship: ${result.error}`
      );
    };

    // Wrap in transaction so closePreviousEmployment is rolled back if createRelation fails.
    // Errors are intentionally NOT caught — they must propagate so the outer createContact
    // transaction can roll back the contact entity if works_at fails.
    if (this.transactionManager) {
      return await this.transactionManager.withTransaction(
        executeRelationChange
      );
    }
    return await executeRelationChange();
  }

  /**
   * Close previous employment relationships for a contact
   * Sets is_current: false and end_date on all current works_at relations
   * Story 1.6: Company transition logic (AC #3)
   */
  private async closePreviousEmployment(
    contactId: string,
    _userId?: string
  ): Promise<void> {
    const existingRelations = await this.relationshipService.queryRelations({
      from_entity_id: contactId,
      relation_type: 'works_at',
    });

    if (!existingRelations.data || existingRelations.data.length === 0) {
      return;
    }

    const now = new Date().toISOString();

    for (const rel of existingRelations.data) {
      // Only update relations that are currently marked as current
      if (rel.properties?.is_current === true) {
        const updateResult = await this.relationshipService.updateRelation(
          rel.id,
          {
            properties: {
              ...rel.properties,
              is_current: false,
              end_date: now,
            },
          }
        );

        if (updateResult.success) {
          logger.info('Closed previous employment relationship', {
            relationId: rel.id,
            contactId,
            companyId: rel.to_entity_id,
            end_date: now,
          });
        } else {
          logger.error('Failed to close previous employment relationship', {
            relationId: rel.id,
            contactId,
            error: updateResult.error,
          });
        }
      }
    }
  }

  /**
   * Update an existing works_at relationship
   * Story 1.8: Edit employment dates and job title (AC #2)
   * AC #3: If endDate is set and isCurrent is not explicitly true, set is_current = false
   */
  async updateWorksAtRelation(
    relationId: string,
    updates: {
      startDate?: string;
      endDate?: string;
      isCurrent?: boolean;
      jobTitle?: string;
    },
    _userId?: string
  ): Promise<{ success: boolean; data?: Relation; error?: string }> {
    // Validate date range if both dates provided
    if (updates.startDate && updates.endDate) {
      const start = new Date(updates.startDate);
      const end = new Date(updates.endDate);
      if (end < start) {
        return {
          success: false,
          error: 'End date must be after start date',
        };
      }
    }

    // AC #3: If endDate is set and isCurrent is not explicitly true, set is_current = false
    let isCurrent = updates.isCurrent;
    if (updates.endDate && updates.isCurrent !== true) {
      isCurrent = false;
    }
    // If isCurrent is true, clear end_date
    const endDate = isCurrent === true ? undefined : updates.endDate;

    // Fetch the existing relation to merge properties
    const existingResult =
      await this.relationshipService.getRelation(relationId);
    if (!existingResult.success || !existingResult.data) {
      logger.error('Failed to fetch relation for update', {
        relationId,
        error: existingResult.error,
      });
      return {
        success: false,
        error: existingResult.error || 'Relation not found',
      };
    }

    const existingProps = existingResult.data.properties || {};

    // Build updated properties, preserving existing values where not provided
    const updatedProperties = {
      ...existingProps,
      start_date:
        updates.startDate !== undefined
          ? updates.startDate
          : existingProps.start_date,
      end_date: endDate !== undefined ? endDate : existingProps.end_date,
      is_current:
        isCurrent !== undefined ? isCurrent : existingProps.is_current,
      title:
        updates.jobTitle !== undefined ? updates.jobTitle : existingProps.title,
    };

    // If is_current is true, ensure end_date is cleared
    if (updatedProperties.is_current === true) {
      updatedProperties.end_date = undefined;
    }

    const result = await this.relationshipService.updateRelation(relationId, {
      properties: updatedProperties,
    });

    if (result.success) {
      logger.info('Updated works_at relationship', {
        relationId,
        updates: {
          start_date: updatedProperties.start_date,
          end_date: updatedProperties.end_date,
          is_current: updatedProperties.is_current,
          title: updatedProperties.title,
        },
      });
      return { success: true, data: result.data };
    }

    logger.error('Failed to update works_at relationship', {
      relationId,
      error: result.error,
    });
    return { success: false, error: result.error };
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
   * Helper: Create phone entity.
   *
   * Normalizes the raw number to E.164 before persisting so that
   * formatting differences ("077 435 39 34" vs "+41 77 435 39 34") do
   * not produce duplicate Phone entities or break phone-based dedup.
   * The parsed country (ISO-3166) is stored on the entity; the original
   * raw input is kept in `original_number` for audit.
   */
  async createPhoneEntity(phoneData: any, userId?: string): Promise<Entity> {
    const normalized = normalizePhoneToE164(
      phoneData.number,
      phoneData.country_code
    );

    const number = normalized?.e164 ?? phoneData.number;
    const country = normalized?.country ?? phoneData.country_code;

    const result = await this.entityService.createEntity({
      type: 'Phone',
      name: number,
      data: {
        number,
        type: phoneData.type || 'work',
        country: country ?? undefined,
        // Back-compat: preserve country_code for older consumers still
        // reading it off entity props.
        country_code: country ?? undefined,
        // Original user input kept for audit when normalization failed
        // or when legacy code round-trips.
        original_number:
          normalized && normalized.e164 !== phoneData.number
            ? phoneData.number
            : undefined,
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
      const result = await this.relationshipService.deleteRelation(relation.id);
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

    const result = await this.relationshipService.updateRelation(relation.id, {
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
}
