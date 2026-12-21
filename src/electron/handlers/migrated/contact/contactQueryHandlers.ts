// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Query IPC Handlers
 * Handles contact data validation (contact:streamlined:validate)
 */
import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import type { ContactWorkflowHandlerServices } from '../contact-workflow-services.types';
import { schemas } from '../../../validation/schemas';
import { logger } from '../../../../utils/logger';

/**
 * Register all contact query operation handlers
 */
export function registerContactQueryHandlers(
  factory: IPCHandlerFactory,
  _services: ContactWorkflowHandlerServices
): void {
  // ===== VALIDATE CONTACT DATA =====
  factory.register({
    channel: 'contact:streamlined:validate',
    schema: schemas.workflow.validateContact,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async (params: any) => {
      logger.debug('Validate contact data', params);

      // Basic validation logic
      const errors: string[] = [];
      const data = params.contact_data || params;

      // Require at least one identifier
      if (!data.first_name && !data.last_name && !data.email && !data.phone) {
        errors.push('Contact must have at least a name, email, or phone');
      }

      // Validate email format if provided
      if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
        errors.push('Invalid email format');
      }

      // Validate phone format if provided
      if (data.phone && !/^[\d\s\-+()]+$/.test(data.phone)) {
        errors.push('Invalid phone format');
      }

      const isValid = errors.length === 0;

      return {
        success: true,
        data: {
          valid: isValid,
          errors,
          warnings: [],
        },
      };
    },
  });

  logger.info('✅ Contact query handlers registered');
}
