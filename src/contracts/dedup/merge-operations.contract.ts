// SPDX-License-Identifier: EUPL-1.2
/**
 * API Contract: Merge Operations
 *
 * IPC Channels for field-level merging and undo functionality
 */

import { z } from 'zod';

// ============================================================================
// Schemas
// ============================================================================

/**
 * Merge strategy for relationships
 */
export const RelationshipMergeStrategySchema = z.enum([
  'merge_all', // Keep all unique relationships
  'keep_primary', // Keep only primary relationship
  'manual', // User selects which to keep
]);

/**
 * Relationship handling configuration
 */
export const RelationshipHandlingSchema = z.object({
  emails: RelationshipMergeStrategySchema.default('merge_all'),
  phones: RelationshipMergeStrategySchema.default('merge_all'),
  companies: RelationshipMergeStrategySchema.default('keep_primary'),
  addresses: RelationshipMergeStrategySchema.optional(),
  social_profiles: RelationshipMergeStrategySchema.optional(),
});

/**
 * Field selection mapping
 * Maps field name to source entity ID
 *
 * Example: { firstName: 'contact_001', email: 'contact_002' }
 */
export const FieldSelectionsSchema = z.record(z.string(), z.string());

/**
 * Merge strategy type
 */
export const MergeStrategySchema = z.enum(['manual', 'auto', 'ai_assisted']);

/**
 * Merge history record
 */
export const MergeHistorySchema = z.object({
  id: z.string(),

  // Source entities
  source_entity_ids: z.array(z.string()).min(2),
  source_entity_type: z.enum(['Contact', 'Company']),

  // Target entity
  target_entity_id: z.string(),

  // Merge selections
  field_selections: FieldSelectionsSchema,
  relationship_handling: RelationshipHandlingSchema,

  // Metadata
  merged_by: z.string(),
  merged_at: z.string().datetime(),
  merge_strategy: MergeStrategySchema,

  // Undo support
  is_undone: z.boolean().default(false),
  undone_at: z.string().datetime().optional(),
  undone_by: z.string().optional(),
  undo_reason: z.string().optional(),

  // Audit
  duplicate_group_id: z.string().optional(),

  // Human-readable names (resolved at query time, not stored)
  source_entity_names: z.array(z.string()).optional(),
  target_entity_name: z.string().optional(),
});

/**
 * Contact snapshot for undo
 */
export const ContactSnapshotSchema = z.object({
  id: z.string(),
  entity_id: z.string(),
  entity_type: z.enum(['Contact', 'Company']),

  // Snapshot data
  snapshot_data: z.record(z.string(), z.any()), // Full entity properties
  snapshot_relationships: z.record(z.string(), z.array(z.any())).optional(),

  // Metadata
  created_at: z.string().datetime(),
  snapshot_reason: z.enum(['pre_merge', 'pre_update', 'manual']),

  // Link to merge
  merge_history_id: z.string().optional(),

  // TTL
  expires_at: z.string().datetime().optional(),
});

// ============================================================================
// IPC Request/Response Types
// ============================================================================

/**
 * merge:preview
 *
 * Preview the result of a merge without executing it
 */
export const MergePreviewRequestSchema = z.object({
  source_entity_ids: z.array(z.string()).min(2),
  field_selections: FieldSelectionsSchema,
  relationship_handling: RelationshipHandlingSchema.optional(),
});

export const MergePreviewResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    preview_entity: z.any(), // Entity interface with merged values
    field_sources: z.record(z.string(), z.string()), // Which source each field came from
    relationship_preview: z.object({
      emails: z.array(z.any()),
      phones: z.array(z.any()),
      companies: z.array(z.any()),
    }),
    warnings: z.array(z.string()).optional(), // e.g., "Primary email will be replaced"
  }),
  error: z.string().optional(),
});

/**
 * merge:execute
 *
 * Execute a field-level merge operation
 */
export const MergeExecuteRequestSchema = z.object({
  source_entity_ids: z.array(z.string()).min(2),
  field_selections: FieldSelectionsSchema,
  relationship_handling: RelationshipHandlingSchema.optional(),
  duplicate_group_id: z.string().optional(),
  merge_strategy: MergeStrategySchema.default('manual'),
});

export const MergeExecuteResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    merged_entity: z.any(), // Resulting entity
    merge_history: MergeHistorySchema,
    snapshots_created: z.array(z.string()), // Snapshot IDs
  }),
  error: z.string().optional(),
});

/**
 * merge:validate
 *
 * Validate field selections before merge
 */
export const MergeValidateRequestSchema = z.object({
  source_entity_ids: z.array(z.string()).min(2),
  field_selections: FieldSelectionsSchema,
});

export const MergeValidateResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    is_valid: z.boolean(),
    errors: z.array(
      z.object({
        field: z.string(),
        error: z.string(),
      })
    ),
    warnings: z.array(
      z.object({
        field: z.string(),
        warning: z.string(),
      })
    ),
    missing_required_fields: z.array(z.string()),
  }),
  error: z.string().optional(),
});

/**
 * merge:undo
 *
 * Undo a completed merge operation
 */
export const MergeUndoRequestSchema = z.object({
  merge_history_id: z.string(),
  reason: z.string().optional(),
});

export const MergeUndoResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    restored_entities: z.array(z.any()), // Restored entities from snapshots
    deleted_entity_id: z.string(), // Merged entity that was deleted
    merge_history: MergeHistorySchema, // Updated with is_undone = true
  }),
  error: z.string().optional(),
});

/**
 * merge:can-undo
 *
 * Check if a merge can be safely undone
 */
