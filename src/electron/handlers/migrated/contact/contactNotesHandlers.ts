/**
 * Contact Notes IPC Handlers
 * Handles contact note operations (get, add, delete)
 */
import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import { Services } from '../../../../types/serviceManager';
import { schemas } from '../../../validation/schemas';
import { logger } from '../../../../utils/logger';

/**
 * Register all contact notes operation handlers
 */
export function registerContactNotesHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  // ===== GET CONTACT NOTES =====
  factory.register({
    channel: 'contact:getNotes',
    schema: schemas.workflow.getNotes,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async (params: any) => {
      logger.debug('Getting notes for contact', {
        contactId: params.contactId,
      });

      if (!services.kgRelationshipService || !services.kgEntityService) {
        return {
          success: false,
          error: 'Required services not available',
        };
      }

      // Get all Note entities related to this contact via has_note relations
      const relations = await services.kgRelationshipService.queryRelations({
        from_entity_id: params.contactId,
        relation_type: 'has_note',
      });

      if (!relations.success || !relations.data) {
        return { success: true, data: [] };
      }

      // Get the actual note entities using batch fetch (eliminates N+1)
      const noteIds = relations.data.map((rel) => rel.to_entity_id);

      if (noteIds.length === 0) {
        return { success: true, data: [] };
      }

      // Use batch fetch - single query instead of N queries
      const notesResult =
        await services.kgEntityService.getEntitiesByIds(noteIds);

      if (!notesResult.success || !notesResult.data) {
        return { success: true, data: [] };
      }

      return { success: true, data: notesResult.data };
    },
  });

  // ===== ADD NOTE TO CONTACT =====
  factory.register({
    channel: 'contact:addNote',
    schema: schemas.workflow.addNote,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute
    handler: async (params: any) => {
      logger.debug('Adding note to contact', {
        contactId: params.contactId,
        hasTitle: !!params.title,
      });

      if (!services.kgEntityService || !services.kgRelationshipService) {
        return {
          success: false,
          error: 'Required services not available',
        };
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
        return {
          success: false,
          error: 'Failed to create note entity',
        };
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

  // ===== DELETE NOTE =====
  factory.register({
    channel: 'contact:deleteNote',
    schema: schemas.workflow.deleteNote,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute
    handler: async (params: any) => {
      logger.debug('Deleting note', {
        noteId: params.noteId,
      });

      if (!services.kgEntityService) {
        return {
          success: false,
          error: 'Entity service not available',
        };
      }

      return await services.kgEntityService.deleteEntity(params.noteId);
    },
  });

  logger.info('✅ Contact notes handlers registered');
}
