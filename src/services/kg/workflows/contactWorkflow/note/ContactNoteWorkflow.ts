// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact note sub-service.
 *
 * Owns `addNote`, `updateNote`, and the two backlink helpers
 * (`resolveEntityName`, `syncReferencesRelations`) extracted from the
 * monolithic `ContactWorkflowService` in Phase 2.4a. Phase 2.4b
 * decomposed `updateNote` into a 3-act pipeline (pre-transaction setup,
 * transaction body, compensating rollback) via private helpers
 * (`readOldNoteContent`, `writeUpdatedNoteFile`,
 * `applyNoteUpdateTransaction`, `revertNoteFileRename`). Behaviour,
 * logging, compensating-cleanup semantics, and error messages are
 * preserved verbatim.
 *
 * `setNoteFileService` mutates an injected slot rather than constructor
 * params because the file service is wired after construction (initialization
 * order constraint inherited from the original class).
 */

import type { ServiceResult } from '../../../../../types/services';
import type { Entity } from '../../../EntityService.types';
import type { TransactionManager } from '../../../TransactionManager';
import type {
  NoteFileService,
  NoteFileMetadata,
} from '../../../NoteFileService';
import type { EntityService } from '../../../EntityServiceFacade';
import { logger } from '../../../../../utils/logger';
import { DatabaseError } from '../../../../../utils/errors';
import { stripHtmlTags } from '../../../validators/SanitizationHelpers';
import { extractWikiLinks } from '../../../../../utils/wikiLinks';
import { isNote } from '../../../entityType';
import type { ContactNoteWorkflowServices } from './ContactNoteWorkflow.types';

// `relationshipService` and `searchService` stay as `any` until Phase 3.1
// narrows them to facade types — alias indirection removed per Sonar S6564.

export class ContactNoteWorkflow {
  private readonly entityService: EntityService;
  private readonly transactionManager: TransactionManager;
  private readonly relationshipService: any;
  private readonly searchService: any;
  private noteFileService: NoteFileService | null = null;

  constructor(services: ContactNoteWorkflowServices) {
    this.entityService = services.entityService;
    this.transactionManager = services.transactionManager;
    this.relationshipService = services.relationshipService;
    this.searchService = services.searchService;
    this.noteFileService = services.noteFileService ?? null;
  }

  /**
   * Set the NoteFileService (injected after construction due to initialization order)
   */
  setNoteFileService(service: NoteFileService): void {
    this.noteFileService = service;
  }

  /**
   * Add a note to a contact atomically.
   * File write + all DB operations wrapped in a transaction with compensating cleanup.
   */
  async addNote(params: {
    contactId: string;
    content: string;
    title?: string;
    format?: 'plain' | 'markdown';
    userId?: string;
  }): Promise<ServiceResult<Entity>> {
    const { contactId, content, title, format = 'markdown', userId } = params;

    // Sanitize user-provided strings
    const sanitizedContent = stripHtmlTags(content);
    const sanitizedTitle = stripHtmlTags(title || '');
    const now = new Date().toISOString();

    // Pre-transaction reads
    const entityName = await this.resolveEntityName(contactId);
    let entityType = 'Contact';
    try {
      const parentResult = await this.entityService.getEntity(contactId);
      if (parentResult.success && parentResult.data) {
        entityType = parentResult.data.type || 'Contact';
      }
    } catch {
      /* default to Contact */
    }

    // Track file path for compensating cleanup on failure
    let writtenFilePath: string | undefined;

    try {
      const noteEntity = await this.transactionManager.withTransaction(
        async () => {
          // 1. Create KG entity to get the note ID
          const noteResult = await this.entityService.createEntity({
            type: 'Note',
            data: {
              title: sanitizedTitle,
              format,
              entity_id: contactId,
              entity_type: entityType,
              entity_name: entityName,
              created_by: userId,
            },
          });

          if (!noteResult.success || !noteResult.data) {
            throw new DatabaseError(
              `Failed to create note entity: ${noteResult.error || 'Unknown error'}`,
              { operation: 'addNote', contactId }
            );
          }

          const noteId = noteResult.data.id;

          // 2. Write .md file to disk (if NoteFileService available)
          if (this.noteFileService) {
            const metadata: NoteFileMetadata = {
              id: noteId,
              entityId: contactId,
              entityType,
              entityName,
              title: sanitizedTitle,
              createdAt: now,
              updatedAt: now,
              format,
              tags: [],
            };

            writtenFilePath = await this.noteFileService.writeNote(
              metadata,
              sanitizedContent
            );

            // 3. Update entity with file_path
            await this.entityService.updateEntity({
              id: noteId,
              data: {
                properties: {
                  ...noteResult.data.properties,
                  file_path: writtenFilePath,
                },
              },
            });
          } else {
            // Legacy mode: store content in DB
            await this.entityService.updateEntity({
              id: noteId,
              data: {
                properties: {
                  ...noteResult.data.properties,
                  content: sanitizedContent,
                },
              },
            });
          }

          // 4. Create has_note relation
          const relationResult = await this.relationshipService.createRelation({
            from: contactId,
            to: noteId,
            type: 'has_note',
            properties: {},
          });

          if (!relationResult.success) {
            throw new DatabaseError(
              `Failed to create note relation: ${relationResult.error || 'Unknown error'}`,
              { operation: 'addNote', contactId, noteId }
            );
          }

          // 5. Sync references relations for backlinks
          await this.syncReferencesRelations(noteId, sanitizedContent);

          return {
            ...noteResult.data,
            properties: {
              ...noteResult.data.properties,
              content: sanitizedContent,
              file_path: writtenFilePath,
            },
          };
        }
      );

      return { success: true, data: noteEntity };
    } catch (error) {
      // Compensating action: delete orphan file on transaction failure
      if (writtenFilePath && this.noteFileService) {
        try {
          await this.noteFileService.deleteNote(writtenFilePath);
        } catch (cleanupErr) {
          logger.warn('Failed to clean up orphan note file', {
            filePath: writtenFilePath,
            error: cleanupErr,
          });
        }
      }

      logger.error('Add note workflow failed:', error as Error);
      return {
        success: false,
        error: (error as Error).message,
        data: undefined,
      };
    }
  }

