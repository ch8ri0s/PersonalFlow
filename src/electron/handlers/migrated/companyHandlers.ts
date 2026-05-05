// SPDX-License-Identifier: EUPL-1.2
/**
 * Company IPC Handlers using Factory Pattern
 * Handles company search, tagging, and enrichment operations
 */
import { BrowserWindow } from 'electron';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { CompanyHandlerServices } from './company-services.types';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import type { Entity } from '../../../types/kg';
import type { Relation } from '../../../services/kg/RelationshipService.types';

/**
 * Contact with employment data for company view (camelCase for frontend)
 */
interface ContactWithEmployment {
  id: string;
  firstName: string;
  lastName: string;
  displayName: string;
  email?: string;
  phone?: string;
  position?: string;
  employment: {
    isCurrent: boolean;
    title?: string;
    startDate?: string;
    endDate?: string;
  };
}

/**
 * Transform contact entity with works_at relation to frontend format
 */
function transformContactWithEmployment(
  contactEntity: Entity,
  relation: Relation
): ContactWithEmployment {
  const props = contactEntity.properties || {};
  const relProps = relation.properties || {};

  const firstName = props.first_name || '';
  const lastName = props.last_name || '';

  // Get primary email from embedded emails array
  let email: string | undefined;
  if (Array.isArray(props.emails) && props.emails.length > 0) {
    const primaryEmail = props.emails.find(
      (e: { is_primary?: boolean }) => e.is_primary
    );
    email =
      (primaryEmail?.address as string) ||
      (props.emails[0]?.address as string) ||
      undefined;
  }

  // Get primary phone from embedded phones array
  let phone: string | undefined;
  if (Array.isArray(props.phones) && props.phones.length > 0) {
    const primaryPhone = props.phones.find(
      (p: { is_primary?: boolean }) => p.is_primary
    );
    phone =
      (primaryPhone?.number as string) ||
      (props.phones[0]?.number as string) ||
      undefined;
  }

  return {
    id: contactEntity.id,
    firstName,
    lastName,
    displayName:
      props.display_name || `${firstName} ${lastName}`.trim() || 'Unknown',
    email,
    phone,
    position: relProps.title || props.job_title || undefined,
    employment: {
      isCurrent:
        relProps.is_current === true ||
        relProps.is_current === 1 ||
        relProps.is_current === 'true',
      title: relProps.title || undefined,
      startDate: relProps.start_date || undefined,
      endDate: relProps.end_date || undefined,
    },
  };
}

/**
 * Send update to all renderer windows
 */
function sendToAllWindows(channel: string, data: any): void {
  const windows = BrowserWindow.getAllWindows();
  windows.forEach((window) => {
    window.webContents.send(channel, data);
  });
}

