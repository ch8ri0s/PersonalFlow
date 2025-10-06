/**
 * Workflow IPC Handlers using Factory Pattern
 * Migrated from unifiedHandlers.ts with Zod validation
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';

export function registerWorkflowHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  // ===== CREATE CONTACT WORKFLOW =====
  factory.register({
    channel: 'kg:workflow:createContact',
    schema: schemas.workflow.createContact,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 per minute
    handler: async (params) => {
      logger.debug('Workflow: Creating contact', {
        hasData: !!params.contact_data,
      });

      if (!services.kgWorkflowService) {
        logger.error('WorkflowService not available');
        throw new Error('Contact creation service is not available');
      }

      return await services.kgWorkflowService.createContact({
        contact_data: params.contact_data,
        create_relations: params.create_relations ?? true,
      });
    },
  });

  // ===== MERGE ENTITIES WORKFLOW =====
  factory.register({
    channel: 'kg:workflow:mergeEntities',
    schema: schemas.workflow.mergeEntities,
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 per minute
    handler: async (params) => {
      logger.debug('Workflow: Merging entities', {
        primaryId: params.primary_entity_id,
        duplicateCount: params.duplicate_entity_ids.length,
      });

      if (!services.kgEntityMergeService) {
        throw new Error('Entity merge service not available');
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
        primaryId: params.primary_entity_id,
        duplicateCount: params.duplicate_entity_ids.length,
      });

      if (!services.kgEntityMergeService) {
        throw new Error('Entity merge service not available');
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
        entityId: params.entityId,
        threshold: params.threshold,
      });

      if (!services.kgEntityMergeService) {
        throw new Error('Entity merge service not available');
      }

      return await services.kgEntityMergeService.findMergeCandidates(
        params.entityId,
        params.threshold || 0.8
      );
    },
  });

  // ===== IMPORT WORKFLOW =====
  factory.register({
    channel: 'kg:workflow:import',
    schema: schemas.workflow.import,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute (imports are expensive)
    handler: async (params) => {
      logger.debug('Workflow: Importing data', { format: params.format });

      if (!services.kgWorkflowService) {
        throw new Error('Workflow service not available');
      }

      return await services.kgWorkflowService.importData(
        params.data,
        params.format
      );
    },
  });

  // ===== DEDUPLICATE ALL WORKFLOW =====
  factory.register({
    channel: 'kg:workflow:deduplicateAll',
    schema: schemas.workflow.deduplicateAll.optional(),
    rateLimit: { maxRequests: 2, windowMs: 60000 }, // 2 per minute (very expensive)
    handler: async (params) => {
      logger.debug('Workflow: Deduplicating all entities', params);

      if (!services.kgWorkflowService) {
        throw new Error('Workflow service not available');
      }

      return await services.kgWorkflowService.deduplicateAllEntities();
    },
  });

  logger.info('✅ Workflow handlers registered with factory pattern');
}
