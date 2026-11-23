// SPDX-License-Identifier: EUPL-1.2
/**
 * Company Relation Manager sub-service.
 *
 * Owns every contact-to-company linkage method extracted from the
 * monolithic `ContactRelationService` in Phase 2.5a:
 *   - createCompanyRelation        (company_id > company-name routing)
 *   - findOrCreateCompany          (TOCTOU-safe via TransactionManager)
 *   - createWorksAtRelation        (closes previous current employment)
 *   - updateWorksAtRelation        (Story 1.8 AC #2/#3)
 * Plus the two private helpers it owns end-to-end:
 *   - closePreviousEmployment
 *   - normalizeCompanyName
 *
 * Behavior, logging, error wrapping, and method signatures are preserved
 * verbatim — this is a structural move only. `entityService`,
 * `relationshipService`, and `searchService` stay as `any` until Phase
 * 3.1 narrows them to facade types.
 */

import type { Entity } from '../../../EntityService.types';
import type { Relation } from '../../../RelationshipService.types';
import type { TransactionManager } from '../../../TransactionManager';
import { logger } from '../../../../../utils/logger';
import { isCompany } from '../../../entityType';
import type { CompanyRelationManagerServices } from './CompanyRelationManager.types';

/**
 * The company-identity rule `findOrCreateCompany` uses (compared with
 * `toLowerCase`) to decide that two names are one Company: trim and collapse
 * internal whitespace runs. Pure; Story 72.5 builds the agent company key
 * from it.
 */
export function normalizeCompanyIdentity(name: string): string {
  return name.trim().replaceAll(/\s+/g, ' ');
}

export class CompanyRelationManager {
  private readonly entityService: any;
  private readonly relationshipService: any;
  private readonly searchService: any;
  private readonly transactionManager?: TransactionManager;

  constructor(services: CompanyRelationManagerServices) {
    this.entityService = services.entityService;
    this.relationshipService = services.relationshipService;
    this.searchService = services.searchService;
    this.transactionManager = services.transactionManager;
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
      if (isCompany(companyResult.data)) {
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
    return normalizeCompanyIdentity(name);
  }

  /**
   * Find existing company or create new one with confidence threshold
   */
  async findOrCreateCompany(
    companyName: string,
    industry?: string,
    userId?: string
  ): Promise<Entity | null> {
    const { entity } = await this.findOrCreateCompanyDetailed(
      companyName,
      industry,
      userId
    );
    return entity;
  }

  /**
   * Like {@link findOrCreateCompany} but also reports whether the company was
   * NEWLY created (vs an existing exact match was reused). Callers that need to
   * broadcast a `kg:change` for a freshly-minted Company entity (e.g. the
   * career-history backfill) read the `created` flag; the plain
   * `findOrCreateCompany` wrapper preserves the original entity-only contract.
   */
  async findOrCreateCompanyDetailed(
    companyName: string,
    industry?: string,
    userId?: string
  ): Promise<{ entity: Entity | null; created: boolean }> {
    const normalized = this.normalizeCompanyName(companyName);

    const findOrCreate = async (): Promise<{
      entity: Entity | null;
      created: boolean;
    }> => {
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
          return { entity: exactMatches[0], created: false };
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
        return { entity: result.data, created: true };
      }

      logger.error('Failed to create company', {
        companyName: normalized,
        error: result.error,
      });
      return { entity: null, created: false };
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
      // `null` = explicitly dateless (store NULL start, review D2); omit/undefined
      // keeps the legacy "default to now()" behavior for callers like Story 1.8.
      startDate?: string | null;
      userId?: string;
      endDate?: string;
      isCurrent?: boolean;
      // Review D3: provenance carried onto the relation itself (not just an
      // observation). Optional — omit for the legacy default.
      source?: string;
      confidence?: number;
    } = {}
  ): Promise<Relation | null> {
    const {
      jobTitle,
      startDate,
      userId,
      endDate,
      isCurrent,
      source,
      confidence,
    } = options;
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
          start_date:
            startDate === null
              ? undefined
              : startDate || new Date().toISOString(),
          end_date: isCurrentValue ? undefined : endDate,
          is_current: isCurrentValue,
        },
        source,
        confidence,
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
   *
   * Phase 2.5b decomposed the property-merge logic into two static
   * helpers (`validateDateRange`, `buildWorksAtUpdates`) so the
   * orchestrator stays inside the project ESLint complexity budget.
   * Behaviour, logging, and error semantics are preserved verbatim.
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
    const validationFailure = CompanyRelationManager.validateDateRange(updates);
    if (validationFailure) return validationFailure;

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

    const updatedProperties = CompanyRelationManager.buildWorksAtUpdates(
      updates,
      existingResult.data.properties || {}
    );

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
   * Validate that `startDate` precedes `endDate` when both are
   * supplied. Returns the failure envelope to short-circuit the
   * orchestrator, or `null` when the range is valid (or one/both
   * dates are absent).
   */
  private static validateDateRange(updates: {
    startDate?: string;
    endDate?: string;
  }): { success: false; error: string } | null {
    if (!updates.startDate || !updates.endDate) return null;
    const start = new Date(updates.startDate);
    const end = new Date(updates.endDate);
    if (end < start) {
      return {
        success: false,
        error: 'End date must be after start date',
      };
    }
    return null;
  }

  /**
   * Build the merged property payload for `updateRelation`. Encodes
   * AC #3 (when `endDate` is set and `isCurrent` is not explicitly
   * true, derive `is_current = false`; when `isCurrent` is true, clear
   * `end_date`) and preserves existing values where the caller didn't
   * supply a new one. Pure function — no I/O.
   */
  private static buildWorksAtUpdates(
    updates: {
      startDate?: string;
      endDate?: string;
      isCurrent?: boolean;
      jobTitle?: string;
    },
    existingProps: Record<string, any>
  ): Record<string, any> {
    // AC #3: If endDate is set and isCurrent is not explicitly true, set is_current = false
    let isCurrent = updates.isCurrent;
    if (updates.endDate && updates.isCurrent !== true) {
      isCurrent = false;
    }
    // If isCurrent is true, clear end_date
    const endDate = isCurrent === true ? undefined : updates.endDate;

    const merged: Record<string, any> = {
      ...existingProps,
      start_date: updates.startDate ?? existingProps.start_date,
      end_date: endDate ?? existingProps.end_date,
      is_current: isCurrent ?? existingProps.is_current,
      title: updates.jobTitle ?? existingProps.title,
    };

    // If is_current is true, ensure end_date is cleared (defense in depth)
    if (merged.is_current === true) {
      merged.end_date = undefined;
    }
    return merged;
  }
}
