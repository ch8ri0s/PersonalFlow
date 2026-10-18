// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact CRUD IPC Handlers
 * Handles contact creation, updating, and streamlined workflows
 */
import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import type { ContactWorkflowHandlerServices } from '../contact-workflow-services.types';
import {
  schemas,
  workflowCreateContactSchema,
  workflowUpdateContactSchema,
  workflowStreamlinedCreateSchema,
} from '../../../validation/schemas';
import { logger } from '../../../../utils/logger';
import { sanitizeStrings } from '../../../../services/kg/validators/SanitizationHelpers';
import { broadcastKgChange } from '../../utils/kgChangeBroadcast';
import { writeManualEditSourceRecord } from '../../../../services/kg/workflows/contactWorkflow/manualEditSourceRecordTap';
import type { z } from 'zod';

// Infer types from Zod schemas for type safety
type CreateContactParams = z.infer<typeof workflowCreateContactSchema>;
type UpdateContactParams = z.infer<typeof workflowUpdateContactSchema>;
type StreamlinedCreateParams = z.infer<typeof workflowStreamlinedCreateSchema>;

/**
 * Register all contact CRUD operation handlers
 */

export function registerContactCRUDHandlers(
  factory: IPCHandlerFactory,
  services: ContactWorkflowHandlerServices
): void {
  // ===== CREATE CONTACT WORKFLOW =====
  factory.register({
    channel: 'kg:workflow:createContact',
    schema: schemas.workflow.createContact,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 per minute

    handler: async (params: CreateContactParams) => {
      logger.debug('Workflow: Creating contact', {
        hasData: !!params.contact_data,
      });

      if (!services.kgContactWorkflowService) {
        return {
          success: false,
          error: 'Contact creation service is not available',
        };
      }

      // Sanitize input to prevent XSS
      const sanitizedData = { ...params.contact_data };
      sanitizeStrings(sanitizedData);

      const result = await services.kgContactWorkflowService.createContact({
        contact_data: sanitizedData,
        create_relations: params.create_relations ?? true,
      });

      // Refresh live list views (Contacts page, dashboard, graph): the
      // renderer's UnifiedDataFacade clears its Contact cache on this
      // event. Without it a created contact stays invisible until the
      // user navigates away and back.
      if (result.success && result.data?.contact?.id) {
        broadcastKgChange({
          entityType: 'Contact',
          operation: 'created',
          entityId: result.data.contact.id,
        });
      }

      return result;
    },
  });

  // ===== UPDATE CONTACT WORKFLOW =====
  factory.register({
    channel: 'kg:workflow:updateContact',
    schema: schemas.workflow.updateContact,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute

    handler: async (params: UpdateContactParams) => {
      logger.debug('Workflow: Updating contact', {
        contact_id: params.contact_id,
        hasContactData: !!params.contact_data,
        addEmailsCount: params.add_emails?.length || 0,
        removeEmailsCount: params.remove_emails?.length || 0,
        addPhonesCount: params.add_phones?.length || 0,
        removePhonesCount: params.remove_phones?.length || 0,
        addVideoAccountsCount: params.add_video_accounts?.length || 0,
        removeVideoAccountsCount: params.remove_video_accounts?.length || 0,
      });

      if (!services.kgContactWorkflowService) {
        return {
          success: false,
          error: 'Contact update service is not available',
        };
      }

      // Sanitize input to prevent XSS
      const sanitizedContactData = params.contact_data
        ? { ...params.contact_data }
        : undefined;
      if (sanitizedContactData) {
        sanitizeStrings(sanitizedContactData);
      }

      const result = await services.kgContactWorkflowService.updateContact(
        params.contact_id,
        {
          contact_data: sanitizedContactData,
          add_emails: params.add_emails,
          remove_emails: params.remove_emails,
          update_emails: params.update_emails,
          add_phones: params.add_phones,
          remove_phones: params.remove_phones,
          update_phones: params.update_phones,
          add_video_accounts: params.add_video_accounts,
          remove_video_accounts: params.remove_video_accounts,
          update_video_accounts: params.update_video_accounts,
          user_id: params.user_id,
          // Story 40.2: an IPC contact edit is a user edit in the field_update log.
          source: 'user',
        }
      );

      // Refresh live list/detail views for the edited contact. The
      // contact id is always known here, so broadcast on success even
      // when the service result omits the full entity.
      if (result.success) {
        // Same tap as kg:entity:update: a user edit must land in the
        // `manual` survivorship tier so Apple/LinkedIn/Gmail payloads
        // cannot overlay the saved value on projected reads.
        // Non-empty check, not truthiness: workflowUpdateContactSchema declares
        // `contact_data: z.record(...).optional().default({})` and the factory
        // hands the handler the Zod *output*, so params.contact_data is always
        // at least `{}` — and `{}` is truthy. A bare truthiness guard here is
        // dead, firing the tap on email-/phone-only edits.
        if (Object.keys(sanitizedContactData ?? {}).length > 0) {
          writeManualEditSourceRecord(
            services,
            params.contact_id,
            sanitizedContactData,
            'kg:workflow:updateContact'
          );
        }
        broadcastKgChange({
          entityType: 'Contact',
          operation: 'updated',
          entityId: params.contact_id,
        });
      }

      return result;
    },
  });

  // ===== STREAMLINED CONTACT CREATION (Legacy compatibility) =====
  factory.register({
    channel: 'contact:streamlined:create',
    schema: schemas.workflow.streamlinedCreate,
    rateLimit: { maxRequests: 30, windowMs: 60000 }, // 30 per minute

    handler: async (params: StreamlinedCreateParams) => {
      logger.debug('Streamlined contact creation', {
        hasData: !!params.streamlined_data,
      });

      if (!services.kgContactWorkflowService) {
        return {
          success: false,
          error: 'Contact creation service is not available',
        };
      }

      // Check payload size to prevent DoS
      const payloadSize = JSON.stringify(params).length;
      const MAX_PAYLOAD_SIZE = 100 * 1024; // 100KB
      if (payloadSize > MAX_PAYLOAD_SIZE) {
        logger.error('Payload size exceeds limit', { size: payloadSize });
        return {
          success: false,
          error:
            'Contact data is too large. Please reduce the size of notes or other fields.',
        };
      }

      // ContactModal already sends data in correct KG format
      // No transformation needed - data arrives as {address, is_primary, type} for emails
      // and {number, is_primary, type, country_code} for phones
      const streamlined = params.streamlined_data;

      logger.debug('Streamlined data received', {
        hasFirstName: !!streamlined.first_name,
        hasLastName: !!streamlined.last_name,
        hasEmails: !!streamlined.emails?.length,
        hasPhones: !!streamlined.phones?.length,
        hasCompany: !!streamlined.company,
        emailCount: streamlined.emails?.length ?? 0,
        phoneCount: streamlined.phones?.length ?? 0,
      });

      const contactData = {
        ...streamlined,
        // Data is already in correct format from ContactModal
        emails: streamlined.emails || [],
        phones: streamlined.phones || [],
      };

      // Sanitize input to prevent XSS
      sanitizeStrings(contactData);

      const skipDuplicateCheck = params.workflow_options.skip_duplicate_check;

      // Phase 1: If duplicate check is enabled, run check_only first
      // to give the user a chance to review before creating
      if (!skipDuplicateCheck) {
        const checkResult =
          await services.kgContactWorkflowService.createContact({
            contact_data: contactData,
            auto_deduplicate: true,
            skip_deduplication: false,
            check_only: true,
            create_relations: false,
          });

        // If duplicates found, return confirmation request to frontend
        if (
          checkResult.success &&
          checkResult.data?.requires_confirmation &&
          checkResult.data.duplicates_found.length > 0
        ) {
          const duplicates = checkResult.data.duplicates_found.map(
            (entity: any) => {
              const props = entity.properties || {};
              return {
                id: entity.id,
                name:
                  entity.name ||
                  `${props.first_name || ''} ${props.last_name || ''}`.trim(),
                firstName: props.first_name || '',
                lastName: props.last_name || '',
                email: props.email || '',
                phone: props.phone || '',
                company: props.company || '',
                jobTitle: props.job_title || props.title || '',
                confidence: entity.confidence ?? 0.8,
                matchReasons: checkResult.data!.warnings || [],
              };
            }
          );

          logger.info(
            'Duplicate check found matches, requesting confirmation',
            {
              duplicateCount: duplicates.length,
            }
          );

          return {
            success: true,
            data: {
              requiresConfirmation: true,
              confirmationData: {
                duplicates,
                message: `Found ${duplicates.length} potential duplicate(s)`,
              },
            },
          };
        }
        // If check failed, fall through to create anyway (don't block on check errors)
        if (!checkResult.success) {
          logger.warn('Duplicate check failed, proceeding with creation', {
            error: checkResult.error,
          });
        }
      }

      // Phase 2: Create the contact (no duplicate check needed)
      const workflowOptions = {
        contact_data: contactData,
        auto_deduplicate: false,
        skip_deduplication: true,
        create_relations: true,
        skip_company_extraction:
          params.workflow_options.skip_company_extraction,
        background_mode: params.workflow_options.background_mode,
      };

      const result =
        await services.kgContactWorkflowService.createContact(workflowOptions);

      // Transform backend response to frontend format
      if (result.success && result.data) {
        // Refresh live list views now that the contact is persisted.
        if (result.data.contact?.id) {
          broadcastKgChange({
            entityType: 'Contact',
            operation: 'created',
            entityId: result.data.contact.id,
          });
        }

        return {
          success: true,
          data: {
            contactId: result.data.contact?.id,
            contact: result.data.contact,
            wasMerged: result.data.was_merged,
            createdRelations: result.data.created_relations,
            duplicatesFound: result.data.duplicates_found,
            warnings: result.data.warnings,
          },
        };
      }

      return result;
    },
  });

  logger.info('✅ Contact CRUD handlers registered');
}
