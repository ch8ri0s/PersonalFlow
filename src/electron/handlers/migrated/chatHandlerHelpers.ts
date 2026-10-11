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
import {
  stageLinkSuggestion,
  getStagedLinkSuggestion,
  clearStagedLinkSuggestion,
} from '../../../services/kg/chat/ChatLinkStaging';
import type {
  ChatExtractionResult,
  ExtractedField,
} from '../../../services/kg/chat/ChatExtractionService';
import type { ChatSessionService } from '../../../services/kg/chat/ChatSessionService';
import { broadcastKgChange } from '../utils/kgChangeBroadcast';

/** Result of processing a single batch item */
export interface BatchItemResult {
  suggestion_id: string;
  action: string;
  success: boolean;
  error?: string;
  entity_id?: string;
  /** Contact display name (from the approval result or staged link) —
   * used server-side to populate event-note contacts and the session
   * pronoun-resolution cohort (Epic 38 close-out: the renderer never
   * sent `contacts`, so notes had an empty Contacts line and every
   * cohort entry was named "Contact"). */
  entity_name?: string;
  /** True when the item resolved to an existing entity (link) — no KG
   * write happened, so no `kg:change` broadcast is needed. */
  linked?: boolean;
}

/** Human-readable contact name from extracted fields. */
export function displayNameFromFields(fields: ExtractedField): string {
  return (
    [fields.first_name, fields.last_name].filter(Boolean).join(' ') ||
    fields.email ||
    'Contact'
  );
}

/**
 * Build the persisted-suggestion payload for a chat `create` proposal.
 * Shape matches what SuggestionWorkflowService.executeApproval expects:
 * flat contact fields + optional `company` sub-object (consumed by
 * extractCompanyInfo) + `email` (consumed by extractEmailFromPayload).
 */
function buildSuggestionPayload(
  fields: ExtractedField
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  if (fields.first_name) payload.first_name = fields.first_name;
  if (fields.last_name) payload.last_name = fields.last_name;
  if (fields.title) payload.title = fields.title;
  if (fields.email) payload.email = fields.email;
  if (fields.phone) payload.phone = fields.phone;
  if (fields.company) {
    payload.company = { company_name: fields.company, confidence: 0.8 };
  }
  return payload;
}

/**
 * Stage extraction proposals so confirm-suggestion / confirm-batch can
 * resolve them later (Epic 38 close-out: extraction previously returned
 * `randomUUID()` ids that were never staged anywhere, so EVERY confirm
 * failed with "Suggestion not found").
 *
 * - `create` → persisted AISuggestion via the approval pipeline; the
 *   repo id replaces the throwaway uuid.
 * - `link`   → in-memory staged link (confirming must NOT create).
 * - `clarify`→ nothing to stage.
 *
 * Returns an error string when staging failed (callers surface it as a
 * ServiceResult failure — an unconfirmable preview card is worse than
 * an honest error).
 */
export async function stageExtractionContacts(
  contacts: ChatExtractionResult[],
  suggestionSvc: SuggestionApprovalService | null
): Promise<string | null> {
  for (const contact of contacts) {
    if (contact.action === 'clarify') continue;

    if (contact.action === 'link') {
      if (!contact.existing_entity_id || !contact.suggestion_id) {
        return 'Link proposal missing existing entity reference';
      }
      stageLinkSuggestion(
        contact.suggestion_id,
        contact.existing_entity_id,
        displayNameFromFields(contact.fields)
      );
      continue;
    }

    // action === 'create'
    if (!suggestionSvc) {
      return 'Suggestion service not available';
    }
    const created = await suggestionSvc.createSuggestion({
      suggestionType: 'contact',
      payload: buildSuggestionPayload(contact.fields),
      confidence: 0.8,
      sourceContext: 'chat-extraction',
    });
    if (!created.success || !created.data) {
      return created.error || 'Failed to stage suggestion';
    }
    contact.suggestion_id = created.data.id;
  }
  return null;
}

/**
 * Resolve a confirm/dismiss on a staged LINK proposal. Returns null when
 * the id is not a staged link (caller falls through to the persisted-
 * suggestion path).
 */
export function resolveStagedLinkItem(
  suggestionId: string,
  action: string
): BatchItemResult | null {
  const staged = getStagedLinkSuggestion(suggestionId);
  if (!staged) return null;
  clearStagedLinkSuggestion(suggestionId);
  if (action === 'confirm') {
    return {
      suggestion_id: suggestionId,
      action: 'confirm',
      success: true,
      entity_id: staged.existing_entity_id,
      entity_name: staged.entity_name,
      linked: true,
    };
  }
  return { suggestion_id: suggestionId, action: 'dismiss', success: true };
}