export const MergeCanUndoRequestSchema = z.object({
  merge_history_id: z.string(),
});

export const MergeCanUndoResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    can_undo: z.boolean(),
    reason: z.string().optional(), // Why undo is blocked (if can_undo = false)
    warnings: z.array(z.string()).optional(), // Warnings even if undo is possible
  }),
  error: z.string().optional(),
});

/**
 * merge:get-history
 *
 * Get merge history for an entity
 */
export const GetMergeHistoryRequestSchema = z.object({
  entity_id: z.string(),
  include_undone: z.boolean().default(false),
});

export const GetMergeHistoryResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    merge_operations: z.array(MergeHistorySchema),
    total_count: z.number().int(),
  }),
  error: z.string().optional(),
});

/**
 * merge:get-recent
 *
 * Get recent merge operations for the current user
 */
export const GetRecentMergesRequestSchema = z.object({
  limit: z.number().int().default(10),
  include_undone: z.boolean().default(false),
});

export const GetRecentMergesResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    merge_operations: z.array(MergeHistorySchema),
    total_count: z.number().int(),
  }),
  error: z.string().optional(),
});

/**
 * merge:create-snapshot
 *
 * Manually create a snapshot before modifying an entity
 */
export const CreateSnapshotRequestSchema = z.object({
  entity_id: z.string(),
  reason: z.enum(['pre_merge', 'pre_update', 'manual']).default('manual'),
  expires_in_days: z.number().int().default(90),
});

export const CreateSnapshotResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    snapshot: ContactSnapshotSchema,
  }),
  error: z.string().optional(),
});

/**
 * merge:get-snapshots
 *
 * Get snapshots for an entity
 */
export const GetSnapshotsRequestSchema = z.object({
  entity_id: z.string(),
  include_expired: z.boolean().default(false),
});

export const GetSnapshotsResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    snapshots: z.array(ContactSnapshotSchema),
    total_count: z.number().int(),
  }),
  error: z.string().optional(),
});

/**
 * merge:restore-from-snapshot
 *
 * Restore an entity to a specific snapshot state
 */
export const RestoreFromSnapshotRequestSchema = z.object({
  snapshot_id: z.string(),
  create_backup: z.boolean().default(true), // Create snapshot of current state before restore
});

export const RestoreFromSnapshotResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    restored_entity: z.any(),
    backup_snapshot_id: z.string().optional(), // If create_backup = true
  }),
  error: z.string().optional(),
});

// ============================================================================
// TypeScript Types (inferred from Zod schemas)
// ============================================================================

export type RelationshipMergeStrategy = z.infer<
  typeof RelationshipMergeStrategySchema
>;
export type RelationshipHandling = z.infer<typeof RelationshipHandlingSchema>;
export type FieldSelections = z.infer<typeof FieldSelectionsSchema>;
export type MergeStrategy = z.infer<typeof MergeStrategySchema>;
export type MergeHistory = z.infer<typeof MergeHistorySchema>;
export type ContactSnapshot = z.infer<typeof ContactSnapshotSchema>;

export type MergePreviewRequest = z.infer<typeof MergePreviewRequestSchema>;
export type MergePreviewResponse = z.infer<typeof MergePreviewResponseSchema>;

export type MergeExecuteRequest = z.infer<typeof MergeExecuteRequestSchema>;
export type MergeExecuteResponse = z.infer<typeof MergeExecuteResponseSchema>;

export type MergeValidateRequest = z.infer<typeof MergeValidateRequestSchema>;
export type MergeValidateResponse = z.infer<typeof MergeValidateResponseSchema>;

export type MergeUndoRequest = z.infer<typeof MergeUndoRequestSchema>;
export type MergeUndoResponse = z.infer<typeof MergeUndoResponseSchema>;

export type MergeCanUndoRequest = z.infer<typeof MergeCanUndoRequestSchema>;
export type MergeCanUndoResponse = z.infer<typeof MergeCanUndoResponseSchema>;

export type GetMergeHistoryRequest = z.infer<
  typeof GetMergeHistoryRequestSchema
>;
export type GetMergeHistoryResponse = z.infer<
  typeof GetMergeHistoryResponseSchema
>;

export type GetRecentMergesRequest = z.infer<
  typeof GetRecentMergesRequestSchema
>;
export type GetRecentMergesResponse = z.infer<
  typeof GetRecentMergesResponseSchema
>;

export type CreateSnapshotRequest = z.infer<typeof CreateSnapshotRequestSchema>;
export type CreateSnapshotResponse = z.infer<
  typeof CreateSnapshotResponseSchema
>;

export type GetSnapshotsRequest = z.infer<typeof GetSnapshotsRequestSchema>;
export type GetSnapshotsResponse = z.infer<typeof GetSnapshotsResponseSchema>;

export type RestoreFromSnapshotRequest = z.infer<
  typeof RestoreFromSnapshotRequestSchema
>;
export type RestoreFromSnapshotResponse = z.infer<
  typeof RestoreFromSnapshotResponseSchema
>;

// ============================================================================
// IPC Channel Names
// ============================================================================

export const MERGE_CHANNELS = {
  PREVIEW: 'merge:preview',
  EXECUTE: 'merge:execute',
  VALIDATE: 'merge:validate',
  UNDO: 'merge:undo',
  CAN_UNDO: 'merge:can-undo',
  GET_HISTORY: 'merge:get-history',
  GET_RECENT: 'merge:get-recent',
  CREATE_SNAPSHOT: 'merge:create-snapshot',
  GET_SNAPSHOTS: 'merge:get-snapshots',
  RESTORE_FROM_SNAPSHOT: 'merge:restore-from-snapshot',
} as const;
