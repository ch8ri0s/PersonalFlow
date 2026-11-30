// SPDX-License-Identifier: EUPL-1.2
/**
 * AI suggestion operation validation schemas (Story 2.6).
 */
import { z } from 'zod';
import { uuidSchema, emailSchema } from './commonSchemas';
import { AGENT_SOURCE_PREFIX } from '../../shared/agentSurface/agentProposal';

export const suggestionTypeSchema = z.enum([
  'contact',
  'company',
  'relationship',
  'email',
  'phone',
]);

export const suggestionStatusSchema = z.enum([
  'pending',
  'approved',
  'dismissed',
  'deferred',
]);

export const suggestionListSchema = z.object({
  status: z
    .union([suggestionStatusSchema, z.array(suggestionStatusSchema)])
    .optional(),
  type: z
    .union([suggestionTypeSchema, z.array(suggestionTypeSchema)])
    .optional(),
  min_confidence: z.number().min(0).max(1).optional(),
  max_confidence: z.number().min(0).max(1).optional(),
  /** Story 77.1: the Inbox's From agents filter (`agent:<host_id>` sources). */
  source_context_prefix: z.literal(AGENT_SOURCE_PREFIX).optional(),
  limit: z.number().int().positive().max(100).optional(),
  offset: z.number().int().nonnegative().optional(),
  order_by: z.enum(['confidence', 'created_at', 'updated_at']).optional(),
  order_direction: z.enum(['ASC', 'DESC']).optional(),
});

export const suggestionGetSchema = z.object({
  id: uuidSchema,
});

export const suggestionApproveSchema = z.object({
  id: uuidSchema,
});

export const suggestionDismissSchema = z.object({
  id: uuidSchema,
});

export const suggestionDeferSchema = z.object({
  id: uuidSchema,
});

export const suggestionBulkApproveSchema = z.object({
  ids: z.array(uuidSchema).min(1).max(50),
});

export const suggestionBulkDismissSchema = z.object({
  ids: z.array(uuidSchema).min(1).max(50),
});

/** Story 77.2: "Merge into existing" — which proposed fields to apply. */
export const suggestionMergeIntoExistingSchema = z.object({
  suggestion_id: uuidSchema,
  target_entity_id: uuidSchema,
  fields: z
    .object({
      name: z.boolean().optional(),
      email: z.boolean().optional(),
      company: z.boolean().optional(),
    })
    .strict(),
});

export const suggestionCountsSchema = z.object({});

export const suggestionAuditHistorySchema = z.object({
  id: uuidSchema,
});

export const suggestionIsEmailBlockedSchema = z.object({
  email: emailSchema,
});

export const suggestionBlockedEmailsSchema = z.object({});

export const suggestionUnblockEmailSchema = z.object({
  email: emailSchema,
});

export const suggestionSchemas = {
  list: suggestionListSchema,
  get: suggestionGetSchema,
  approve: suggestionApproveSchema,
  mergeIntoExisting: suggestionMergeIntoExistingSchema,
  dismiss: suggestionDismissSchema,
  defer: suggestionDeferSchema,
  bulkApprove: suggestionBulkApproveSchema,
  bulkDismiss: suggestionBulkDismissSchema,
  counts: suggestionCountsSchema,
  auditHistory: suggestionAuditHistorySchema,
  isEmailBlocked: suggestionIsEmailBlockedSchema,
  blockedEmails: suggestionBlockedEmailsSchema,
  unblockEmail: suggestionUnblockEmailSchema,
};
