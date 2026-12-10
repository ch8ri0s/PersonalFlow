// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Batch IPC Handlers
 * Handles batch operations (batch create, import, export, add contact methods)
 */
import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import type { ContactWorkflowHandlerServices } from '../contact-workflow-services.types';
import { schemas } from '../../../validation/schemas';
import { logger } from '../../../../utils/logger';

/**
 * Concurrency limit for batch contact creation.
 * Matches the limit used in contactBulkOperationsHandlers to avoid hammering SQLite.
 */
const BATCH_CONCURRENCY = 10;

/**
 * Helper function to batch create contacts
 * Reduces code duplication between batch:create and import handlers
 */
async function batchCreateContacts(
  contacts: any[],
  kgContactWorkflowService: any
): Promise<{
  success: boolean;
  data: {
    total: number;
    successful: number;
    failed: number;
    results: any[];
  };
}> {
  const allContacts = contacts || [];
  const results: any[] = [];

  // Process in parallel batches with concurrency limit to avoid lock contention
  for (let i = 0; i < allContacts.length; i += BATCH_CONCURRENCY) {
    const batch = allContacts.slice(i, i + BATCH_CONCURRENCY);
    const batchResults = await Promise.all(
      batch.map((contactData: any) =>
        kgContactWorkflowService.createContact({
          contact_data: contactData,
          create_relations: true,
        })
      )
    );
    results.push(...batchResults);
  }

  return {
    success: true,
    data: {
      total: results.length,
      successful: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    },
  };
}

/**
 * Register all contact batch operation handlers
 */

export function registerContactBatchHandlers(
  factory: IPCHandlerFactory,
  services: ContactWorkflowHandlerServices
): void {
  // ===== BATCH CREATE =====
  factory.register({
    channel: 'contact:batch:create',
    schema: schemas.workflow.batchCreate,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute (batch operations)
    handler: async (params: any) => {
      logger.debug('Batch create contacts', {
        count: params.contacts?.length || 0,
      });

      if (!services.kgContactWorkflowService) {
        return {
          success: false,
          error: 'Contact workflow service is not available',
        };
      }

      return await batchCreateContacts(
        params.contacts,
        services.kgContactWorkflowService
      );
    },
  });

  logger.info('✅ Contact batch handlers registered');
}
