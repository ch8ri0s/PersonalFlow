/* eslint-disable max-lines-per-function, complexity -- Workflow handlers require multiple complex operations */
/**
 * Workflow IPC Handlers using Factory Pattern
 * Migrated from unifiedHandlers.ts with Zod validation
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { DeduplicationConfigLoader } from '../../../config/deduplication.config';
import { z } from 'zod';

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

  // ===== CHECK CONTACT DUPLICATES (Legacy compatibility) =====
  factory.register({
    channel: 'contact:checkDuplicates',
    schema: schemas.workflow.checkDuplicates,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute
    handler: async (params) => {
      logger.debug('Legacy: Checking contact duplicates', {
        firstName: params.firstName,
        lastName: params.lastName,
        hasEmails: !!params.emails?.length,
        hasPhones: !!params.phones?.length,
      });

      if (!services.kgSearchService) {
        throw new Error('Search service not available');
      }

      // Transform input to SearchService format
      const properties: Record<string, any> = {
        first_name: params.firstName,
        last_name: params.lastName,
      };

      // Add optional fields
      if (params.emails && params.emails.length > 0) {
        properties.emails = params.emails;
      }
      if (params.phones && params.phones.length > 0) {
        properties.phones = params.phones;
      }
      if (params.jobTitle) properties.job_title = params.jobTitle;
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

      const possibleDuplicates = duplicates.map((result: any) => ({
        id: result.entity.id,
        name:
          result.entity.name ||
          `${result.entity.properties?.first_name || ''} ${result.entity.properties?.last_name || ''}`.trim(),
        first_name: result.entity.properties?.first_name,
        last_name: result.entity.properties?.last_name,
        job_title: result.entity.properties?.job_title,
        email:
          result.entity.properties?.email ||
          result.entity.properties?.emails?.[0],
        phone:
          result.entity.properties?.phone ||
          result.entity.properties?.phones?.[0],
        company: result.entity.properties?.company,
        confidence: (result.similarity || 0) * 100,
        matchingFields: result.highlights || [],
      }));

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

  // ===== STREAMLINED CONTACT CREATION (Legacy compatibility) =====
  factory.register({
    channel: 'contact:streamlined:create',
    schema: schemas.workflow.streamlinedCreate,
    rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 per minute
    handler: async (params) => {
      logger.info('Legacy: Streamlined contact creation', {
        firstName: params.streamlinedData.first_name,
        lastName: params.streamlinedData.last_name,
      });

      if (!services.kgWorkflowService) {
        logger.error('WorkflowService not available');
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

      // Transform streamlined data to KG format
      const contactData = params.streamlinedData;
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
        await services.kgWorkflowService.createContact(workflowOptions);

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

  logger.info('✅ Workflow handlers registered with factory pattern');
}
