// SPDX-License-Identifier: EUPL-1.2
/**
 * Intelligence and AI operation validation schemas.
 */
import { z } from 'zod';
import { entityTypeSchema, urlSchema } from './commonSchemas';
import {
  GAP_REVIEW_MAX_FOCUS_IDS,
  GAP_REVIEW_MAX_PAGE,
  GAP_REVIEW_MAX_PAGE_SIZE,
} from '../../shared/gapReviewLimits';
import { NL_QUERY_MAX_CHARS } from '../../shared/nlQueryLimits';

// ===== INTELLIGENCE OPERATION SCHEMAS =====
export const intelligenceGenerateTextSchema = z.object({
  prompt: z.string().min(1),
  options: z.record(z.string(), z.any()).optional(),
});

export const intelligenceEnrichEntitySchema = z.object({
  entity_id: z.string().min(1),
  options: z.record(z.string(), z.any()).optional(),
});

// Story 49.3 — per-contact gap analysis. Strict on purpose: there is no
// staleness_days field, so no renderer can override the shared threshold.
// Story 49.4 — include_dismissed returns hidden gaps too, annotated with
// their disposition, so the panel can tell "complete" from "all hidden".
export const intelligenceGapAnalysisSchema = z
  .object({
    entity_id: z.string().min(1),
    include_dismissed: z.boolean().optional(),
  })
  .strict();

// Story 49.4 — dismiss, snooze or clear one gap. `snooze_days` is required
// exactly when `action` is 'snooze'; the service re-checks the same bounds.
export const intelligenceGapDispositionSchema = z
  .object({
    entity_id: z.string().min(1),
    gap_type: z.enum([
      'missing_email',
      'missing_phone',
      'missing_company_relation',
      'missing_linkedin',
      'stale_interaction',
      'orphan',
      'incomplete_role',
    ]),
    action: z.enum(['dismiss', 'snooze', 'clear']),
    snooze_days: z.number().int().min(1).max(365).optional(),
    reason: z.string().max(500).optional(),
  })
  .strict()
  .refine(
    (input) =>
      (input.action === 'snooze') === (input.snooze_days !== undefined),
    {
      message: 'snooze_days is required for snooze and only for snooze',
      path: ['snooze_days'],
    }
  );

// Story 49.5 — one page of the "What to Fix" list. Strict: no staleness_days
// and no include_dismissed, so the list always uses the shared window and the
// 49.4 suppression. Bounds come from shared/gapReviewLimits, which
// computeGapReview enforces too. `focus_entity_ids` recomputes those contacts
// after inline actions or kg:change (AC7).
export const intelligenceGapReviewSchema = z
  .object({
    page: z.number().int().min(1).max(GAP_REVIEW_MAX_PAGE).optional(),
    page_size: z.number().int().min(1).max(GAP_REVIEW_MAX_PAGE_SIZE).optional(),
    focus_entity_ids: z
      .array(z.string().min(1))
      .min(1)
      .max(GAP_REVIEW_MAX_FOCUS_IDS)
      .optional(),
  })
  .strict();

export const intelligenceExtractEntitiesSchema = z.object({
  text: z.string().optional(),
  html: z.string().optional(),
  url: urlSchema.optional(),
  parse_html: z.boolean().optional().default(false),
  use_llm: z.boolean().optional().default(true),
  entity_types: z.array(entityTypeSchema).optional(),
  options: z.record(z.string(), z.any()).optional(),
});

export const intelligenceGenerateEmbeddingSchema = z.object({
  text: z.string().min(1),
  model: z
    .enum(['all-MiniLM-L6-v2', 'sentence-transformers'])
    .optional()
    .default('all-MiniLM-L6-v2'),
});

export const intelligenceAnalyzeDuplicatesSchema = z.object({
  entity1: z.record(z.string(), z.any()),
  entity2: z.record(z.string(), z.any()),
  use_llm: z.boolean().optional().default(true),
});

// Story 56.3 — persist a rich-profile's experiences[] as dated works_at history.
export const intelligenceBackfillCareerHistorySchema = z.object({
  contact_id: z.string().min(1),
  experiences: z
    .array(
      z.object({
        company: z.string().min(1),
        title: z.string().optional(),
        start_date: z.string().optional(),
        end_date: z.string().optional(),
        is_current: z.boolean().optional(),
        location: z.string().optional(),
      })
    )
    .max(200),
  source: z.string().optional().default('linkedin_enrichment'),
  // Code-review fix (renderer/IPC layer, Story 56.3): the renderer's
  // useLinkedInEnrich now always sends an explicit extraction confidence —
  // this default(1) is a last-resort fallback for other/future callers, not
  // the everyday path. Do not treat "1" as a meaningful default signal.
  confidence: z.number().min(0).max(1).optional().default(1),
});

// Extraction queue status schemas
export const intelligenceExtractionQueueStatusSchema = z.object({});

export const intelligenceExtractionEnqueueSchema = z.object({
  text: z.string().min(1),
  entity_types: z.array(z.string()).optional(),
  context: z.string().optional(),
  priority: z.number().optional().default(0),
});

export const intelligenceExtractionCancelSchema = z.object({
  request_id: z.string().min(1),
});

export const intelligenceExtractionResultSchema = z.object({
  request_id: z.string().min(1),
});

// Embedding Queue Schemas
export const intelligenceEmbeddingQueueStatusSchema = z.object({});

export const intelligenceEmbeddingEnqueueSchema = z.object({
  entity_id: z.string().min(1),
  priority: z.number().int().min(0).max(100).optional().default(0),
});

export const intelligenceEmbeddingCancelSchema = z.object({
  request_id: z.string().min(1),
});

export const intelligenceEmbeddingResultSchema = z.object({
  request_id: z.string().min(1),
});

