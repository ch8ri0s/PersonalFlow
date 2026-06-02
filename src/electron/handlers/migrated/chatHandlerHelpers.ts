// SPDX-License-Identifier: EUPL-1.2
/**
 * Chat handler helpers — extracted from chatHandlers.ts to keep the
 * registration module under the 500-line cap after the PR-E sweep
 * (P-24/26/31/32/33 + SERVICE_UNAVAILABLE codes).
 */
import { randomUUID } from 'node:crypto';
import { logger } from '../../../utils/logger';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';

/** Narrow service interface for chat helper functions (replaces deprecated Services aggregate). */
export interface ChatHelperServices {
  kgEntityService: {
    createEntity(
      type: string,
      properties: Record<string, unknown>
    ): Promise<{ success: boolean; data?: { id: string } }>;
  } | null;
  kgRelationshipService: {
    createRelation(params: {
      from: string;
      to: string;
      type: string;
      properties?: Record<string, unknown>;
    }): Promise<{ success: boolean }>;
  } | null;
  noteFileService: {
    getNotesDir(): string;
  } | null;
  db: IDatabaseAccess | null;
}

import { ChatNoteService } from '../../../services/kg/chat/ChatNoteService';
import { ObservationRepository } from '../../../repositories/ObservationRepository';
import { SuggestionApprovalService } from '../../../services/kg/workflows/SuggestionApprovalService';
import { generateTagColor } from '../../../services/kg/utils/tagUtils';

/** Result of processing a single batch item */
export interface BatchItemResult {
  suggestion_id: string;
  action: string;
  success: boolean;
  error?: string;
  entity_id?: string;
}

/** Process batch items (confirm/dismiss) via suggestion service */
export async function processBatchItems(
  items: Array<{ suggestion_id: string; action: string }>,
  svc: SuggestionApprovalService,
  userId: string
): Promise<BatchItemResult[]> {
  const results: BatchItemResult[] = [];
  for (const item of items) {
    try {
      if (item.action === 'confirm') {
        const result = await svc.approveSuggestion(item.suggestion_id, userId);
        results.push({
          suggestion_id: item.suggestion_id,
          action: 'confirm',
          success: result?.success ?? true,
          entity_id: result?.data?.entity?.id,
        });
      } else {
        await svc.dismissSuggestion(item.suggestion_id, userId);
        results.push({
          suggestion_id: item.suggestion_id,
          action: 'dismiss',
          success: true,
        });
      }
    } catch (error) {
      results.push({
        suggestion_id: item.suggestion_id,
        action: item.action,
        success: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return results;
}

/**
 * P-31: normalise a tag name before we use it for dedup / lookup / create.
 * Trim outer whitespace, collapse internal runs, NFC-normalise, and strip
 * control characters (C0/C1) + zero-width joiners that would otherwise
 * hide distinct unicode variants behind visually-identical strings.
 */
export function normalizeTagName(name: string): string {
  return (
    name
      .normalize('NFC')
      // C0/C1 control chars except tab (which we'll collapse below).
      // eslint-disable-next-line no-control-regex
      .replaceAll(/[\u0000-\u0008\u000A-\u001F\u007F-\u009F]/g, '')
      // Zero-width joiners / non-joiners / BOM
      .replaceAll(/[\u200B-\u200D\uFEFF]/g, '')
      .replaceAll(/\s+/g, ' ')
      .trim()
  );
}

/** Resolve a single tag to its entity id, creating it when needed. */
async function resolveSingleTag(
  tag: { name: string; action: string; existing_entity_id?: string },
  services: ChatHelperServices
): Promise<string | undefined> {
  // P-31: normalise here so downstream writes + dedup see a consistent
  // canonical form regardless of what the LLM produced.
  const normalizedName = normalizeTagName(tag.name);
  if (!normalizedName) {
    logger.warn('Chat: tag name empty after normalization', {
      raw: tag.name,
    });
    return undefined;
  }

  if (tag.action === 'apply-existing' && tag.existing_entity_id) {
    return tag.existing_entity_id;
  }
  if (tag.action !== 'create-new' || !services.kgEntityService) {
    return undefined;
  }
  try {
    const createResult = await services.kgEntityService.createEntity('Tag', {
      name: normalizedName,
      color: generateTagColor(normalizedName),
    });
    if (createResult.success && createResult.data) {
      return createResult.data.id;
    }
  } catch (error) {
    logger.warn('Chat: Failed to create tag', {
      name: normalizedName,
      error: error instanceof Error ? error.message : String(error),
    });
  }
  return undefined;
}

/** Resolve tag entity IDs: apply existing or create new tags */
export async function resolveTagEntityIds(
  tags: Array<{ name: string; action: string; existing_entity_id?: string }>,
  services: ChatHelperServices
): Promise<string[]> {
  const activeTagIds: string[] = [];
  if (!services.kgEntityService) return activeTagIds;

  for (const tag of tags) {
    if (tag.action === 'dismiss') continue;
    const tagEntityId = await resolveSingleTag(tag, services);
    if (tagEntityId) activeTagIds.push(tagEntityId);
  }
  return activeTagIds;
}

/** Create tagged_with relations between entities and tags */
export async function createTagRelations(
  entityIds: string[],
  tagIds: string[],
  services: ChatHelperServices
): Promise<void> {
  if (!services.kgRelationshipService) return;
  for (const entityId of entityIds) {
    for (const tagId of tagIds) {
      try {
        await services.kgRelationshipService.createRelation({
          from: entityId,
          to: tagId,
          type: 'tagged_with',
        });
      } catch (error) {
        logger.warn('Chat: Failed to create tagged_with relation', {
          entityId,
          tagId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }
}

/** Create event note and attach a note_reference observation to each contact. */
export async function createEventNoteWithRelations(options: {
  params: any;
  confirmedEntityIds: string[];
  services: ChatHelperServices;
}): Promise<string | undefined> {
  const { params, confirmedEntityIds, services } = options;
  if (!services.noteFileService) return undefined;

  const noteService = new ChatNoteService(
    services.noteFileService.getNotesDir()
  );
  const contacts = (params.contacts || []).filter((c: { entity_id: string }) =>
    confirmedEntityIds.includes(c.entity_id)
  );
  const tagNames = (params.tags || [])
    .filter((t: { action: string }) => t.action !== 'dismiss')
    .map((t: { name: string }) => t.name);

  const noteResult = await noteService.createEventNote({
    event_title: params.event_title,
    event_date: params.event_date || new Date().toISOString().slice(0, 10),
    contacts,
    tags: tagNames,
  });

  if (!noteResult.success || !noteResult.data) return undefined;

  // Link each confirmed contact to the event note via a note_reference
  // observation. Observations (not relations) are the correct surface for
  // attaching external references to an entity, because the note is a file
  // on disk rather than a KG entity. See Story 38-2 Dev Notes.
  if (services.db) {
    const observationRepo = new ObservationRepository(services.db);
    for (const entityId of confirmedEntityIds) {
      try {
        observationRepo.create({
          id: randomUUID(),
          entity_id: entityId,
          observation_type: 'fact',
          category: 'note_reference',
          content: noteResult.data.relative_path,
          properties: {
            note_id: noteResult.data.note_id,
            note_title: params.event_title,
          },
          confidence: 1,
          source: 'chat',
        });
      } catch (error) {
        logger.warn('Chat: Failed to create note_reference observation', {
          entityId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  return noteResult.data.relative_path;
}
