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

/** Aggregated chat schemas namespace */
export const chatSchemas = {
  extract: chatExtractSchema,
  confirmSuggestion: chatConfirmSuggestionSchema,
  confirmBatch: chatConfirmBatchSchema,
};