export function registerCompanyHandlers(
  factory: IPCHandlerFactory,
  services: CompanyHandlerServices
): void {
  // ===== SEARCH COMPANIES =====
  factory.register({
    channel: 'company:search',
    schema: schemas.company.search,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async (params: any) => {
      logger.debug('Searching companies', {
        query: params.query,
        limit: params.limit,
      });

      if (!services.kgSearchService) {
        return {
          success: false,
          error: 'Search service is not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      const { query, limit = 10 } = params;

      // Validate query
      if (!query || query.trim().length < 2) {
        return {
          success: true,
          data: {
            companies: [],
            hasMore: false,
            totalCount: 0,
          },
        };
      }

      // Search for company entities
      const searchResult = await services.kgSearchService.searchByName(
        query.trim(),
        'Company'
      );

      if (!searchResult.success) {
        return {
          success: false,
          error: searchResult.error || 'Failed to search companies',
        };
      }

      const companies = searchResult.data || [];
      const hasMore = companies.length > limit;
      const limitedCompanies = companies.slice(0, limit);

      // Transform companies to frontend format
      const transformedCompanies = limitedCompanies.map((company: any) => {
        const props = company.properties || {};
        return {
          id: company.id,
          name: company.name || props.name || 'Unknown Company',
          domain: props.domain || props.website,
          employeeCount: props.employee_count || props.size,
          industry: props.industry,
          location: props.location || props.headquarters,
          description: props.description,
        };
      });

      return {
        success: true,
        data: {
          companies: transformedCompanies,
          hasMore,
          totalCount: companies.length,
        },
      };
    },
  });

  // ===== AUTO-TAG CONTACTS BY COMPANY =====
  factory.register({
    channel: 'company:autoTagContacts',
    schema: schemas.company.autoTagContacts,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 per minute

    handler: async (params: any) => {
      logger.debug('Auto-tagging contacts for company', {
        company_id: params.company_id,
        tag_name: params.tag_name,
      });

      if (
        !services.kgRelationshipService ||
        !services.kgEntityService ||
        !services.kgSearchService
      ) {
        return {
          success: false,
          error: 'Required services not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      const {
        company_id: companyId,
        tag_name: tagName,
        tag_color: tagColor,
      } = params;

      // Validate company exists
      const companyResult = await services.kgEntityService.getEntity(companyId);
      if (!companyResult.success || !companyResult.data) {
        return {
          success: false,
          error: 'Company not found',
        };
      }

      // Find or create tag
      const tagSearchResult = await services.kgSearchService.searchByName(
        tagName,
        {
          entity_type: 'Tag',
          limit: 1,
        }
      );

      let tag;
      if (tagSearchResult.success && tagSearchResult.data?.length > 0) {
        tag = tagSearchResult.data[0];
      } else {
        // Create new tag
        const tagResult = await services.kgEntityService.createEntity({
          type: 'Tag',
          data: {
            name: tagName,
            color: tagColor || '#3B82F6', // Default blue
          },
        });

        if (!tagResult.success || !tagResult.data) {
          return {
            success: false,
            error: 'Failed to create tag',
          };
        }
        tag = tagResult.data;
      }

      // Find all contacts related to this company
      const relationsResult =
        await services.kgRelationshipService.queryRelations({
          to_entity_id: companyId,
          relation_type: 'works_at',
        });

      if (!relationsResult.success || !relationsResult.data) {
        return {
          success: true,
          data: {
            taggedCount: 0,
            totalContacts: 0,
            tag,
            companyId,
          },
        };
      }

      const contacts = relationsResult.data;
      let taggedCount = 0;

      // Tag each contact
      for (const relation of contacts) {
        const contactId = relation.from_entity_id;

        // Check if already tagged
        const existingTagResult =
          await services.kgRelationshipService.queryRelations({
            from_entity_id: contactId,
            to_entity_id: tag.id,
            relation_type: 'tagged_with',
          });

        if (
          !existingTagResult.success ||
          !existingTagResult.data ||
          existingTagResult.data.length === 0
        ) {
          // Create tag relation
          const tagRelationResult =
            await services.kgRelationshipService.createRelation({
              from: contactId,
              to: tag.id,
              type: 'tagged_with',
              properties: {},
            });

          if (tagRelationResult.success) {
            taggedCount++;
          }
        }
      }

      return {
        success: true,
        data: {
          taggedCount,
          totalContacts: contacts.length,
          tag,
          companyId,
        },
      };
    },
  });

  // ===== BULK COMPANY ENRICHMENT HELPER =====

  async function enrichSingleCompany(
    companyId: string
  ): Promise<{ success: boolean; error?: string; company?: any }> {
    const companyResult = await services.kgEntityService!.getEntity(companyId);
    if (!companyResult.success || !companyResult.data) {
      return { success: false, error: `Company ${companyId} not found` };
    }

    const company = companyResult.data;
    const props = company.properties || {};
    let enrichmentData: any = {};

    if (props.domain || props.website) {
      const domain = props.domain || props.website;
      try {
        const enrichResult =
          await services.kgIntelligenceService!.extractEntities({
            text: `Company: ${company.name}, Domain: ${domain}`,
            entity_types: ['Company'],
            use_llm: false,
          });
        if (enrichResult.success && enrichResult.data) {
          enrichmentData = enrichResult.data;
        }
      } catch {
        logger.warn('Enrichment extraction failed', { companyId });
      }
    }

    const updateData = {
      ...props,
      ...enrichmentData,
      enriched_at: new Date().toISOString(),
    };

    const updateResult = await services.kgEntityService!.updateEntity(
      companyId,
      { properties: updateData }
    );

    if (!updateResult.success) {
      return {
        success: false,
        error: `Failed to update: ${updateResult.error}`,
      };
    }

    return {
      success: true,
      company: { id: companyId, name: company.name, enriched: true },
    };
  }

  // ===== BULK COMPANY ENRICHMENT =====
  factory.register({
    channel: 'company:bulkEnrichment',
    schema: schemas.company.bulkEnrichment,
    rateLimit: { maxRequests: 5, windowMs: 60000 },

    handler: async (params: any) => {
      logger.info('Starting bulk company enrichment', {
        company_ids: params.company_ids?.length || 0,
        selected_company_ids: params.selected_company_ids?.length || 0,
      });

      if (!services.kgEntityService || !services.kgIntelligenceService) {
        return {
          success: false,
          error: 'Required services not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      const companyIds =
        params.company_ids || params.selected_company_ids || [];
      const MAX_BATCH_SIZE = 50;

      if (companyIds.length === 0) {
        return { success: false, error: 'No companies selected' };
      }

      if (companyIds.length > MAX_BATCH_SIZE) {
        return {
          success: false,
          error: `Batch size exceeds maximum of ${MAX_BATCH_SIZE}`,
        };
      }

      const results = {
        total: companyIds.length,
        enriched: 0,
        failed: 0,
        errors: [] as string[],
        companies: [] as any[],
      };

      for (let i = 0; i < companyIds.length; i++) {
        const companyId = companyIds[i];

        sendToAllWindows('company:bulkEnrichmentProgress', {
          total: companyIds.length,
          processed: i,
          enriched: results.enriched,
          failed: results.failed,
          currentCompany: companyId,
          status: 'processing',
          errors: results.errors,
        });

        try {
          const enrichResult = await enrichSingleCompany(companyId);

          if (enrichResult.success && enrichResult.company) {
            results.enriched++;
            results.companies.push(enrichResult.company);
          } else {
            results.failed++;
            results.errors.push(enrichResult.error || 'Unknown error');
          }
        } catch (error) {
          results.failed++;
          results.errors.push(
            `Error: ${error instanceof Error ? error.message : String(error)}`
          );
          logger.error('Company enrichment error', { companyId, error });
        }
      }

      sendToAllWindows('company:bulkEnrichmentProgress', {
        total: results.total,
        processed: results.total,
        enriched: results.enriched,
        failed: results.failed,
        status: 'completed',
        errors: results.errors,
      });

      return { success: true, data: results };
    },
  });

  // ===== GET COMPANY CONTACTS =====
  factory.register({
    channel: 'company:getContacts',
    schema: schemas.company.getContacts,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async (params: {
      company_id: string;
      include_former?: boolean;
    }) => {
      logger.debug('Getting contacts for company', {
        company_id: params.company_id,
        include_former: params.include_former,
      });

      if (!services.kgEntityService || !services.kgRelationshipService) {
        return {
          success: false,
          error: 'Required services not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      const { company_id: companyId, include_former: includeFormer = true } =
        params;

      // Validate company exists
      const companyResult = await services.kgEntityService.getEntity(companyId);
      if (!companyResult.success || !companyResult.data) {
        return {
          success: false,
          error: 'Company not found',
        };
      }

      // Query works_at relations pointing to this company
      const relationsResult =
        await services.kgRelationshipService.queryRelations({
          to_entity_id: companyId,
          relation_type: 'works_at',
        });

      if (!relationsResult.success || !relationsResult.data) {
        return {
          success: true,
          data: {
            contacts: [],
            totalCurrent: 0,
            totalFormer: 0,
          },
        };
      }

      // Filter by is_current if needed
      let relations = relationsResult.data;
      if (!includeFormer) {
        relations = relations.filter(
          (r) =>
            r.properties?.is_current === true ||
            r.properties?.is_current === 1 ||
            r.properties?.is_current === 'true'
        );
      }

      if (relations.length === 0) {
        return {
          success: true,
          data: {
            contacts: [],
            totalCurrent: 0,
            totalFormer: 0,
          },
        };
      }

      // Batch fetch contact entities
      const contactIds = relations.map((r) => r.from_entity_id);
      const contactsResult =
        await services.kgEntityService.getEntitiesByIds(contactIds);

      if (!contactsResult.success || !contactsResult.data) {
        return {
          success: true,
          data: {
            contacts: [],
            totalCurrent: 0,
            totalFormer: 0,
          },
        };
      }

      // Create map of contacts by ID
      const contactMap = new Map<string, Entity>();
      for (const contact of contactsResult.data) {
        contactMap.set(contact.id, contact);
      }

      // Transform to frontend format with employment data
      const contacts: ContactWithEmployment[] = [];
      let totalCurrent = 0;
      let totalFormer = 0;

      for (const relation of relations) {
        const contact = contactMap.get(relation.from_entity_id);
        if (!contact) continue;

        const transformed = transformContactWithEmployment(contact, relation);
        contacts.push(transformed);

        if (transformed.employment.isCurrent) {
          totalCurrent++;
        } else {
          totalFormer++;
        }
      }

      // Sort: current first, then by name
      contacts.sort((a, b) => {
        // Current employees first
        if (a.employment.isCurrent && !b.employment.isCurrent) return -1;
        if (!a.employment.isCurrent && b.employment.isCurrent) return 1;
        // Then alphabetically by display name
        return a.displayName.localeCompare(b.displayName);
      });

      logger.debug('Company contacts fetched', {
        companyId,
        totalContacts: contacts.length,
        totalCurrent,
        totalFormer,
      });

      return {
        success: true,
        data: {
          contacts,
          totalCurrent,
          totalFormer,
        },
      };
    },
  });

  // ===== DELETE ORPHAN COMPANIES =====
  factory.register({
    channel: 'company:deleteOrphans',
    schema: schemas.company.deleteOrphans,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    handler: async (params: { dry_run?: boolean }) => {
      logger.info('Delete orphan companies requested', {
        dry_run: params.dry_run,
      });

      if (!services.kgRelationshipService || !services.kgEntityService) {
        return {
          success: false,
          error: 'Required services not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      // Find orphaned Company entities (no active relationships)
      const orphansResult =
        await services.kgRelationshipService.findOrphanedEntities('Company');

      if (!orphansResult.success || !orphansResult.data) {
        return {
          success: false,
          error: orphansResult.error || 'Failed to find orphaned companies',
        };
      }

      const orphans = orphansResult.data;

      if (params.dry_run) {
        return {
          success: true,
          data: {
            count: orphans.length,
            companies: orphans.slice(0, 20).map((c: Entity) => ({
              id: c.id,
              name: c.name || c.properties?.name || 'Unknown',
            })),
            deleted: 0,
            errors: undefined as string[] | undefined,
          },
        };
      }

      // Delete each orphan
      let deleted = 0;
      const errors: string[] = [];

      for (const orphan of orphans) {
        try {
          const deleteResult = await services.kgEntityService.deleteEntity(
            orphan.id
          );
          if (deleteResult.success) {
            deleted++;
          } else {
            errors.push(
              `Failed to delete ${orphan.name || orphan.id}: ${deleteResult.error}`
            );
          }
        } catch (err) {
          errors.push(
            `Error deleting ${orphan.name || orphan.id}: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      }

      logger.info('Orphan companies deleted', {
        found: orphans.length,
        deleted,
        errors: errors.length,
      });

      return {
        success: true,
        data: {
          count: orphans.length,
          companies: [],
          deleted,
          errors: errors.length > 0 ? errors : undefined,
        },
      };
    },
  });

  logger.info('✅ Company handlers registered with factory pattern');
}
