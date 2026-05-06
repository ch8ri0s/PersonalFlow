// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines-per-function, max-lines, complexity, sonarjs/cognitive-complexity --
   Phase 2.5b decomposed createContactRelations into 5 named stage
   methods (addEmail/Phone/VideoAccount/Tag/Company), but each stage's
   inner filter+normalize+entity-create+relation-create+log loop still
   trips max-lines-per-function (151-152 vs 150), complexity (23-33 vs
   15), and cognitive-complexity (28-31 vs 15). The file itself slightly
   exceeds max-lines (545 vs 500). Phase 2.5c will decompose individual
   stages (e.g. extract findOrCreateEmailEntity + linkEmailRelation
   helpers) to retire these suppressions one-by-one. */
/**
 * Contact Relations Orchestrator sub-service.
 *
 * Owns `createContactRelations`, extracted from the monolithic
 * `ContactRelationService` in Phase 2.5a and decomposed into named
 * private stage methods in Phase 2.5b. Walks the incoming
 * `contact.properties` payload and creates Email / Phone /
 * VideoConferenceAccount / Tag / Company entities + their relationships
 * in order. The Company step runs last so domain-extracted suggestions
 * from the email branch are logged before the user-supplied company
 * linkage is attempted.
 *
 * Behavior, logging, error wrapping, and the in-line TODO for
 * domain-extracted company suggestions are preserved verbatim from the
 * pre-decomposition implementation. `entityService`,
 * `relationshipService`, and `searchService` stay as `any` until
 * Phase 3.1 narrows them to facade types.
 *
 * The orchestrator does NOT extend BaseService — telemetry continuity
 * is preserved at the Facade level, which keeps the original
 * `safeExecute` service-name string `'ContactRelationService'`.
 */

import type { Entity } from '../../../EntityService.types';
import type { Relation } from '../../../RelationshipService.types';
import { logger } from '../../../../../utils/logger';
import { DatabaseError } from '../../../../../utils/errors';
import { generateTagColor } from '../../../utils/tagUtils';
import { normalizePhoneToE164 } from '../../../contacts/phoneNumberUtils';
import type { CompanyRelationManager } from '../company/CompanyRelationManager';
import type { ContactRelationsOrchestratorServices } from './ContactRelationsOrchestrator.types';

export class ContactRelationsOrchestrator {
  private readonly entityService: any;
  private readonly relationshipService: any;
  private readonly searchService: any;
  private readonly companyRelationManager: CompanyRelationManager;

  constructor(services: ContactRelationsOrchestratorServices) {
    this.entityService = services.entityService;
    this.relationshipService = services.relationshipService;
    this.searchService = services.searchService;
    this.companyRelationManager = services.companyRelationManager;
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
    await this.addEmailRelations(contact, createdRelations, userId);
    await this.addPhoneRelations(contact, createdRelations, userId);
    await this.addVideoAccountRelations(contact, createdRelations, userId);
    this.processLegacyMeetingIds(contact);
    await this.addTagRelations(contact, createdRelations, userId);
    await this.addCompanyRelation(contact, createdRelations, userId);
    return createdRelations;
  }

  /**
   * Stage 1 — Email relationships.
   *
   * Handles both the modern `properties.emails[]` array and the legacy
   * single `properties.email` string (kept for backward compatibility).
   * For each entry: looks up an existing Email entity by address, creates
   * one if missing, then creates a `has_email` relation. Throws
   * DatabaseError on entity- or relation-creation failure.
   */
  private async addEmailRelations(
    contact: Entity,
    createdRelations: Relation[],
    userId?: string
  ): Promise<void> {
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
  }

  /**
   * Stage 2 — Phone relationships.
   *
   * Handles both the modern `properties.phones[]` array and the legacy
   * single `properties.phone` string (kept for backward compatibility).
   * For each entry: normalizes the number to E.164 when possible, creates
   * a Phone entity, then creates a `has_phone` relation. Throws
   * DatabaseError on entity- or relation-creation failure.
   */
  private async addPhoneRelations(
    contact: Entity,
    createdRelations: Relation[],
    userId?: string
  ): Promise<void> {
    const props = contact.properties || {};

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
  }

  /**
   * Stage 3 — Video conference account relationships.
   *
   * For each entry in `properties.video_accounts[]`: creates a
   * VideoConferenceAccount entity, then creates a `has_video_account`
   * relation. Throws DatabaseError on entity- or relation-creation
   * failure.
   */
  private async addVideoAccountRelations(
    contact: Entity,
    createdRelations: Relation[],
    userId?: string
  ): Promise<void> {
    const props = contact.properties || {};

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
  }

  /**
   * Stage 3.5 — Legacy meeting IDs no-op.
   *
   * The pre-decomposition monolith iterated `properties.meetingIds[]`
   * but contained no body inside the loop (a placeholder for legacy
   * meeting-relation support). Preserved verbatim so behavior is
   * identical: presence of a non-empty array is read but otherwise
   * has no observable effect.
   */
  private processLegacyMeetingIds(contact: Entity): void {
    const props = contact.properties || {};

    // Meeting relationships (legacy support for meetingIds array)
    if (props.meetingIds && Array.isArray(props.meetingIds)) {
      for (const _meetingData of props.meetingIds) {
        // Assume meeting entities already exist
        // Create relationship to existing meeting
      }
    }
  }

  /**
   * Stage 4 — Tag relationships.
   *
   * For each entry in `properties.tags[]`: searches for an existing Tag
   * entity by EXACT case-insensitive name match (to prevent reusing the
   * wrong tag when prefix-search returns near-matches), creates a new
   * Tag entity if no exact match exists, then creates a `tagged_with`
   * relation. Skips entries silently when tag-entity creation fails (no
   * throw, matches pre-decomposition behavior).
   */
  private async addTagRelations(
    contact: Entity,
    createdRelations: Relation[],
    userId?: string
  ): Promise<void> {
    const props = contact.properties || {};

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
  }

  /**
   * Stage 5 — Company relationship (ALWAYS RUNS LAST).
   *
   * If no `properties.company` is supplied, first attempts to extract
   * a company domain from the primary email address (preferring
   * `is_primary`/`isPrimary` flagged entries, falling back to the first
   * email in the array, then the legacy single-email field). Domain
   * matches are logged as suggestions but NOT auto-attached — see TODO.
   *
   * Then delegates to `companyRelationManager.createCompanyRelation`
   * which honors priority `company_id > company name > skip` and creates
   * the `works_at` relation when applicable.
   */
  private async addCompanyRelation(
    contact: Entity,
    createdRelations: Relation[],
    userId?: string
  ): Promise<void> {
    const props = contact.properties || {};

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
    const companyRelation =
      await this.companyRelationManager.createCompanyRelation(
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
  }
}
