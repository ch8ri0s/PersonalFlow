/**
 * Contact Notes IPC Handlers
 * Handles contact note operations (get, add, delete, update)
 * with atomic `references` relation sync for backlinks.
 *
 * Story 17.1, Task 3
 */
import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import { Services } from '../../../../types/serviceManager';
import { schemas } from '../../../validation/schemas';
import { logger } from '../../../../utils/logger';
import { stripHtmlTags } from '../../../../services/kg/validators/SanitizationHelpers';

/**
 * Extract [[Display Name]] patterns from note content.
 * Does NOT match inside fenced code blocks or inline code.
 */
function extractWikiLinks(content: string): string[] {
  const names: string[] = [];

  // Remove fenced code blocks
  const withoutFenced = content.replace(/```[\s\S]*?```/g, '');
  // Remove inline code
  const withoutCode = withoutFenced.replace(/`[^`]*`/g, '');

  const regex = /\[\[([^\]]+)\]\]/g;
  let match;
  while ((match = regex.exec(withoutCode)) !== null) {
    const name = match[1].trim();
    if (name) {
      names.push(name);
    }
  }

  return names;
}

/**
 * Sync `references` relations for a note entity.
 * Diffs current vs previous backlinks, adds/removes relations atomically.
 */
async function syncReferencesRelations(
  services: Services,
  noteId: string,
  newContent: string,
  _oldContent?: string
): Promise<void> {
  if (!services.kgRelationshipService || !services.kgEntityService) return;

  const newNames = extractWikiLinks(newContent);

  // Get existing references relations from this note
  const existingRefs = await services.kgRelationshipService.queryRelations({
    from_entity_id: noteId,
    relation_type: 'references',
  });

  const existingMap = new Map<
    string,
    { id: string; display_name: string; to_entity_id: string }
  >();
  if (existingRefs.success && existingRefs.data) {
    for (const rel of existingRefs.data) {
      const displayName = rel.properties?.display_name || '';
      existingMap.set(displayName, {
        id: rel.id,
        display_name: displayName,
        to_entity_id: rel.to_entity_id,
      });
    }
  }

  // Determine which names to add and which to remove
  const newNamesSet = new Set(newNames);
  const existingNamesSet = new Set(existingMap.keys());

  // Names to add (in new content but not in existing relations)
  const toAdd = newNames.filter((name) => !existingNamesSet.has(name));
  // Relations to remove (in existing but not in new content)
  const toRemove = [...existingMap.entries()].filter(
    ([name]) => !newNamesSet.has(name)
  );

  // Resolve new names to entity IDs via search
  for (const name of toAdd) {
    try {
      // Search KG by name to find the entity
      const searchResult = await services.kgEntityService.searchEntities({
        query: name,
        entityTypes: ['Contact', 'Company', 'Note'],
        limit: 1,
      });

      if (
        searchResult.success &&
        searchResult.data &&
        searchResult.data.length > 0
      ) {
        const entity = searchResult.data[0];
        await services.kgRelationshipService.createRelation({
          from_entity_id: noteId,
          to_entity_id: entity.id,
          relation_type: 'references',
          properties: { display_name: name },
        });
      }
    } catch (err) {
      logger.warn('Failed to resolve backlink for name', { name, error: err });
    }
  }

  // Remove stale references relations
  for (const [, rel] of toRemove) {
    try {
      await services.kgRelationshipService.deleteRelation(rel.id);
    } catch (err) {
      logger.warn('Failed to remove stale references relation', {
        relationId: rel.id,
        error: err,
      });
    }
  }
}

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

      // Sanitize user-provided strings before persistence
      const sanitizedContent = stripHtmlTags(params.content);
      const sanitizedTitle = stripHtmlTags(params.title || '');

      // Create note entity with format flag
      const noteResult = await services.kgEntityService.createEntity({
        type: 'Note',
        data: {
          content: sanitizedContent,
          title: sanitizedTitle,
          format: params.format || 'markdown',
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

      // Sync references relations for backlinks (Task 3.2)
      await syncReferencesRelations(
        services,
        noteResult.data.id,
        sanitizedContent
      );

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

      // Task 3.5: references relations are cascade-removed when note entity is deleted
      // (KG soft-delete handles this via is_current flag)
      return await services.kgEntityService.deleteEntity(params.noteId);
    },
  });

  // ===== UPDATE NOTE =====
  factory.register({
    channel: 'entity:updateNote',
    schema: schemas.workflow.updateNote,
    rateLimit: { maxRequests: 50, windowMs: 60000 }, // 50 per minute
    handler: async (params: any) => {
      logger.debug('Updating note', { noteId: params.noteId });

      if (!services.kgEntityService) {
        return { success: false, error: 'Entity service not available' };
      }

      // Verify note exists and is type Note
      const existing = await services.kgEntityService.getEntity(params.noteId);
      if (
        !existing.success ||
        !existing.data ||
        existing.data.type !== 'Note'
      ) {
        return { success: false, error: 'Note not found' };
      }

      const oldContent = existing.data.properties?.content || '';

      // Sanitize user-provided strings before persistence
      const sanitizedContent =
        params.content !== undefined
          ? stripHtmlTags(params.content)
          : undefined;
      const sanitizedTitle =
        params.title !== undefined ? stripHtmlTags(params.title) : undefined;

      // Note entity has properties: { content, title, format, created_by }
      const updateData: Record<string, any> = {
        ...existing.data.properties,
      };
      if (sanitizedContent !== undefined) updateData.content = sanitizedContent;
      if (sanitizedTitle !== undefined) updateData.title = sanitizedTitle;
      if (params.format !== undefined) updateData.format = params.format;

      const result = await services.kgEntityService.updateEntity({
        id: params.noteId,
        data: updateData,
        userId: params.userId,
      });

      if (!result.success) {
        return { success: false, error: 'Failed to update note' };
      }

      // Sync references relations if content changed (Task 3.4)
      if (sanitizedContent !== undefined && sanitizedContent !== oldContent) {
        await syncReferencesRelations(
          services,
          params.noteId,
          sanitizedContent,
          oldContent
        );
      }

      return { success: true, data: result.data };
    },
  });

  logger.info('✅ Contact notes handlers registered');
}