// AI Provider Status
export const intelligenceAIStatusSchema = z.object({});

// Embedding Coverage Statistics
export const intelligenceEmbeddingCoverageSchema = z.object({
  entity_types: z.array(z.string()).optional(),
});

// Embedding Backfill
export const intelligenceEmbeddingBackfillSchema = z.object({
  entity_types: z.array(z.string()).optional(),
  batch_size: z.number().int().min(1).max(100).optional(),
  max_total: z.number().int().min(1).max(1000).optional(),
  priority: z.number().int().min(-10).max(10).optional(),
});

// ===== AI OPERATION SCHEMAS =====
export const aiGetLocalModelInfoSchema = z.object({});

export const aiGetStatusSchema = z.object({});

export const aiGenerateEmbeddingSchema = z.object({
  text: z.string().min(1),
});

export const aiExtractEntitiesSchema = z.object({
  text: z.string().optional(),
  html: z.string().optional(),
  entity_types: z.array(entityTypeSchema).optional(),
  options: z.record(z.string(), z.any()).optional(),
});

export const aiGenerateTextSchema = z.object({
  prompt: z.string().min(1),
  options: z.record(z.string(), z.any()).optional(),
});

export const aiAnalyzeDuplicatesSchema = z.object({
  entity1: z.record(z.string(), z.any()),
  entity2: z.record(z.string(), z.any()),
  entity_type: entityTypeSchema.optional(),
});

export const aiEnrichEntitySchema = z.object({
  entity_id: z.string().min(1),
  enrichment_type: z.string().optional(),
});

export const aiParseHtmlSchema = z.object({
  html: z.string().min(1),
  url: urlSchema.optional(),
  parse_type: z.string().optional(),
});

export const aiGetStatsSchema = z.object({});

// Hardware compatibility check schemas (Story 23.0)
export const aiCheckHardwareSchema = z.object({});
export const aiGetHardwareProfileSchema = z.object({});
export const aiResetHardwareProfileSchema = z.object({});
export const aiGetPendingHardwareRecommendationSchema = z.object({});
/** `ai:getLocalAIStatus` (Story 91.2): `recheck` forces a fresh status read. */
export const aiGetLocalAIStatusSchema = z.object({
  recheck: z.boolean().optional(),
});

/**
 * `ai:adoptFoundLocalModel` (Story 91.9): the found model's raw tag, saved
 * as `ai.model` only when a fresh status read still finds it.
 */
export const aiAdoptFoundLocalModelSchema = z.object({
  model: z.string().min(1).max(256),
});

/** `ai:getLocalModelChoices` (Story 91.10): no parameters. */
export const aiGetLocalModelChoicesSchema = z.object({});

/**
 * `ai:setLocalModel` (Story 91.10): the picked tag, saved as `ai.model` only
 * when main's recomputed choices still offer it.
 */
export const aiSetLocalModelSchema = z.object({
  model: z.string().min(1).max(256),
});

// NL Query schema (Story 29.3) — input validation only; KGQueryPlan validation is in nl-query-types.ts
export const intelligenceNLQuerySchema = z.object({
  query: z.string().trim().min(1).max(NL_QUERY_MAX_CHARS),
});

export const intelligenceSchemas = {
  generateText: intelligenceGenerateTextSchema,
  enrichEntity: intelligenceEnrichEntitySchema,
  gapAnalysis: intelligenceGapAnalysisSchema,
  gapDisposition: intelligenceGapDispositionSchema,
  gapReview: intelligenceGapReviewSchema,
  extractEntities: intelligenceExtractEntitiesSchema,
  generateEmbedding: intelligenceGenerateEmbeddingSchema,
  analyzeDuplicates: intelligenceAnalyzeDuplicatesSchema,
  backfillCareerHistory: intelligenceBackfillCareerHistorySchema,
  extractionQueueStatus: intelligenceExtractionQueueStatusSchema,
  extractionEnqueue: intelligenceExtractionEnqueueSchema,
  extractionCancel: intelligenceExtractionCancelSchema,
  extractionResult: intelligenceExtractionResultSchema,
  embeddingQueueStatus: intelligenceEmbeddingQueueStatusSchema,
  embeddingEnqueue: intelligenceEmbeddingEnqueueSchema,
  embeddingCancel: intelligenceEmbeddingCancelSchema,
  embeddingResult: intelligenceEmbeddingResultSchema,
  aiStatus: intelligenceAIStatusSchema,
  embeddingCoverage: intelligenceEmbeddingCoverageSchema,
  embeddingBackfill: intelligenceEmbeddingBackfillSchema,
  nlQuery: intelligenceNLQuerySchema,
};

export const aiSchemas = {
  getLocalModelInfo: aiGetLocalModelInfoSchema,
  getStatus: aiGetStatusSchema,
  generateEmbedding: aiGenerateEmbeddingSchema,
  extractEntities: aiExtractEntitiesSchema,
  generateText: aiGenerateTextSchema,
  analyzeDuplicates: aiAnalyzeDuplicatesSchema,
  enrichEntity: aiEnrichEntitySchema,
  parseHtml: aiParseHtmlSchema,
  getStats: aiGetStatsSchema,
  checkHardware: aiCheckHardwareSchema,
  getHardwareProfile: aiGetHardwareProfileSchema,
  resetHardwareProfile: aiResetHardwareProfileSchema,
  getPendingHardwareRecommendation: aiGetPendingHardwareRecommendationSchema,
  getLocalAIStatus: aiGetLocalAIStatusSchema,
  adoptFoundLocalModel: aiAdoptFoundLocalModelSchema,
  getLocalModelChoices: aiGetLocalModelChoicesSchema,
  setLocalModel: aiSetLocalModelSchema,
};
