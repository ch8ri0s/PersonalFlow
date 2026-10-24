// SPDX-License-Identifier: EUPL-1.2
/**
 * Import and Deduplication Workflow IPC Handlers using Factory Pattern
 * Handles bulk data import and global deduplication operations
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { ImportWorkflowHandlerServices } from './import-workflow-services.types';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';

export function registerImportWorkflowHandlers(
  factory: IPCHandlerFactory,
  services: ImportWorkflowHandlerServices
): void {
  // ===== IMPORT WORKFLOW =====
  factory.register({
    channel: 'kg:workflow:import',
    schema: schemas.workflow.import,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute (imports are expensive)
    requires: {
      service: () => services.kgWorkflowService,
      error: 'Workflow service not available',
    },
    handler: async (params, _event, _context, kgWorkflowService) => {
      logger.debug('Workflow: Importing data', { format: params.format });

      return await kgWorkflowService.importData(params.data, params.format);
    },
  });

  // ===== DEDUPLICATE ALL WORKFLOW =====
  factory.register({
    channel: 'kg:workflow:deduplicateAll',
    schema: schemas.workflow.deduplicateAll.optional(),
    rateLimit: { maxRequests: 2, windowMs: 60000 }, // 2 per minute (very expensive)
    requires: {
      service: () => services.kgWorkflowService,
      error: 'Workflow service not available',
    },
    handler: async (params, _event, _context, kgWorkflowService) => {
      logger.debug('Workflow: Deduplicating all entities', params);

      return await kgWorkflowService.deduplicateAllEntities();
    },
  });

  logger.info('✅ Import workflow handlers registered');
}
