// SPDX-License-Identifier: EUPL-1.2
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

    // Modern array form: properties.emails[]
    if (props.emails && Array.isArray(props.emails)) {
      for (const emailData of props.emails) {
        const emailEntity = await this.findOrCreateEmailEntity(
          emailData,
          contact.id,
          userId
        );
        await this.linkEmailRelation(
          contact.id,
          emailEntity.id,
          emailData,
          userId,
          createdRelations
        );
      }
    }

    // Legacy single-email form: properties.email (string)
    if (props.email && typeof props.email === 'string') {
      const emailData = {
        address: props.email,
        type: 'work',
        is_verified: false,
        is_primary: true,
      };
      const emailEntity = await this.findOrCreateEmailEntity(
        emailData,
        contact.id,
        userId
      );
      await this.linkEmailRelation(
        contact.id,
        emailEntity.id,
        emailData,
        userId,
        createdRelations
      );
    }
  }

  /**
   * Stage 1 helper — search for an existing Email entity by address;
   * create a new one if not found. Throws DatabaseError on
   * create-failure (callers expect creation to either succeed or abort
   * the surrounding transaction).
   */
  private async findOrCreateEmailEntity(
    emailData: {
      address: string;
      type?: string;
      is_verified?: boolean;
    },
    contactId: string,
    userId?: string
  ): Promise<Entity> {
    const existing = await this.searchService.findByEmail(emailData.address);
    if (existing.data && existing.data.length > 0) {
      return existing.data[0];
    }
    const result = await this.entityService.createEntity({
      type: 'Email',
      data: {
        address: emailData.address,
        type: emailData.type || 'work',
        is_verified: emailData.is_verified || false,
      },
      userId,
    });
    if (!result.data) {
      logger.error('Failed to create email entity during contact creation', {
        contactId,
        emailAddress: emailData.address,
        emailType: emailData.type,
        operation: 'createContactRelations',
        error: result.error,
      });
      throw new DatabaseError(
        `Failed to create email entity: ${result.error || 'Unknown error'}`,
        {
          contactId,
          emailAddress: emailData.address,
          operation: 'createContactRelations',
        }
      );
    }
    return result.data;
  }

  /**
   * Stage 1 helper — create a `has_email` relation; push it to the
   * accumulator on success. Throws DatabaseError on relation-create
   * failure to abort the surrounding transaction.
   */
  private async linkEmailRelation(
    contactId: string,
    emailEntityId: string,
    emailData: { address: string; type?: string; is_primary?: boolean },
    userId: string | undefined,
    createdRelations: Relation[]
  ): Promise<void> {
    const result = await this.relationshipService.createRelation({
      from: contactId,
      to: emailEntityId,
      type: 'has_email',
      properties: {
        is_primary: emailData.is_primary || false,
        type: emailData.type || 'work',
      },
      userId,
    });
    if (!result.data) {
      logger.error(
        'Failed to create email relationship during contact creation',
        {
          contactId,
          emailEntityId,
          emailAddress: emailData.address,
          operation: 'createContactRelations',
          error: result.error,
        }
      );
      throw new DatabaseError(
        `Failed to create email relationship: ${result.error || 'Unknown error'}`,
        {
          contactId,
          emailEntityId,
          operation: 'createContactRelations',
        }
      );
    }
    createdRelations.push(result.data);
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

    // Modern array form: properties.phones[]
    if (props.phones && Array.isArray(props.phones)) {
      for (const phoneData of props.phones) {
        const phoneEntity = await this.createPhoneEntity(
          phoneData,
          contact.id,
          userId
        );
        await this.linkPhoneRelation(
          contact.id,
          phoneEntity.id,
          phoneData,
          userId,
          createdRelations
        );
      }
    }

    // Legacy single-phone form: properties.phone (string)
    if (props.phone && typeof props.phone === 'string') {
      const phoneData = { number: props.phone, type: 'work', is_primary: true };
      const phoneEntity = await this.createPhoneEntity(
        phoneData,
        contact.id,
        userId
      );
      await this.linkPhoneRelation(
        contact.id,
        phoneEntity.id,
        phoneData,
        userId,
        createdRelations
      );
    }
  }

  /**
   * Stage 2 helper — normalize the phone number to E.164 (when
   * possible) and create a Phone entity. Throws DatabaseError on
   * create-failure to abort the surrounding transaction. Phones are
   * NOT deduplicated by lookup — each call creates a fresh entity
   * (preserving the pre-existing behavior of `addPhoneRelations`).
   */
  private async createPhoneEntity(
    phoneData: { number: string; type?: string; country_code?: string },
    contactId: string,
    userId?: string
  ): Promise<Entity> {
    const normalized = normalizePhoneToE164(
      phoneData.number,
      // country_code arrives as a free-form string from JSON properties; the
      // libphonenumber wrapper accepts the wider input and returns undefined
      // when it can't be matched to a CountryCode.
      phoneData.country_code as Parameters<typeof normalizePhoneToE164>[1]
    );
    const phoneNumber = normalized?.e164 ?? phoneData.number;
    const phoneCountry = normalized?.country ?? phoneData.country_code;
    const result = await this.entityService.createEntity({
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
    if (!result.data) {
      logger.error('Failed to create phone entity during contact creation', {
        contactId,
        phoneNumber: phoneData.number,
        phoneType: phoneData.type,
        operation: 'createContactRelations',
        error: result.error,
      });
      throw new DatabaseError(
        `Failed to create phone entity: ${result.error || 'Unknown error'}`,
        {
          contactId,
          phoneNumber: phoneData.number,
          operation: 'createContactRelations',
        }
      );
    }
    return result.data;
  }

  /**
   * Stage 2 helper — create a `has_phone` relation; push it to the
   * accumulator on success. Throws DatabaseError on relation-create
   * failure to abort the surrounding transaction.
   */
  private async linkPhoneRelation(
    contactId: string,
    phoneEntityId: string,
    phoneData: { number: string; type?: string; is_primary?: boolean },
    userId: string | undefined,
    createdRelations: Relation[]
  ): Promise<void> {
    const result = await this.relationshipService.createRelation({
      from: contactId,
      to: phoneEntityId,
      type: 'has_phone',
      properties: {
        is_primary: phoneData.is_primary || false,
        type: phoneData.type || 'work',
      },
      userId,
    });
    if (!result.data) {
      logger.error(
        'Failed to create phone relationship during contact creation',
        {
          contactId,
          phoneEntityId,
          phoneNumber: phoneData.number,
          operation: 'createContactRelations',
          error: result.error,
        }
      );
      throw new DatabaseError(
        `Failed to create phone relationship: ${result.error || 'Unknown error'}`,
        {
          contactId,
          phoneEntityId,
          operation: 'createContactRelations',
        }
      );
    }
    createdRelations.push(result.data);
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
    if (!props.tags || !Array.isArray(props.tags)) return;

    for (const tagName of props.tags) {
      const tagEntity = await this.findOrCreateTagEntity(
        tagName,
        contact.id,
        userId
      );
      // Skip when tag-create failed (mirrors pre-2.5c `continue` behavior:
      // tags are best-effort; failures don't abort contact creation).
      if (!tagEntity) continue;
      await this.linkTagRelation(
        contact.id,
        tagEntity.id,
        userId,
        createdRelations
      );
    }
  }

  /**
   * Stage 4 helper — case-insensitive exact-match lookup for a Tag
   * entity by name; create one if no exact match found. Returns
   * `null` on create-failure (does NOT throw — tags are best-effort
   * and the surrounding loop simply skips when this returns null).
   */
  private async findOrCreateTagEntity(
    tagName: string,
    contactId: string,
    userId?: string
  ): Promise<Entity | null> {
    const tagSearch = await this.searchService.searchByName(tagName, 'Tag');
    if (tagSearch.data && tagSearch.data.length > 0) {
      const exactMatches = tagSearch.data.filter((tag: Entity) => {
        const tagProps = tag.properties || {};
        return (
          tagProps.name?.toLowerCase().trim() === tagName.toLowerCase().trim()
        );
      });
      if (exactMatches.length > 0) {
        logger.debug('Reusing existing tag', {
          tagName,
          tagId: exactMatches[0].id,
          contactId,
        });
        return exactMatches[0];
      }
    }
    // No exact match — create new tag
    const tagResult = await this.entityService.createEntity({
      type: 'Tag',
      data: { name: tagName, color: generateTagColor(tagName) },
      userId,
    });
    if (tagResult.data) {
      logger.debug('Created new tag', {
        tagName,
        tagId: tagResult.data.id,
        contactId,
      });
      return tagResult.data;
    }
    return null;
  }

  /**
   * Stage 4 helper — create a `tagged_with` relation. Best-effort
   * (per pre-2.5c semantics): silently skips push when the relation
   * create returns no data, never throws.
   */
  private async linkTagRelation(
    contactId: string,
    tagId: string,
    userId: string | undefined,
    createdRelations: Relation[]
  ): Promise<void> {
    const result = await this.relationshipService.createRelation({
      from: contactId,
      to: tagId,
      type: 'tagged_with',
      properties: {},
      userId,
    });
    if (result.data) {
      createdRelations.push(result.data);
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
