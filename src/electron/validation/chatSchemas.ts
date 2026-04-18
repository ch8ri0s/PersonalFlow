// SPDX-License-Identifier: EUPL-1.2
/**
 * Chat IPC validation schemas.
 * Schemas for the kg:chat:* channel family (Story 38-1).
 */
import { z } from 'zod';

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

/** Schema for kg:chat:confirm-batch — confirm or dismiss batch items with tags and event note */
export const chatConfirmBatchSchema = z.object({
  items: z.array(
    z.object({
      suggestion_id: z.string().uuid(),
      action: z.enum(['confirm', 'dismiss']),
    })
  ),
  tags: z
    .array(
      z.object({
        name: z.string().min(1).max(100),
        action: z.enum(['apply-existing', 'create-new', 'dismiss']),
        existing_entity_id: z.string().uuid().optional(),
      })
    )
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
    .optional(),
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
});

// ===== SESSION SCHEMAS (Story 38-3) =====

/** Schema for kg:chat:session:save-message — persist a chat message */
export const chatSessionSaveMessageSchema = z.object({
  session_id: z.string().uuid(),
  message: z.object({
    id: z.string(),
    type: z.string(),
    content: z.string(),
    created_at: z.string().optional(),
  }),
});

/** Schema for kg:chat:session:load-history — load chat history */
export const chatSessionLoadHistorySchema = z.object({
  session_id: z.string().uuid(),
});

// ===== QUERY SCHEMA (Story 38-4) =====

/** Schema for kg:chat:query — natural language KG query via chat */
export const chatQuerySchema = z.object({
  message: z.string().min(1).max(2000),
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
  query: chatQuerySchema,
};
