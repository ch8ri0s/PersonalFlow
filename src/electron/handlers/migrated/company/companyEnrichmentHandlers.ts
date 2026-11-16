// SPDX-License-Identifier: EUPL-1.2
/**
 * `company:bulkEnrichment` IPC handler — iterate up to 50 company IDs,
 * derive metadata via the intelligence service, and persist back through
 * EntityService.updateEntity. Streams `company:bulkEnrichmentProgress`
 * events to all renderer windows for live UI feedback.
 *
 * Phase 2.2a split — extracted from companyHandlers.ts.
 */
import { BrowserWindow } from 'electron';
import { IPCHandlerFactory, allServices } from '../../ipcHandlerFactory';
import type { CompanyHandlerServices } from '../company-services.types';
import { schemas } from '../../../validation/schemas';
import { logger } from '../../../../utils/logger';

const MAX_BATCH_SIZE = 50;

function sendToAllWindows(channel: string, data: any): void {
  const windows = BrowserWindow.getAllWindows();
  windows.forEach((window) => {
    window.webContents.send(channel, data);
  });
}

async function enrichSingleCompany(
  services: CompanyHandlerServices,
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

  const updateResult = await services.kgEntityService!.updateEntity(companyId, {
    properties: updateData,
  });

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

export function registerCompanyEnrichmentHandlers(
  factory: IPCHandlerFactory,
  services: CompanyHandlerServices
): void {
  factory.register({
    channel: 'company:bulkEnrichment',
    schema: schemas.company.bulkEnrichment,
    rateLimit: { maxRequests: 5, windowMs: 60000 },

    requires: {
      service: () =>
        allServices({
          kgEntityService: services.kgEntityService,
          kgIntelligenceService: services.kgIntelligenceService,
        }),
      error: 'Required services not available',
    },

    handler: async (params: any) => {
      logger.info('Starting bulk company enrichment', {
        company_ids: params.company_ids?.length || 0,
        selected_company_ids: params.selected_company_ids?.length || 0,
      });

      const companyIds =
        params.company_ids || params.selected_company_ids || [];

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
          const enrichResult = await enrichSingleCompany(services, companyId);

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
}