  /**
   * Update a note atomically.
   * File update + all DB operations with compensating cleanup on failure.
   */
  async updateNote(params: {
    noteId: string;
    content?: string;
    title?: string;
    format?: 'plain' | 'markdown';
    userId?: string;
  }): Promise<ServiceResult<Entity>> {
    const { noteId } = params;

    // Pre-transaction: verify note exists
    const existing = await this.entityService.getEntity(noteId);
    const existingData = existing.data;
    if (!existing.success || !existingData || !isNote(existingData)) {
      return { success: false, error: 'Note not found', data: undefined };
    }

    const sanitizedContent =
      params.content === undefined ? undefined : stripHtmlTags(params.content);
    const sanitizedTitle =
      params.title === undefined ? undefined : stripHtmlTags(params.title);

    const existingProps = existingData.properties || {};
    const filePath = existingProps.file_path;
    const oldContent = await this.readOldNoteContent(filePath, existingProps);

    let newFilePath = filePath;

    try {
      newFilePath = await this.writeUpdatedNoteFile(
        filePath,
        sanitizedTitle,
        params.format,
        sanitizedContent
      );

      const result = await this.applyNoteUpdateTransaction({
        noteId,
        existingProps,
        sanitizedTitle,
        format: params.format,
        sanitizedContent,
        oldContent,
        filePath,
        newFilePath,
        userId: params.userId,
      });

      return { success: true, data: result };
    } catch (error) {
      await this.revertNoteFileRename(newFilePath, filePath);
      logger.error('Update note workflow failed:', error as Error);
      return {
        success: false,
        error: (error as Error).message,
        data: undefined,
      };
    }
  }

  /**
   * Read the previous note content for backlink diffing. Prefers the
   * `.md` file on disk when `NoteFileService` is wired; falls back to
   * the DB-stored `content` property otherwise (legacy mode) or when
   * the file read fails.
   */
  private async readOldNoteContent(
    filePath: string | undefined,
    existingProps: Record<string, any>
  ): Promise<string> {
    if (filePath && this.noteFileService) {
      try {
        const noteFile = await this.noteFileService.readNote(filePath);
        return noteFile.content;
      } catch {
        return existingProps.content || '';
      }
    }
    return existingProps.content || '';
  }

  /**
   * Pre-transaction file write: when a `NoteFileService` is wired and
   * the note has an existing file path, update its `.md` file on disk
   * (which may rename it). Returns the resulting file path so the
   * orchestrator can either persist the new path or revert it on
   * transaction failure.
   */
  private async writeUpdatedNoteFile(
    filePath: string | undefined,
    sanitizedTitle: string | undefined,
    format: 'plain' | 'markdown' | undefined,
    sanitizedContent: string | undefined
  ): Promise<string | undefined> {
    if (!this.noteFileService || !filePath) {
      return filePath;
    }
    const metaUpdates: Partial<NoteFileMetadata> = {};
    if (sanitizedTitle !== undefined) metaUpdates.title = sanitizedTitle;
    if (format !== undefined) metaUpdates.format = format;

    return await this.noteFileService.updateNote(
      filePath,
      metaUpdates,
      sanitizedContent
    );
  }

