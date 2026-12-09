// SPDX-License-Identifier: EUPL-1.2
/**
 * Chat IPC validation schemas.
 * Schemas for the kg:chat:* channel family (Story 38-1).
 */
import { z } from 'zod';
import { CHAT_QUERY_MAX_CHARS } from '../../shared/nlQueryLimits';

// ===== CHAT EXTRACTION SCHEMAS =====

/** Schema for kg:chat:extract — extract entities from a chat message */
export const chatExtractSchema = z.object({
  message: z.string().min(1).max(2000),
});

/** Schema for kg:chat:confirm-suggestion — confirm or dismiss a suggestion */
export const chatConfirmSuggestionSchema = z.object({
  suggestion_id: z.string().uuid(),
  action: z.enum(['confirm', 'dismiss']),
});

/**
 * Schema for kg:chat:confirm-batch — confirm or dismiss batch items with
 * tags and event note.
 *
 * P-24: items/tags/contacts are capped so a malformed or hostile renderer
 * can't submit a 10k-item batch that blocks the SQLite write loop or OOMs
 * the main process. 50/20/50 reflect realistic upper bounds from the
 * extraction pipeline.
 */
export const chatConfirmBatchSchema = z.object({
  items: z
    .array(
      z.object({
        suggestion_id: z.string().uuid(),
        action: z.enum(['confirm', 'dismiss']),
      })
    )
    .max(50),
  tags: z
    .array(
      z.object({
        name: z.string().min(1).max(100),
        action: z.enum(['apply-existing', 'create-new', 'dismiss']),
        existing_entity_id: z.string().uuid().optional(),
      })
    )
    .max(20)
    .optional(),
  create_event_note: z.boolean().optional(),
  event_title: z.string().max(200).optional(),
  event_date: z.string().optional(),
  contacts: z
    .array(
      z.object({
        name: z.string(),
        entity_id: z.string().uuid(),
      })
    )
    .max(50)
    .optional(),
  /**
   * Session that owns this batch — used to register the created event
   * note on the session so later enrichment in the same session can
   * append to it (FR-AC9 via P-5). Optional for callers that don't
   * participate in the multi-turn flow.
   */
  session_id: z.string().uuid().optional(),
});

// ===== ENRICHMENT SCHEMAS (Story 38-3) =====

/** Schema for kg:chat:enrich — extract enrichment from follow-up message */
export const chatEnrichSchema = z.object({
  message: z.string().min(1).max(2000),
  target_entity_id: z.string().uuid(),
  session_id: z.string().uuid(),
});

/**
 * Schema for kg:chat:confirm-enrichment — confirm or dismiss enrichment.
 *
 * target_entity_id is required for both confirm and dismiss so the handler
 * can verify the caller is acting on the entity that was staged (P-3/P-20
 * ownership guards).
 */
export const chatConfirmEnrichmentSchema = z.object({
  enrichment_id: z.string().uuid(),
  target_entity_id: z.string().min(1),
  action: z.enum(['confirm', 'dismiss']),
  /**
   * Session owning the enrichment — used by applyEnrichment for the
   * FR-AC9 note-append hook (P-5). Optional so legacy callers keep
   * working; the hook simply becomes a no-op when omitted.
   */
  session_id: z.string().uuid().optional(),
});

// ===== SESSION SCHEMAS (Story 38-3) =====

/**
 * Schema for kg:chat:session:save-message — persist a chat message.
 *
 * `type` is a Zod enum mirroring the DB CHECK constraint so bad values
 * fail fast at the IPC boundary with a clean error rather than as an
 * opaque SQLITE_CONSTRAINT failure later.
 *
 * `confirmed_entity_ids` (optional, array of entity UUIDs) is persisted
 * for preview-card / batch / enrichment messages so the renderer can
 * rebuild the session entity map on restore (P-21 / Story 38-3 AC#5).
 */
export const chatSessionSaveMessageSchema = z.object({
  session_id: z.string().uuid(),
  message: z.object({
    id: z.string(),
    type: z.enum([
      'user',
      'assistant',
      'preview-card',
      'batch-preview-card',
      'enrichment-preview-card',
    ]),
    content: z.string().max(100_000),
    created_at: z.string().optional(),
    confirmed_entity_ids: z.array(z.string()).max(200).optional(),
  }),
});

/** Schema for kg:chat:session:load-history — load chat history */
export const chatSessionLoadHistorySchema = z.object({
  session_id: z.string().uuid(),
});

/**
 * Schema for kg:chat:session:latest — get the caller's most recent
 * session id so the renderer can resume where it left off on mount
 * (P-35). Takes no parameters; scoping is done by context.userId on
 * the handler side.
 */
export const chatSessionLatestSchema = z.object({}).passthrough();

// ===== QUERY SCHEMA (Story 38-4) =====

/** Schema for kg:chat:query — natural language KG query via chat */
export const chatQuerySchema = z.object({
  message: z.string().min(1).max(CHAT_QUERY_MAX_CHARS),
  session_id: z.string().uuid().optional(),
});

/** Aggregated chat schemas namespace */
export const chatSchemas = {
  extract: chatExtractSchema,
  confirmSuggestion: chatConfirmSuggestionSchema,
  confirmBatch: chatConfirmBatchSchema,
  enrich: chatEnrichSchema,
  confirmEnrichment: chatConfirmEnrichmentSchema,
  sessionSaveMessage: chatSessionSaveMessageSchema,
  sessionLoadHistory: chatSessionLoadHistorySchema,
  sessionLatest: chatSessionLatestSchema,
  query: chatQuerySchema,
};
