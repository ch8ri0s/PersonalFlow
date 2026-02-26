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
import { Services } from '../../../../types/serviceManager';
import { schemas } from '../../../validation/schemas';
import { logger } from '../../../../utils/logger';
import { stripHtmlTags } from '../../../../services/kg/validators/SanitizationHelpers';
import type { NoteFileMetadata } from '../../../../services/kg/NoteFileService';

/**
 * Extract [[Display Name]] patterns from note content.
 * Does NOT match inside fenced code blocks or inline code.
 */
export function extractWikiLinks(content: string): string[] {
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
 * Resolve the display name for a parent entity (Contact or Company).
 * Used for frontmatter entityName and subdirectory naming.
 */
async function resolveEntityName(
  services: Services,
  entityId: string
): Promise<string> {
  if (!services.kgEntityService) return 'Unknown';
  try {
    const result = await services.kgEntityService.getEntity(entityId);
    if (!result.success || !result.data) return 'Unknown';
    const props = result.data.properties || {};
    // Contact: first_name + last_name; Company: name; fallback to id
    if (props.first_name || props.last_name) {
      return [props.first_name, props.last_name].filter(Boolean).join(' ');
    }
    return props.name || props.display_name || entityId;
  } catch {
    return 'Unknown';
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
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params: any) => {
      logger.debug('Getting notes for contact', {
        contactId: params.contactId,
      });

      if (!services.kgRelationshipService || !services.kgEntityService) {
        return { success: false, error: 'Required services not available' };
      }

      // Get all Note entities related to this contact via has_note relations
      const relations = await services.kgRelationshipService.queryRelations({
        from_entity_id: params.contactId,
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
        contactId: params.contactId,
        hasTitle: !!params.title,
      });

      if (!services.kgEntityService || !services.kgRelationshipService) {
        return { success: false, error: 'Required services not available' };
      }

      // Sanitize user-provided strings before persistence
      const sanitizedContent = stripHtmlTags(params.content);
      const sanitizedTitle = stripHtmlTags(params.title || '');
      const format = params.format || 'markdown';
      const now = new Date().toISOString();

      // Resolve parent entity name for frontmatter and directory
      const entityName = await resolveEntityName(services, params.contactId);

      // Determine entity type from parent entity
      let entityType = 'Contact';
      try {
        const parentResult = await services.kgEntityService.getEntity(
          params.contactId
        );
        if (parentResult.success && parentResult.data) {
          entityType = parentResult.data.type || 'Contact';
        }
      } catch {
        /* default to Contact */
      }

      // Create KG entity first to get the note ID
      const noteResult = await services.kgEntityService.createEntity({
        type: 'Note',
        data: {
          title: sanitizedTitle,
          format,
          entity_id: params.contactId,
          entity_type: entityType,
          entity_name: entityName,
          created_by: params.userId,
        },
      });

      if (!noteResult.success || !noteResult.data) {
        return { success: false, error: 'Failed to create note entity' };
      }

      const noteId = noteResult.data.id;

      // Write .md file to disk if NoteFileService is available
      let filePath: string | undefined;
      if (services.noteFileService) {
        const metadata: NoteFileMetadata = {
          id: noteId,
          entityId: params.contactId,
          entityType,
          entityName,
          title: sanitizedTitle,
          createdAt: now,
          updatedAt: now,
          format,
          tags: [],
        };

        filePath = await services.noteFileService.writeNote(
          metadata,
          sanitizedContent
        );

        // Update entity with file_path
        await services.kgEntityService.updateEntity({
          id: noteId,
          data: {
            ...noteResult.data.properties,
            file_path: filePath,
          },
        });
      } else {
        // Fallback: store content in DB (legacy mode / NoteFileService not initialized)
        await services.kgEntityService.updateEntity({
          id: noteId,
          data: {
            ...noteResult.data.properties,
            content: sanitizedContent,
          },
        });
      }

      // Create has_note relation
      const relationResult =
        await services.kgRelationshipService.createRelation({
          from: params.contactId,
          to: noteId,
          type: 'has_note',
          properties: {},
        });

      if (!relationResult.success) {
        logger.error('Failed to create note relation:', relationResult.error);
      }

      // Sync references relations for backlinks
      await syncReferencesRelations(services, noteId, sanitizedContent);

      // Return entity with content populated for frontend consumption
      return {
        success: true,
        data: {
          ...noteResult.data,
          properties: {
            ...noteResult.data.properties,
            content: sanitizedContent,
            file_path: filePath,
          },
        },
      };
    },
  });

  // ===== DELETE NOTE =====
  factory.register({
    channel: 'contact:deleteNote',
    schema: schemas.workflow.deleteNote,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params: any) => {
      logger.debug('Deleting note', { noteId: params.noteId });

      if (!services.kgEntityService) {
        return { success: false, error: 'Entity service not available' };
      }

      // Read file_path before deleting so we can remove the file
      if (services.noteFileService) {
        try {
          const noteResult = await services.kgEntityService.getEntity(
            params.noteId
          );
          const filePath = noteResult?.data?.properties?.file_path;
          if (filePath) {
            await services.noteFileService.deleteNote(filePath);
          }
        } catch (err) {
          logger.warn(
            'Failed to delete note file (continuing with entity delete)',
            {
              noteId: params.noteId,
              error: err,
            }
          );
        }
      }

      // Soft-delete the KG entity (cascade removes references relations)
      return await services.kgEntityService.deleteEntity(params.noteId);
    },
  });

  // ===== UPDATE NOTE =====
  factory.register({
    channel: 'entity:updateNote',
    schema: schemas.workflow.updateNote,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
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

      // Sanitize user-provided strings before persistence
      const sanitizedContent =
        params.content !== undefined
          ? stripHtmlTags(params.content)
          : undefined;
      const sanitizedTitle =
        params.title !== undefined ? stripHtmlTags(params.title) : undefined;

      const existingProps = existing.data.properties || {};
      const filePath = existingProps.file_path;

      // Read old content for backlink diffing
      let oldContent = '';
      if (filePath && services.noteFileService) {
        try {
          const noteFile = await services.noteFileService.readNote(filePath);
          oldContent = noteFile.content;
        } catch {
          oldContent = existingProps.content || '';
        }
      } else {
        oldContent = existingProps.content || '';
      }

      // Update the .md file on disk
      let newFilePath = filePath;
      if (services.noteFileService && filePath) {
        const metaUpdates: Partial<NoteFileMetadata> = {};
        if (sanitizedTitle !== undefined) metaUpdates.title = sanitizedTitle;
        if (params.format !== undefined) metaUpdates.format = params.format;

        newFilePath = await services.noteFileService.updateNote(
          filePath,
          metaUpdates,
          sanitizedContent
        );
      }

      // Update KG entity properties (file_path ref, title, format — NOT content)
      const updateData: Record<string, any> = { ...existingProps };
      if (sanitizedTitle !== undefined) updateData.title = sanitizedTitle;
      if (params.format !== undefined) updateData.format = params.format;
      if (newFilePath && newFilePath !== filePath) {
        updateData.file_path = newFilePath;
      }

      // If no NoteFileService, fall back to storing content in DB
      if (!services.noteFileService) {
        if (sanitizedContent !== undefined)
          updateData.content = sanitizedContent;
      }

      const result = await services.kgEntityService.updateEntity({
        id: params.noteId,
        data: updateData,
        userId: params.userId,
      });

      if (!result.success) {
        return { success: false, error: 'Failed to update note' };
      }

      // Sync references relations if content changed
      const finalContent =
        sanitizedContent !== undefined ? sanitizedContent : oldContent;
      if (sanitizedContent !== undefined && sanitizedContent !== oldContent) {
        await syncReferencesRelations(
          services,
          params.noteId,
          finalContent,
          oldContent
        );
      }

      // Return with content populated for frontend
      return {
        success: true,
        data: {
          ...result.data,
          properties: {
            ...result.data?.properties,
            content: finalContent,
          },
        },
      };
    },
  });

  // ===== PROPAGATE ENTITY RENAME TO BACKLINKS (Task 3.6) =====
  factory.register({
    channel: 'entity:propagateRename',
    schema: schemas.workflow.propagateRename,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params: any) => {
      logger.debug('Propagating entity rename to backlinks', {
        entityId: params.entityId,
      });

      if (!services.kgRelationshipService || !services.kgEntityService) {
        return { success: false, error: 'Required services not available' };
      }

      const { entityId, oldName, newName } = params;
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
