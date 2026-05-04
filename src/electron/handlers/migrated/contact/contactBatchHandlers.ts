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

  // ===== EXPORT CONTACTS =====
  factory.register({
    channel: 'contact:export',
    schema: schemas.workflow.exportContacts,
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute
    handler: async (params: any) => {
      logger.debug('Export contacts', {
        format: params.format || 'json',
        filters: params.filters,
      });

      if (!services.kgEntityService) {
        return {
          success: false,
          error: 'Entity service is not available',
        };
      }

      // Query all contacts with filters
      const result = await services.kgEntityService.queryEntities({
        type: 'Contact',
        limit: params.limit || 10000,
        offset: params.offset || 0,
      });

      if (!result.success || !result.data?.entities) {
        return {
          success: false,
          error: 'Failed to fetch contacts',
        };
      }

      // Format based on requested format
      const format = params.format || 'json';
      let exportData: any;

      if (format === 'csv') {
        // Convert to CSV format
        const headers = [
          'id',
          'first_name',
          'last_name',
          'email',
          'phone',
          'company',
          'job_title',
        ];
        const rows = result.data.entities.map((contact: any) => {
          const props = contact.properties || {};
          return [
            contact.id,
            props.first_name || '',
            props.last_name || '',
            props.email || '',
            props.phone || '',
            props.company || '',
            props.job_title || '',
          ];
        });

        exportData = {
          headers,
          rows,
          format: 'csv',
        };
      } else {
        // JSON format (default)
        exportData = {
          contacts: result.data.entities,
          total: result.data.total,
          format: 'json',
        };
      }

      return {
        success: true,
        data: exportData,
      };
    },
  });

  // ===== IMPORT CONTACTS (Alias for bulk import workflow) =====
  factory.register({
    channel: 'contact:import',
    schema: schemas.workflow.batchCreate, // Same schema as batch create
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // 5 per minute
    handler: async (params: any) => {
      logger.debug('Import contacts', {
        count: params.contacts?.length || 0,
        format: params.format,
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

  // ===== ADD CONTACT METHOD (Email/Phone/Video) =====
  factory.register({
    channel: 'contact:addContactMethod',
    schema: schemas.workflow.addContactMethod,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute

    handler: async (params: any) => {
      logger.debug('Adding contact method', {
        contact_id: params.contact_id,
        method_type: params.method_type,
      });

      if (!services.kgContactRelationService) {
        return {
          success: false,
          error: 'Contact relation service is not available',
        };
      }

      const {
        contact_id: contactId,
        method_type: methodType,
        method_data: methodData,
      } = params;

      // Get the contact entity to validate it exists
      if (!services.kgEntityService) {
        return {
          success: false,
          error: 'Entity service is not available',
        };
      }

      const contactResult = await services.kgEntityService.getEntity(contactId);
      if (!contactResult.success || !contactResult.data) {
        return {
          success: false,
          error: 'Contact not found',
        };
      }

      const contact = contactResult.data;
      let relationResult;

      // Create the appropriate entity and relation based on method type.
      // The two operations (entity + relation) are not yet wrapped in a single
      // DB transaction at the service layer. To prevent orphaned entities, we
      // delete the newly created method entity if the relation creation fails.
      const createMethodAndRelation = async (
        entityPromise: Promise<{ id: string } | null>,
        relationType: string
      ): Promise<void> => {
        const methodEntity = await entityPromise;
        if (!methodEntity) {
          throw new Error(`Failed to create ${relationType} entity`);
        }
        relationResult = methodEntity;
        try {
          await services.kgContactRelationService!.createContactRelation(
            contactId,
            methodEntity.id,
            relationType,
            { is_primary: methodData.is_primary || false },
            params.user_id
          );
        } catch (relError) {
          // Roll back orphaned method entity
          if (services.kgEntityService) {
            await services.kgEntityService
              .deleteEntity(methodEntity.id)
              .catch((delErr) =>
                logger.warn('Failed to clean up orphaned method entity', {
                  entityId: methodEntity.id,
                  error: delErr,
                })
              );
          }
          throw relError;
        }
      };

      switch (methodType) {
        case 'email':
          await createMethodAndRelation(
            services.kgContactRelationService.createEmailEntity(
              methodData,
              params.user_id
            ),
            'has_email'
          );
          break;

        case 'phone':
          await createMethodAndRelation(
            services.kgContactRelationService.createPhoneEntity(
              methodData,
              params.user_id
            ),
            'has_phone'
          );
          break;

        case 'video':
          await createMethodAndRelation(
            services.kgContactRelationService.createVideoAccountEntity(
              methodData,
              params.user_id
            ),
            'has_video_account'
          );
          break;

        default:
          return {
            success: false,
            error: `Unknown contact method type: ${methodType}`,
          };
      }

      return {
        success: true,
        data: {
          contact,
          method: relationResult,
          methodType,
        },
      };
    },
  });

  logger.info('✅ Contact batch handlers registered');
}
