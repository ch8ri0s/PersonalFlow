// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge and Deduplication Workflow IPC Handlers using Factory Pattern
 * Handles entity merging and the legacy contact duplicate check
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { MergeWorkflowHandlerServices } from './merge-workflow-services.types';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { toDuplicateSearchProperties } from './contactDuplicateCheckInput';

export function registerMergeWorkflowHandlers(
  factory: IPCHandlerFactory,
  services: MergeWorkflowHandlerServices
): void {
  const requiresDuplicatesFacade = {
    service: () => services.duplicatesFacade,
    error: 'Entity merge service not available',
  };

  // ===== MERGE ENTITIES WORKFLOW =====
  factory.register({
    channel: 'kg:workflow:mergeEntities',
    schema: schemas.workflow.mergeEntities,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute
    requires: requiresDuplicatesFacade,
    handler: async (params, _event, _context, duplicatesFacade) => {
      logger.debug('Workflow: Merging entities', {
        primary_entity_id: params.primary_entity_id,
        duplicateCount: params.duplicate_entity_ids.length,
      });

      return await duplicatesFacade?.merge.mergeEntities(params);
    },
  });

  // ===== CHECK CONTACT DUPLICATES (Legacy compatibility) =====
  factory.register({
    channel: 'contact:checkDuplicates',
    schema: schemas.workflow.checkDuplicates,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute
    requires: {
      service: () => services.kgSearchService,
      error: 'Search service not available',
    },
    handler: async (params, _event, _context, kgSearchService) => {
      logger.debug('Legacy: Checking contact duplicates', {
        first_name: params.first_name,
        last_name: params.last_name,
        hasEmails: !!params.emails?.length,
        hasPhones: !!params.phones?.length,
      });

      const properties = toDuplicateSearchProperties(params);

      // Call SearchService to find duplicates
      const searchResult = await kgSearchService.findDuplicates({
        entity_type: 'Contact',
        properties,
        similarity_threshold: 0.7,
        max_results: 10,
      });

      if (!searchResult.success) {
        throw new Error(searchResult.error || 'Failed to check for duplicates');
      }

      const duplicates = searchResult.data || [];
      const hasDuplicates = duplicates.length > 0;
      const confidence = hasDuplicates
        ? Math.max(...duplicates.map((d) => (d.similarity || 0) * 100))
        : 0;

      const possibleDuplicates = duplicates.map((result: any) => {
        // Extract email - handle both string and object formats
        const emailValue =
          result.entity.properties?.email ||
          (Array.isArray(result.entity.properties?.emails)
            ? typeof result.entity.properties.emails[0] === 'string'
              ? result.entity.properties.emails[0]
              : result.entity.properties.emails[0]?.value
            : undefined);

        // Extract phone - handle both string and object formats
        const phoneValue =
          result.entity.properties?.phone ||
          (Array.isArray(result.entity.properties?.phones)
            ? typeof result.entity.properties.phones[0] === 'string'
              ? result.entity.properties.phones[0]
              : result.entity.properties.phones[0]?.value
            : undefined);

        return {
          id: result.entity.id,
          name:
            result.entity.name ||
            `${result.entity.properties?.first_name || ''} ${result.entity.properties?.last_name || ''}`.trim(),
          // Frontend expects camelCase
          firstName: result.entity.properties?.first_name,
          lastName: result.entity.properties?.last_name,
          jobTitle: result.entity.properties?.job_title,
          email: emailValue,
          phone: phoneValue,
          company: result.entity.properties?.company,
          confidence: (result.similarity || 0) * 100,
          matchReason: result.matchReason || 'similarity',
          matchingFields: result.highlights || [],
        };
      });

      return {
        success: true,
        data: {
          hasDuplicates,
          confidence,
          possibleDuplicates,
        },
      };
    },
  });

  logger.info('✅ Merge workflow handlers registered');
}
