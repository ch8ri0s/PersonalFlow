// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Query IPC Handlers
 * Handles contact queries (relationships, validation)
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
  services: ContactWorkflowHandlerServices
): void {
  // ===== GET CONTACT RELATIONSHIPS =====
  factory.register({
    channel: 'contact:getRelationships',
    schema: schemas.workflow.getRelationships,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async (params: any) => {
      logger.debug('Getting relationships for contact', {
        contact_id: params.contact_id,
      });

      if (!services.kgRelationshipService || !services.kgEntityService) {
        return {
          success: false,
          error: 'Required services not available',
        };
      }

      // Get all relations for this contact using queryRelations
      const relations = await services.kgRelationshipService.queryRelations({
        from_entity_id: params.contact_id,
      });

      if (!relations.success || !relations.data) {
        return { success: true, data: [] };
      }

      // Fetch the related entities using batch fetch (eliminates N+1)
      const entityIds = relations.data.map((rel) => rel.to_entity_id);

      if (entityIds.length === 0) {
        return { success: true, data: [] };
      }

      // Use batch fetch - single query instead of N queries
      const entitiesResult =
        await services.kgEntityService.getEntitiesByIds(entityIds);

      if (!entitiesResult.success || !entitiesResult.data) {
        return { success: true, data: [] };
      }

      // Create a map for O(1) lookup
      const entityMap = new Map(
        entitiesResult.data.map((entity) => [entity.id, entity])
      );

      // Build relationships array
      const relationships = relations.data
        .map((relation) => {
          const entity = entityMap.get(relation.to_entity_id);
          return entity ? { relation, entity } : null;
        })
        .filter((rel) => rel !== null);

      return { success: true, data: relationships };
    },
  });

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
