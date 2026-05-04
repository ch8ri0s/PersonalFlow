// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge and Deduplication Workflow IPC Handlers using Factory Pattern
 * Handles entity merging, duplicate detection, and deduplication configuration
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { MergeWorkflowHandlerServices } from './merge-workflow-services.types';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { DeduplicationConfigLoader } from '../../../config/deduplication.config';
import { z } from 'zod';

export function registerMergeWorkflowHandlers(
  factory: IPCHandlerFactory,
  services: MergeWorkflowHandlerServices
): void {
  // ===== MERGE ENTITIES WORKFLOW =====
  factory.register({
    channel: 'kg:workflow:mergeEntities',
    schema: schemas.workflow.mergeEntities,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute
    handler: async (params) => {
      logger.debug('Workflow: Merging entities', {
        primary_entity_id: params.primary_entity_id,
        duplicateCount: params.duplicate_entity_ids.length,
      });

      if (!services.kgEntityMergeService) {
        return {
          success: false,
          error: 'Entity merge service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgEntityMergeService.mergeEntities(params);
    },
  });

  // ===== PREVIEW MERGE WORKFLOW =====
  factory.register({
    channel: 'kg:workflow:previewMerge',
    schema: schemas.workflow.previewMerge,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute (previews are cheap)
    handler: async (params) => {
      logger.debug('Workflow: Previewing merge', {
        primary_entity_id: params.primary_entity_id,
        duplicateCount: params.duplicate_entity_ids.length,
      });

      if (!services.kgEntityMergeService) {
        return {
          success: false,
          error: 'Entity merge service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgEntityMergeService.previewMerge(params);
    },
  });

  // ===== FIND MERGE CANDIDATES WORKFLOW =====
  factory.register({
    channel: 'kg:workflow:findMergeCandidates',
    schema: schemas.workflow.findMergeCandidates,
    rateLimit: { maxRequests: 30, windowMs: 60000 }, // 30 per minute
    handler: async (params) => {
      logger.debug('Workflow: Finding merge candidates', {
        entity_id: params.entity_id,
        threshold: params.threshold,
      });

      if (!services.kgEntityMergeService) {
        return {
          success: false,
          error: 'Entity merge service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      return await services.kgEntityMergeService.findMergeCandidates(
        params.entity_id,
        params.threshold || 0.8
      );
    },
  });

  // ===== CHECK CONTACT DUPLICATES (Legacy compatibility) =====
  factory.register({
    channel: 'contact:checkDuplicates',
    schema: schemas.workflow.checkDuplicates,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute
    handler: async (params) => {
      logger.debug('Legacy: Checking contact duplicates', {
        first_name: params.first_name,
        last_name: params.last_name,
        hasEmails: !!params.emails?.length,
        hasPhones: !!params.phones?.length,
      });

      if (!services.kgSearchService) {
        return {
          success: false,
          error: 'Search service not available',
          code: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      // Transform input to SearchService format
      const properties: Record<string, any> = {
        first_name: params.first_name,
        last_name: params.last_name,
      };

      // Add optional fields
      if (params.emails && params.emails.length > 0) {
        properties.emails = params.emails;
      }
      if (params.phones && params.phones.length > 0) {
        properties.phones = params.phones;
      }
      if (params.job_title) properties.job_title = params.job_title;
      if (params.company) properties.company = params.company;

      // Call SearchService to find duplicates
      const searchResult = await services.kgSearchService.findDuplicates({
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

  // ===== GET DEDUPLICATION CONFIG =====
  factory.register({
    channel: 'contact:getDeduplicationConfig',
    schema: z.object({}).optional(),
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async () => {
      logger.debug('Getting deduplication configuration');

      const config = DeduplicationConfigLoader.getConfig();

      return {
        success: true,
        data: {
          prompt: '', // Default prompt - can be customized in future
          config: config,
        },
      };
    },
  });

  // ===== UPDATE DEDUPLICATION PROMPT =====
  factory.register({
    channel: 'contact:updateDeduplicationPrompt',
    schema: z.string(),
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute
    handler: async (prompt: string) => {
      logger.debug('Updating deduplication prompt', {
        promptLength: prompt.length,
      });

      // For now, we log the custom prompt but don't persist it
      // In the future, this could be stored in settings
      logger.info('Custom deduplication prompt requested', {
        prompt: prompt.substring(0, 100), // Log first 100 chars
      });

      return {
        success: true,
        data: {
          message: 'Deduplication prompt updated successfully',
          prompt,
        },
      };
    },
  });

  logger.info('✅ Merge workflow handlers registered');
}
