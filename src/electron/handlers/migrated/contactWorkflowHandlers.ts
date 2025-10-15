/* eslint-disable max-lines-per-function, complexity -- Contact workflow handlers require multiple complex operations */
/**
 * Contact Workflow IPC Handlers using Factory Pattern
 * Handles contact CRUD, notes, and relationship operations
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';

export function registerContactWorkflowHandlers(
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

      if (!services.kgContactWorkflowService) {
        logger.error('ContactWorkflowService not available');
        throw new Error('Contact creation service is not available');
      }

      return await services.kgContactWorkflowService.createContact({
        contact_data: params.contact_data,
        create_relations: params.create_relations ?? true,
      });
    },
  });

  // ===== UPDATE CONTACT WORKFLOW =====
  factory.register({
    channel: 'kg:workflow:updateContact',
    schema: schemas.workflow.updateContact,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute
    handler: async (params) => {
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
        logger.error('ContactWorkflowService not available');
        throw new Error('Contact update service is not available');
      }

      return await services.kgContactWorkflowService.updateContact(
        params.contactId,
        {
          contact_data: params.contact_data,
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
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 per minute
    handler: async (params) => {
      logger.info('Legacy: Streamlined contact creation', {
        firstName: params.streamlinedData.first_name,
        lastName: params.streamlinedData.last_name,
        emailsReceived: params.streamlinedData.emails,
        phonesReceived: params.streamlinedData.phones,
        companyReceived: params.streamlinedData.company,
      });

      if (!services.kgContactWorkflowService) {
        logger.error('ContactWorkflowService not available');
        throw new Error('Contact creation service is not available');
      }

      // Check payload size to prevent DoS
      const payloadSize = JSON.stringify(params).length;
      const MAX_PAYLOAD_SIZE = 100 * 1024; // 100KB
      if (payloadSize > MAX_PAYLOAD_SIZE) {
        logger.error('Payload size exceeds limit', { size: payloadSize });
        throw new Error(
          'Contact data is too large. Please reduce the size of notes or other fields.'
        );
      }

      // ContactModal already sends data in correct KG format
      // No transformation needed - data arrives as {address, is_primary, type} for emails
      // and {number, is_primary, type, country_code} for phones
      const streamlined = params.streamlinedData;

      logger.debug('Streamlined data received', {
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

      const workflowOptions: any = {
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

  // ===== CONTACT NOTES OPERATIONS =====
  factory.register({
    channel: 'contact:getNotes',
    schema: schemas.workflow.getNotes,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async (params) => {
      logger.debug('Getting notes for contact', {
        contactId: params.contactId,
      });

      if (!services.kgRelationshipService || !services.kgEntityService) {
        throw new Error('Required services not available');
      }

      // Get all Note entities related to this contact via has_note relations
      const relations = await services.kgRelationshipService.queryRelations({
        from_entity_id: params.contactId,
        relation_type: 'has_note',
      });

      if (!relations.success || !relations.data) {
        return { success: true, data: [] };
      }

      // Get the actual note entities
      const notes: any[] = [];
      for (const relation of relations.data) {
        const noteResult = await services.kgEntityService.getEntity(
          relation.to_entity_id
        );
        if (noteResult.success && noteResult.data) {
          notes.push(noteResult.data);
        }
      }

      return { success: true, data: notes };
    },
  });

  factory.register({
    channel: 'contact:addNote',
    schema: schemas.workflow.addNote,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute
    handler: async (params) => {
      logger.debug('Adding note to contact', {
        contactId: params.contactId,
        hasTitle: !!params.title,
      });

      if (!services.kgEntityService || !services.kgRelationshipService) {
        throw new Error('Required services not available');
      }

      // Create note entity
      const noteResult = await services.kgEntityService.createEntity({
        type: 'Note',
        data: {
          content: params.content,
          title: params.title || '',
          created_by: params.userId,
        },
      });

      if (!noteResult.success || !noteResult.data) {
        throw new Error('Failed to create note entity');
      }

      // Create relation
      const relationResult =
        await services.kgRelationshipService.createRelation({
          from: params.contactId,
          to: noteResult.data.id,
          type: 'has_note',
          properties: {},
        });

      if (!relationResult.success) {
        logger.error('Failed to create note relation:', relationResult.error);
      }

      return {
        success: true,
        data: noteResult.data,
      };
    },
  });

  factory.register({
    channel: 'contact:deleteNote',
    schema: schemas.workflow.deleteNote,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute
    handler: async (params) => {
      logger.debug('Deleting note', {
        noteId: params.noteId,
      });

      if (!services.kgEntityService) {
        throw new Error('Entity service not available');
      }

      return await services.kgEntityService.deleteEntity(params.noteId);
    },
  });

  // ===== CONTACT RELATIONSHIPS =====
  factory.register({
    channel: 'contact:getRelationships',
    schema: schemas.workflow.getRelationships,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async (params) => {
      logger.debug('Getting relationships for contact', {
        contactId: params.contactId,
      });

      if (!services.kgRelationshipService || !services.kgEntityService) {
        throw new Error('Required services not available');
      }

      // Get all relations for this contact using queryRelations
      const relations = await services.kgRelationshipService.queryRelations({
        from_entity_id: params.contactId,
      });

      if (!relations.success || !relations.data) {
        return { success: true, data: [] };
      }

      // Fetch the related entities
      const relationships: any[] = [];
      for (const relation of relations.data) {
        const entityResult = await services.kgEntityService.getEntity(
          relation.to_entity_id
        );
        if (entityResult.success && entityResult.data) {
          relationships.push({
            relation,
            entity: entityResult.data,
          });
        }
      }

      return { success: true, data: relationships };
    },
  });

  logger.info('✅ Contact workflow handlers registered');
}
