// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Notes IPC Handlers
 * Handles contact note operations (get, add, delete, update)
 * with atomic `references` relation sync for backlinks.
 *
 * Notes are stored as individual .md files on disk with Obsidian-compatible
 * YAML frontmatter. The KG entity stores only a `file_path` reference.
 *
 * Story 17.1, Task 3
 */
import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import type { ContactWorkflowHandlerServices } from '../contact-workflow-services.types';
import { schemas } from '../../../validation/schemas';
import { logger } from '../../../../utils/logger';

// Re-export from shared utility (canonical location: src/utils/wikiLinks.ts)
export { extractWikiLinks } from '../../../../utils/wikiLinks';

/**
 * Register all contact notes operation handlers
 */
export function registerContactNotesHandlers(
  factory: IPCHandlerFactory,
  services: ContactWorkflowHandlerServices
): void {
  // ===== GET CONTACT NOTES =====
  factory.register({
    channel: 'contact:getNotes',
    schema: schemas.workflow.getNotes,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params: any) => {
      logger.debug('Getting notes for contact', {
        contact_id: params.contact_id,
      });

      if (!services.kgRelationshipService || !services.kgEntityService) {
        return { success: false, error: 'Required services not available' };
      }

      // Get all Note entities related to this contact via has_note relations
      const relations = await services.kgRelationshipService.queryRelations({
        from_entity_id: params.contact_id,
        relation_type: 'has_note',
      });

      if (!relations.success || !relations.data) {
        return { success: true, data: [] };
      }

      const noteIds = relations.data.map((rel: any) => rel.to_entity_id);
      if (noteIds.length === 0) {
        return { success: true, data: [] };
      }

      // Batch fetch note entities
      const notesResult =
        await services.kgEntityService.getEntitiesByIds(noteIds);

      if (!notesResult.success || !notesResult.data) {
        return { success: true, data: [] };
      }

      // Hydrate content from disk files if NoteFileService is available
      if (services.noteFileService) {
        for (const note of notesResult.data) {
          const filePath = note.properties?.file_path;
          if (filePath) {
            try {
              const noteFile =
                await services.noteFileService.readNote(filePath);
              note.properties = {
                ...note.properties,
                content: noteFile.content,
              };
            } catch (err) {
              logger.warn(
                'Failed to read note file, returning without content',
                {
                  noteId: note.id,
                  filePath,
                  error: err,
                }
              );
            }
          }
          // If no file_path, content may still be in properties (legacy/migration)
        }
      }

      return { success: true, data: notesResult.data };
    },
  });

  // ===== ADD NOTE TO CONTACT =====
  factory.register({
    channel: 'contact:addNote',
    schema: schemas.workflow.addNote,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params: any) => {
      logger.debug('Adding note to contact', {
        contact_id: params.contact_id,
        hasTitle: !!params.title,
      });

      if (!services.kgContactWorkflowService) {
        return { success: false, error: 'Required services not available' };
      }

      return services.kgContactWorkflowService.addNote({
        contactId: params.contact_id,
        content: params.content,
        title: params.title,
        format: params.format,
        userId: params.user_id,
      });
    },
  });

  // ===== DELETE NOTE =====
  factory.register({
    channel: 'contact:deleteNote',
    schema: schemas.workflow.deleteNote,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params: any) => {
      logger.debug('Deleting note', { note_id: params.note_id });

      if (!services.kgEntityService) {
        return { success: false, error: 'Entity service not available' };
      }

      // Read file_path before soft-deleting so we can remove the file afterward
      let filePath: string | undefined;
      if (services.noteFileService) {
        try {
          const noteResult = await services.kgEntityService.getEntity(
            params.note_id
          );
          filePath = noteResult?.data?.properties?.file_path;
        } catch {
          // If we can't read the entity, continue with delete
        }
      }

      // DB-first: soft-delete the KG entity (cascade removes references relations)
      const deleteResult = await services.kgEntityService.deleteEntity(
        params.note_id
      );

      // File cleanup: delete .md file after successful DB delete
      if (deleteResult.success && filePath && services.noteFileService) {
        try {
          await services.noteFileService.deleteNote(filePath);
        } catch (err) {
          logger.warn('Failed to delete note file after entity soft-delete', {
            note_id: params.note_id,
            file_path: filePath,
            error: err,
          });
        }
      }

      return deleteResult;
    },
  });

  // ===== UPDATE NOTE =====
  factory.register({
    channel: 'entity:updateNote',
    schema: schemas.workflow.updateNote,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params: any) => {
      logger.debug('Updating note', { note_id: params.note_id });

      if (!services.kgContactWorkflowService) {
        return { success: false, error: 'Required services not available' };
      }

      return services.kgContactWorkflowService.updateNote({
        noteId: params.note_id,
        content: params.content,
        title: params.title,
        format: params.format,
        userId: params.user_id,
      });
    },
  });

  // ===== PROPAGATE ENTITY RENAME TO BACKLINKS (Task 3.6) =====
  factory.register({
    channel: 'entity:propagateRename',
    schema: schemas.workflow.propagateRename,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params: any) => {
      logger.debug('Propagating entity rename to backlinks', {
        entity_id: params.entity_id,
      });

      if (!services.kgRelationshipService || !services.kgEntityService) {
        return { success: false, error: 'Required services not available' };
      }

      const {
        entity_id: entityId,
        old_name: oldName,
        new_name: newName,
      } = params;
      if (oldName === newName) {
        return { success: true, data: { updatedNotes: 0 } };
      }

      // Find all `references` relations pointing TO the renamed entity
      const refsResult = await services.kgRelationshipService.queryRelations({
        to_entity_id: entityId,
        relation_type: 'references',
      });

      if (
        !refsResult.success ||
        !refsResult.data ||
        refsResult.data.length === 0
      ) {
        return { success: true, data: { updatedNotes: 0 } };
      }

      let updatedNotes = 0;
      const oldPattern = `[[${oldName}]]`;
      const newPattern = `[[${newName}]]`;

      for (const rel of refsResult.data) {
        try {
          // Update the relation's display_name property
          await services.kgRelationshipService.updateRelation(rel.id, {
            properties: {
              ...rel.properties,
              display_name: newName,
            },
          });

          // Replace [[Old Name]] → [[New Name]] in the note file on disk
          if (services.noteFileService) {
            const noteResult = await services.kgEntityService.getEntity(
              rel.from_entity_id
            );
            if (!noteResult.success || !noteResult.data) continue;

            const noteFilePath = noteResult.data.properties?.file_path;
            if (noteFilePath) {
              const replaced = await services.noteFileService.replaceInFile(
                noteFilePath,
                oldPattern,
                newPattern
              );
              if (replaced) updatedNotes++;
              continue;
            }
          }

          // Fallback: update content in DB entity (legacy notes)
          const noteResult = await services.kgEntityService.getEntity(
            rel.from_entity_id
          );
          if (!noteResult.success || !noteResult.data) continue;

          const noteContent = noteResult.data.properties?.content || '';
          if (!noteContent.includes(oldPattern)) continue;

          const updatedContent = noteContent.split(oldPattern).join(newPattern);
          await services.kgEntityService.updateEntity({
            id: rel.from_entity_id,
            data: {
              ...noteResult.data.properties,
              content: updatedContent,
            },
          });

          updatedNotes++;
        } catch (err) {
          logger.warn('Failed to propagate rename to note', {
            relationId: rel.id,
            noteId: rel.from_entity_id,
            error: err,
          });
        }
      }

      return { success: true, data: { updatedNotes } };
    },
  });

  logger.info('✅ Contact notes handlers registered');
}