  /**
   * Transaction body: build the merged property set, persist via
   * `entityService.updateEntity`, then sync `references` backlinks when
   * content changed. Throws on update failure so the orchestrator's
   * catch block can run the compensating file-rename rollback.
   */
  private async applyNoteUpdateTransaction(args: {
    noteId: string;
    existingProps: Record<string, any>;
    sanitizedTitle: string | undefined;
    format: 'plain' | 'markdown' | undefined;
    sanitizedContent: string | undefined;
    oldContent: string;
    filePath: string | undefined;
    newFilePath: string | undefined;
    userId: string | undefined;
  }): Promise<Entity> {
    const {
      noteId,
      existingProps,
      sanitizedTitle,
      format,
      sanitizedContent,
      oldContent,
      filePath,
      newFilePath,
      userId,
    } = args;

    return await this.transactionManager.withTransaction(async () => {
      const updateData: Record<string, any> = { ...existingProps };
      if (sanitizedTitle !== undefined) updateData.title = sanitizedTitle;
      if (format !== undefined) updateData.format = format;
      if (newFilePath && newFilePath !== filePath) {
        updateData.file_path = newFilePath;
      }

      // If no NoteFileService, store content in DB
      if (!this.noteFileService && sanitizedContent !== undefined) {
        updateData.content = sanitizedContent;
      }

      const updateResult = await this.entityService.updateEntity({
        id: noteId,
        data: { properties: updateData },
        userId,
      });

      if (!updateResult.success || !updateResult.data) {
        throw new DatabaseError(
          `Failed to update note: ${updateResult.error || 'Unknown error'}`,
          { operation: 'updateNote', noteId }
        );
      }

      // Sync references if content changed
      const finalContent = sanitizedContent ?? oldContent;
      if (sanitizedContent !== undefined && sanitizedContent !== oldContent) {
        await this.syncReferencesRelations(noteId, finalContent);
      }

      const updatedEntity = updateResult.data;
      return {
        ...updatedEntity,
        properties: {
          ...updatedEntity.properties,
          content: sanitizedContent ?? oldContent,
        },
      };
    });
  }

  /**
   * Compensating rollback: if the pre-transaction file write renamed
   * the `.md` file but the DB transaction subsequently failed, rename
   * the file back to its original path so the user's filesystem stays
   * consistent with the (unchanged) database. Best-effort — failures
   * are warned, not thrown.
   */
  private async revertNoteFileRename(
    newFilePath: string | undefined,
    filePath: string | undefined
  ): Promise<void> {
    if (
      !this.noteFileService ||
      !newFilePath ||
      newFilePath === filePath ||
      !filePath
    ) {
      return;
    }
    try {
      const absNew = this.noteFileService.getAbsolutePath(newFilePath);
      const absOld = this.noteFileService.getAbsolutePath(filePath);
      const fs = await import('node:fs');
      fs.renameSync(absNew, absOld);
    } catch (cleanupErr) {
      logger.warn('Failed to revert note file rename', {
        newFilePath,
        oldFilePath: filePath,
        error: cleanupErr,
      });
    }
  }

  /**
   * Resolve the display name for a parent entity (Contact or Company).
   */
  private async resolveEntityName(entityId: string): Promise<string> {
    try {
      const result = await this.entityService.getEntity(entityId);
      if (!result.success || !result.data) return 'Unknown';
      const props = result.data.properties || {};
      if (props.first_name || props.last_name) {
        return [props.first_name, props.last_name].filter(Boolean).join(' ');
      }
      return props.name || props.display_name || entityId;
    } catch {
      return 'Unknown';
    }
  }

  /**
   * Sync `references` relations for a note entity.
   * Diffs current vs previous backlinks, adds/removes relations atomically.
   */
  private async syncReferencesRelations(
    noteId: string,
    newContent: string
  ): Promise<void> {
    const newNames = extractWikiLinks(newContent);

    // Get existing references relations from this note
    const existingRefs = await this.relationshipService.queryRelations({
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

    const toAdd = newNames.filter((name) => !existingNamesSet.has(name));
    const toRemove = [...existingMap.entries()].filter(
      ([name]) => !newNamesSet.has(name)
    );

    // Resolve new names to entity IDs via search
    for (const name of toAdd) {
      try {
        const searchResult = await this.searchService.searchByName(name);

        if (
          searchResult.success &&
          searchResult.data &&
          searchResult.data.length > 0
        ) {
          const entity = searchResult.data[0];
          await this.relationshipService.createRelation({
            from: noteId,
            to: entity.id,
            type: 'references',
            properties: { display_name: name },
          });
        }
      } catch (err) {
        logger.warn('Failed to resolve backlink for name', {
          name,
          error: err,
        });
      }
    }

    // Remove stale references relations
    for (const [, rel] of toRemove) {
      try {
        await this.relationshipService.deleteRelation(rel.id);
      } catch (err) {
        logger.warn('Failed to remove stale references relation', {
          relationId: rel.id,
          error: err,
        });
      }
    }
  }
}
