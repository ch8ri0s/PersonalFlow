// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact CRUD IPC Handlers
 * Handles contact creation, updating, and streamlined workflows
 */
import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import { Services } from '../../../../types/serviceManager';
import {
  schemas,
  workflowCreateContactSchema,
  workflowUpdateContactSchema,
  workflowStreamlinedCreateSchema,
} from '../../../validation/schemas';
import { logger } from '../../../../utils/logger';
import { sanitizeStrings } from '../../../../services/kg/validators/SanitizationHelpers';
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
  services: Services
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

      return await services.kgContactWorkflowService.createContact({
        contact_data: sanitizedData,
        create_relations: params.create_relations ?? true,
      });
    },
  });

  // ===== UPDATE CONTACT WORKFLOW =====
  factory.register({
    channel: 'kg:workflow:updateContact',
    schema: schemas.workflow.updateContact,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute

    handler: async (params: UpdateContactParams) => {
      logger.debug('Workflow: Updating contact', {
        contactId: params.contactId,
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

      return await services.kgContactWorkflowService.updateContact(
        params.contactId,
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
        }
      );
    },
  });

  // ===== STREAMLINED CONTACT CREATION (Legacy compatibility) =====
  factory.register({
    channel: 'contact:streamlined:create',
    schema: schemas.workflow.streamlinedCreate,
    rateLimit: { maxRequests: 30, windowMs: 60000 }, // 30 per minute

    handler: async (params: StreamlinedCreateParams) => {
      logger.debug('Streamlined contact creation', {
        hasData: !!params.streamlinedData,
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
      const streamlined = params.streamlinedData;

      logger.debug('Streamlined data received', {
        hasFirstName: !!streamlined.first_name,
        hasLastName: !!streamlined.last_name,
        hasEmails: !!streamlined.emails?.length,
        hasPhones: !!streamlined.phones?.length,
        hasCompany: !!streamlined.company,
        emailSample: streamlined.emails?.[0],
        phoneSample: streamlined.phones?.[0],
      });

      const contactData = {
        ...streamlined,
        // Data is already in correct format from ContactModal
        emails: streamlined.emails || [],
        phones: streamlined.phones || [],
      };

      // Sanitize input to prevent XSS
      sanitizeStrings(contactData);

      const workflowOptions = {
        contact_data: contactData,
        auto_deduplicate: !params.workflowOptions.skipDuplicateCheck,
        skip_deduplication: params.workflowOptions.skipDuplicateCheck,
        create_relations: true,
        skip_company_extraction: params.workflowOptions.skipCompanyExtraction,
        background_mode: params.workflowOptions.backgroundMode,
      };

      // Call the atomic contact creation handler
      const result =
        await services.kgContactWorkflowService.createContact(workflowOptions);

      // Transform backend response to frontend format
      if (result.success && result.data) {
        return {
          success: true,
          contactId: result.data.contact?.id,
          contact: result.data.contact,
          wasMerged: result.data.was_merged,
          createdRelations: result.data.created_relations,
          duplicatesFound: result.data.duplicates_found,
          warnings: result.data.warnings,
        };
      }

      return result;
    },
  });

  logger.info('✅ Contact CRUD handlers registered');
}
