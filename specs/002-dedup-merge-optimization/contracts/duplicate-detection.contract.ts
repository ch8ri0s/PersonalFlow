/**
 * API Contract: Duplicate Detection
 *
 * IPC Channels for detecting and managing duplicate contacts/companies
 */

import { z } from 'zod';
// Defined in src/: the packaged MCP server build only accepts files under src/.
import { CreateManualGroupRequestSchema } from '../../../src/contracts/dedup/duplicate-detection.contract';

// ============================================================================
// Schemas
// ============================================================================

/**
 * Detection method used to find duplicates
 */
export const DetectionMethodSchema = z.enum(['vector', 'fuzzy', 'manual']);

/**
 * Duplicate group status in review workflow
 */
export const DuplicateStatusSchema = z.enum([
  'pending',
  'reviewed',
  'merged',
  'skipped',
  'dismissed',
]);

/**
 * Review decision made by user
 */
export const ReviewDecisionSchema = z.enum(['merge', 'skip', 'not_duplicate']);

/**
 * Field-level similarity scores
 */
export const FieldScoresSchema = z.record(z.string(), z.number().min(0).max(1));

/**
 * Duplicate group member
 */
export const DuplicateGroupMemberSchema = z.object({
  id: z.string(),
  duplicate_group_id: z.string(),
  entity_id: z.string(),
  field_scores: FieldScoresSchema,
  is_representative: z.boolean(),
  created_at: z.string().datetime(),

  // Hydrated entity (optional)
  entity: z.any().optional(), // Entity interface from entities.ts
});

/**
 * Duplicate group
 */
export const DuplicateGroupSchema = z.object({
  id: z.string(),
  entity_type: z.enum(['Contact', 'Company']),
  confidence_score: z.number().min(0).max(1),
  detection_method: DetectionMethodSchema,
  status: DuplicateStatusSchema,

  // Review metadata
  reviewed_at: z.string().datetime().optional(),
  reviewed_by: z.string().optional(),
  review_decision: ReviewDecisionSchema.optional(),
  review_notes: z.string().optional(),

  // Batch review
  batch_id: z.string().optional(),
  priority: z.number().int(),

  // Timestamps
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),

  // Hydrated members (optional)
  members: z.array(DuplicateGroupMemberSchema).optional(),
});

// ============================================================================
// IPC Request/Response Types
// ============================================================================

/**
 * duplicate:find-all
 *
 * Detect all duplicates for a given entity type
 */
export const FindAllDuplicatesRequestSchema = z.object({
  entity_type: z.enum(['Contact', 'Company']),
  options: z
    .object({
      threshold: z.number().min(0).max(1).default(0.85),
      detection_method: DetectionMethodSchema.default('vector'),
      use_blocking: z.boolean().default(true),
      max_candidates: z.number().int().default(1000),
      create_groups: z.boolean().default(true), // Automatically create duplicate_groups
    })
    .optional(),
});

export const FindAllDuplicatesResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    duplicate_groups: z.array(DuplicateGroupSchema),
    total_groups: z.number().int(),
    total_entities_affected: z.number().int(),
    detection_time_ms: z.number(),
  }),
  error: z.string().optional(),
});

/**
 * duplicate:find-for-entity
 *
 * Find duplicates for a specific entity (used during contact creation)
 */
export const FindDuplicatesForEntityRequestSchema = z.object({
  entity_id: z.string(),
  options: z
    .object({
      threshold: z.number().min(0).max(1).default(0.85),
      detection_method: DetectionMethodSchema.default('vector'),
      max_results: z.number().int().default(10),
    })
    .optional(),
});

export const FindDuplicatesForEntityResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    has_duplicates: z.boolean(),
    potential_duplicates: z.array(
      z.object({
        entity: z.any(), // Entity interface
        confidence_score: z.number().min(0).max(1),
        field_scores: FieldScoresSchema,
      })
    ),
  }),
  error: z.string().optional(),
});

/**
 * duplicate:get-groups
 *
 * Get duplicate groups with filtering and pagination
 */
export const GetDuplicateGroupsRequestSchema = z.object({
  filters: z
    .object({
      status: DuplicateStatusSchema.optional(),
      entity_type: z.enum(['Contact', 'Company']).optional(),
      confidence_min: z.number().min(0).max(1).optional(),
      confidence_max: z.number().min(0).max(1).optional(),
      batch_id: z.string().optional(),
    })
    .optional(),
  pagination: z
    .object({
      limit: z.number().int().default(50),
      offset: z.number().int().default(0),
    })
    .optional(),
  include_members: z.boolean().default(true),
});

export const GetDuplicateGroupsResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    groups: z.array(DuplicateGroupSchema),
    total_count: z.number().int(),
    has_more: z.boolean(),
  }),
  error: z.string().optional(),
});

