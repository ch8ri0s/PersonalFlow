/**
 * Company IPC Handlers using Factory Pattern
 * Handles company search, tagging, and enrichment operations
 */
import { BrowserWindow } from 'electron';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';

/**
 * Send update to all renderer windows
 */
function sendToAllWindows(channel: string, data: any): void {
  const windows = BrowserWindow.getAllWindows();
  windows.forEach((window) => {
    window.webContents.send(channel, data);
  });
}

// eslint-disable-next-line max-lines-per-function
export function registerCompanyHandlers(
  factory: IPCHandlerFactory,
  services: Services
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
        throw new Error('Search service is not available');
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
        {
          entity_type: 'Company',
          limit: limit + 1, // Fetch one extra to check if there are more
        }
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
    // eslint-disable-next-line complexity
    handler: async (params: any) => {
      logger.debug('Auto-tagging contacts for company', {
        companyId: params.companyId,
        tagName: params.tagName,
      });

      if (
        !services.kgRelationshipService ||
        !services.kgEntityService ||
        !services.kgSearchService
      ) {
        throw new Error('Required services not available');
      }

      const { companyId, tagName, tagColor } = params;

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
            relation_type: 'has_tag',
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
              type: 'has_tag',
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
  // eslint-disable-next-line complexity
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
    schema: undefined,
    rateLimit: { maxRequests: 5, windowMs: 60000 },
    // eslint-disable-next-line complexity
    handler: async (params: any) => {
      logger.info('Starting bulk company enrichment', {
        companyIds: params.companyIds?.length || 0,
        selectedCompanyIds: params.selectedCompanyIds?.length || 0,
      });

      if (!services.kgEntityService || !services.kgIntelligenceService) {
        throw new Error('Required services not available');
      }

      const companyIds = params.companyIds || params.selectedCompanyIds || [];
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
        // eslint-disable-next-line security/detect-object-injection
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

  logger.info('✅ Company handlers registered with factory pattern');
}
