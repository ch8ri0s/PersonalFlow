// SPDX-License-Identifier: EUPL-1.2
/**
 * `company:search` IPC handler — name-based company search with simple
 * pagination. Returns up to `limit` companies plus a `hasMore` flag and
 * the total un-truncated count from the search service.
 *
 * Phase 2.2a split — extracted from companyHandlers.ts.
 */
import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import type { CompanyHandlerServices } from '../company-services.types';
import { schemas } from '../../../validation/schemas';
import { logger } from '../../../../utils/logger';

export function registerCompanySearchHandlers(
  factory: IPCHandlerFactory,
  services: CompanyHandlerServices
): void {
  factory.register({
    channel: 'company:search',
    schema: schemas.company.search,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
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
}