/**
 * duplicate:get-group
 *
 * Get a single duplicate group with full details
 */
export const GetDuplicateGroupRequestSchema = z.object({
  group_id: z.string(),
  include_members: z.boolean().default(true),
  hydrate_entities: z.boolean().default(true), // Fetch full entity details
});

export const GetDuplicateGroupResponseSchema = z.object({
  success: z.boolean(),
  data: DuplicateGroupSchema.nullable(),
  error: z.string().optional(),
});

/**
 * duplicate:create-batch
 *
 * Create a batch review session from multiple duplicate groups
 */
export const CreateBatchRequestSchema = z.object({
  group_ids: z.array(z.string()).min(1),
  batch_name: z.string().optional(),
});

export const CreateBatchResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    batch_id: z.string(),
    group_count: z.number().int(),
  }),
  error: z.string().optional(),
});

/**
 * duplicate:get-batch-queue
 *
 * Get duplicate groups in a batch review queue
 */
export const GetBatchQueueRequestSchema = z.object({
  batch_id: z.string(),
  order_by: z.enum(['confidence', 'created_at']).default('confidence'),
  direction: z.enum(['asc', 'desc']).default('desc'),
});

export const GetBatchQueueResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    batch_id: z.string(),
    groups: z.array(DuplicateGroupSchema),
    current_index: z.number().int(),
    total_count: z.number().int(),
  }),
  error: z.string().optional(),
});

/**
 * duplicate:mark-reviewed
 *
 * Mark a duplicate group as reviewed with a decision
 */
export const MarkReviewedRequestSchema = z.object({
  group_id: z.string(),
  decision: ReviewDecisionSchema,
  notes: z.string().optional(),
});

export const MarkReviewedResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    group: DuplicateGroupSchema,
  }),
  error: z.string().optional(),
});

/**
 * duplicate:dismiss
 *
 * Dismiss a duplicate group (mark as not a duplicate)
 */
export const DismissDuplicateRequestSchema = z.object({
  group_id: z.string(),
  reason: z.string().optional(),
});

export const DismissDuplicateResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    group: DuplicateGroupSchema,
  }),
  error: z.string().optional(),
});

/**
 * duplicate:create-manual-group
 *
 * Create a duplicate group manually from user-selected entities
 * (e.g. two rows selected in the contacts/companies table). Returns the
 * created group with hydrated members, or the existing pending group when
 * one already covers exactly the selected entities.
 */
export { CreateManualGroupRequestSchema };

export const CreateManualGroupResponseSchema = z.object({
  success: z.boolean(),
  data: DuplicateGroupSchema.nullable(),
  error: z.string().optional(),
});

/**
 * duplicate:pin-field
 *
 * Story 52.6 — pin a field's current value for (entity_id, field) so the
 * survivorship engine's "pin always wins" rule treats it as authoritative.
 * Thin passthrough to FieldPinRepository.pin().
 */
export const PinFieldRequestSchema = z.object({
  entity_id: z.string(),
  field: z.string(),
  value: z.unknown(),
});

export const PinFieldResponseSchema = z.object({
  success: z.boolean(),
  error: z.string().optional(),
  code: z.string().optional(),
});

/**
 * duplicate:unpin-field
 *
 * Story 52.6 — remove a previously pinned (entity_id, field). Thin
 * passthrough to FieldPinRepository.unpin().
 */
export const UnpinFieldRequestSchema = z.object({
  entity_id: z.string(),
  field: z.string(),
});

export const UnpinFieldResponseSchema = z.object({
  success: z.boolean(),
  error: z.string().optional(),
  code: z.string().optional(),
});

/**
 * duplicate:run-historical-sweep
 *
 * Story 52.7 — user-invoked trigger for the historical dedup sweep over the
 * existing corpus (`DuplicateDetectionService.runHistoricalSweep`). Idempotent
 * and safe to re-run. `auto_merge` defaults to true; pass false to queue every
 * pair for review instead of auto-merging the safe band.
 */
export const RunHistoricalSweepRequestSchema = z.object({
  auto_merge: z.boolean().optional(),
});

export const RunHistoricalSweepResponseSchema = z.object({
  success: z.boolean(),
  data: z
    .object({
      scanned: z.number(),
      queued: z.number(),
      autoMerged: z.number(),
      skippedKeepSeparate: z.number(),
      truncatedCandidates: z.number(),
      /** PERF-02: the run stopped early at a batch boundary via cancel-scan. */
      cancelled: z.boolean().optional(),
    })
    .optional(),
  error: z.string().optional(),
  code: z.string().optional(),
});

