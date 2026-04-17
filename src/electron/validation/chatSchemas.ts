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

/** Aggregated chat schemas namespace */
export const chatSchemas = {
  extract: chatExtractSchema,
  confirmSuggestion: chatConfirmSuggestionSchema,
};