/** Process batch items (confirm/dismiss) via staged links or suggestion service */
export async function processBatchItems(
  items: Array<{ suggestion_id: string; action: string }>,
  svc: SuggestionApprovalService,
  userId: string
): Promise<BatchItemResult[]> {
  const results: BatchItemResult[] = [];
  for (const item of items) {
    // Staged link proposals resolve without a KG write.
    const linkResult = resolveStagedLinkItem(item.suggestion_id, item.action);
    if (linkResult) {
      results.push(linkResult);
      continue;
    }
    try {
      if (item.action === 'confirm') {
        const result = await svc.approveSuggestion(item.suggestion_id, userId);
        const entity = result?.data?.entity;
        results.push({
          suggestion_id: item.suggestion_id,
          action: 'confirm',
          success: result?.success ?? true,
          entity_id: entity?.id,
          entity_name: (entity as { name?: string } | undefined)?.name,
        });
        // Live list views must refresh after a chat-created contact
        // (project guardrail: mutations broadcast kg:change).
        if (result?.success && entity?.id) {
          broadcastKgChange({
            entityType: (entity as { type?: string }).type ?? 'contact',
            operation: 'created',
            entityId: entity.id,
          });
        }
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
      // Guardrail: entity mutations broadcast kg:change so tag lists
      // refresh after a chat-created tag.
      broadcastKgChange({
        entityType: 'tag',
        operation: 'created',
        entityId: createResult.data.id,
      });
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
    let tagged = false;
    for (const tagId of tagIds) {
      try {
        await services.kgRelationshipService.createRelation({
          from: entityId,
          to: tagId,
          type: 'tagged_with',
        });
        tagged = true;
      } catch (error) {
        logger.warn('Chat: Failed to create tagged_with relation', {
          entityId,
          tagId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    // Live views must refresh their tag chips after chat-created relations
    // (project guardrail: mutations broadcast kg:change). One broadcast per
    // entity that gained at least one tag — not per pair — so an N-tag
    // confirm doesn't spam N invalidations for the same contact.
    if (tagged) {
      broadcastKgChange({
        entityType: 'contact',
        operation: 'updated',
        entityId,
      });
    }
  }
}

/** Create event note and attach a note_reference observation to each contact.
 *
 * Epic 38 close-out: `contacts` is now derived server-side from the
 * batch item results (name from the approval result / staged link),
 * not from a renderer-supplied `params.contacts` that was never sent —
 * the note's Contacts line and frontmatter were always empty.
 */
export async function createEventNoteWithRelations(options: {
  params: any;
  confirmedEntityIds: string[];
  confirmedContacts: Array<{ name: string; entity_id: string }>;
  services: ChatHelperServices;
}): Promise<string | undefined> {
  const { params, confirmedEntityIds, confirmedContacts, services } = options;
  if (!services.noteFileService) return undefined;

  const noteService = new ChatNoteService(
    services.noteFileService.getNotesDir()
  );
  const contacts = confirmedContacts.filter((c) =>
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

/**
 * Approve a persisted suggestion and broadcast `kg:change` for the
 * created entity (plus any email/company side-entities) so the contact
 * list / graph refresh after a chat-created contact.
 */
export async function approveSuggestionWithBroadcast(
  svc: SuggestionApprovalService,
  suggestionId: string,
  userId: string
) {
  const result = await svc.approveSuggestion(suggestionId, userId);
  if (!result?.success || !result.data?.entity?.id) return result;

  broadcastKgChange({
    entityType: result.data.entity.type ?? 'contact',
    operation: 'created',
    entityId: result.data.entity.id,
  });
  for (const extra of [result.data.emailEntity, result.data.companyEntity]) {
    if (extra?.id) {
      broadcastKgChange({
        entityType: extra.type ?? 'entity',
        operation: 'created',
        entityId: extra.id,
      });
    }
  }
  return result;
}

/**
 * Resolve the event note for a confirmed batch: create a new note when
 * requested (`create_event_note` + `event_title`), otherwise append the
 * confirmed contacts to the session's existing note (FR-AC9 follow-up
 * batches). Returns the note path, or undefined when no note was
 * created/updated. No side effects when nothing was confirmed.
 */
export async function resolveBatchEventNote(options: {
  params: any;
  confirmedEntityIds: string[];
  confirmedContacts: Array<{ name: string; entity_id: string }>;
  services: ChatHelperServices;
  getSessionService: () => ChatSessionService | null;
  getNoteService: () => ChatNoteService | null;
}): Promise<string | undefined> {
  const { params, confirmedEntityIds, confirmedContacts } = options;
  if (confirmedEntityIds.length === 0) return undefined;

  if (params.create_event_note && params.event_title) {
    return createEventNoteWithRelations({
      params,
      confirmedEntityIds,
      confirmedContacts,
      services: options.services,
    });
  }

  if (!params.session_id) return undefined;
  const existingNotePath = options
    .getSessionService()
    ?.getEventNotePath(params.session_id);
  if (!existingNotePath) return undefined;
  const noteSvc = options.getNoteService();
  if (!noteSvc) return undefined;

  for (const contact of confirmedContacts) {
    const appendResult = await noteSvc.appendContactToNote(
      existingNotePath,
      contact
    );
    if (!appendResult.success) {
      logger.warn('Chat: failed to append contact to event note', {
        note: existingNotePath,
        error: appendResult.error,
      });
    }
  }
  return existingNotePath;
}

/**
 * P-26: an all-failed batch returns success:false with aggregated
 * per-item errors so the renderer doesn't show a misleading toast.
 */
export function buildBatchConfirmResponse(
  itemResults: BatchItemResult[],
  notePath: string | undefined,
  tagsApplied: number
): { success: boolean; error?: string; data: unknown } {
  const data = {
    items: itemResults,
    note_path: notePath,
    tags_applied: tagsApplied,
  };
  if (itemResults.length > 0 && !itemResults.some((r) => r.success)) {
    return { success: false, error: 'All batch items failed', data };
  }
  return { success: true, data };
}