/**
 * duplicate:cancel-scan (PERF-02)
 *
 * Abort whichever long-running dedup jobs are in flight — duplicate:find-all
 * and/or duplicate:run-historical-sweep. No request body.
 */
export const CancelDuplicateScanRequestSchema = z.object({});

export const CancelDuplicateScanResponseSchema = z.object({
  success: z.boolean(),
  data: z
    .object({
      cancelled: z.boolean(),
    })
    .optional(),
  error: z.string().optional(),
});

// ============================================================================
// TypeScript Types (inferred from Zod schemas)
// ============================================================================

export type DetectionMethod = z.infer<typeof DetectionMethodSchema>;
export type DuplicateStatus = z.infer<typeof DuplicateStatusSchema>;
export type ReviewDecision = z.infer<typeof ReviewDecisionSchema>;
export type FieldScores = z.infer<typeof FieldScoresSchema>;
export type DuplicateGroupMember = z.infer<typeof DuplicateGroupMemberSchema>;
export type DuplicateGroup = z.infer<typeof DuplicateGroupSchema>;

export type FindAllDuplicatesRequest = z.infer<
  typeof FindAllDuplicatesRequestSchema
>;
export type FindAllDuplicatesResponse = z.infer<
  typeof FindAllDuplicatesResponseSchema
>;

export type FindDuplicatesForEntityRequest = z.infer<
  typeof FindDuplicatesForEntityRequestSchema
>;
export type FindDuplicatesForEntityResponse = z.infer<
  typeof FindDuplicatesForEntityResponseSchema
>;

export type GetDuplicateGroupsRequest = z.infer<
  typeof GetDuplicateGroupsRequestSchema
>;
export type GetDuplicateGroupsResponse = z.infer<
  typeof GetDuplicateGroupsResponseSchema
>;

export type GetDuplicateGroupRequest = z.infer<
  typeof GetDuplicateGroupRequestSchema
>;
export type GetDuplicateGroupResponse = z.infer<
  typeof GetDuplicateGroupResponseSchema
>;

export type CreateBatchRequest = z.infer<typeof CreateBatchRequestSchema>;
export type CreateBatchResponse = z.infer<typeof CreateBatchResponseSchema>;

export type GetBatchQueueRequest = z.infer<typeof GetBatchQueueRequestSchema>;
export type GetBatchQueueResponse = z.infer<typeof GetBatchQueueResponseSchema>;

export type MarkReviewedRequest = z.infer<typeof MarkReviewedRequestSchema>;
export type MarkReviewedResponse = z.infer<typeof MarkReviewedResponseSchema>;

export type DismissDuplicateRequest = z.infer<
  typeof DismissDuplicateRequestSchema
>;
export type DismissDuplicateResponse = z.infer<
  typeof DismissDuplicateResponseSchema
>;

export type CreateManualGroupRequest = z.infer<
  typeof CreateManualGroupRequestSchema
>;
export type CreateManualGroupResponse = z.infer<
  typeof CreateManualGroupResponseSchema
>;

export type PinFieldRequest = z.infer<typeof PinFieldRequestSchema>;
export type PinFieldResponse = z.infer<typeof PinFieldResponseSchema>;

export type UnpinFieldRequest = z.infer<typeof UnpinFieldRequestSchema>;
export type UnpinFieldResponse = z.infer<typeof UnpinFieldResponseSchema>;

export type RunHistoricalSweepRequest = z.infer<
  typeof RunHistoricalSweepRequestSchema
>;
export type RunHistoricalSweepResponse = z.infer<
  typeof RunHistoricalSweepResponseSchema
>;

export type CancelDuplicateScanRequest = z.infer<
  typeof CancelDuplicateScanRequestSchema
>;
export type CancelDuplicateScanResponse = z.infer<
  typeof CancelDuplicateScanResponseSchema
>;

// ============================================================================
// IPC Channel Names
// ============================================================================

export const DUPLICATE_CHANNELS = {
  FIND_ALL: 'duplicate:find-all',
  FIND_FOR_ENTITY: 'duplicate:find-for-entity',
  GET_GROUPS: 'duplicate:get-groups',
  GET_GROUP: 'duplicate:get-group',
  CREATE_BATCH: 'duplicate:create-batch',
  GET_BATCH_QUEUE: 'duplicate:get-batch-queue',
  MARK_REVIEWED: 'duplicate:mark-reviewed',
  DISMISS: 'duplicate:dismiss',
  CREATE_MANUAL_GROUP: 'duplicate:create-manual-group',
  PIN_FIELD: 'duplicate:pin-field',
  UNPIN_FIELD: 'duplicate:unpin-field',
  RUN_HISTORICAL_SWEEP: 'duplicate:run-historical-sweep',
  CANCEL_SCAN: 'duplicate:cancel-scan',
} as const;
