// SPDX-License-Identifier: EUPL-1.2
import type {
  MergeHistory,
  ContactSnapshot,
  FieldSelections,
  RelationshipHandling,
  MergeStrategy,
} from '../../../../contracts/dedup/merge-operations.contract';

/**
 * Merge preview result with field comparisons
 */
export interface MergePreview {
  primary_entity: any;
  duplicate_entities: any[];
  field_comparisons: Array<{
    field_name: string;
    values: Array<{
      entity_id: string;
      value: any;
      source: 'primary' | 'duplicate';
    }>;
    recommended_source: string;
    confidence: number;
  }>;
  relationship_summary: {
    emails: number;
    phones: number;
    companies: number;
    addresses: number;
    social_profiles: number;
    total: number;
  };
  warnings: string[];
}

/**
 * Merge execution result
 */
export interface MergeResult {
  merged_entity: any;
  merge_history_id: string;
  snapshot_ids: string[];
  deleted_entity_ids: string[];
  relationships_transferred: number;
}

/**
 * Validation result for merge operation
 */
export interface ValidationResult {
  is_valid: boolean;
  errors: string[];
  warnings: string[];
  field_issues: Array<{
    field_name: string;
    issue: string;
    severity: 'error' | 'warning';
  }>;
}

/**
 * Can undo check result
 */
export interface CanUndoResult {
  can_undo: boolean;
  reason?: string;
  expires_at?: string;
  has_modifications?: boolean;
  modified_fields?: string[];
}

/**
 * Undo operation result
 */
export interface UndoResult {
  restored_entities: any[];
  deleted_merged_entity_id: string;
  relationships_restored: number;
}

/**
 * Merge history list with pagination
 */
export interface MergeHistoryList {
  history: MergeHistory[];
  total_count: number;
  has_more: boolean;
}

/**
 * Preview merge parameters
 */
export interface PreviewMergeParams {
  primaryEntityId: string;
  duplicateEntityIds: string[];
  fieldSelections?: FieldSelections;
}

/**
 * Execute merge parameters
 */
export interface ExecuteMergeParams {
  primaryEntityId: string;
  duplicateEntityIds: string[];
  fieldSelections: FieldSelections;
  relationshipHandling?: RelationshipHandling;
  mergeStrategy?: MergeStrategy;
  createSnapshot?: boolean;
}

/**
 * Validate merge parameters
 */
export interface ValidateMergeParams {
  primaryEntityId: string;
  duplicateEntityIds: string[];
  fieldSelections: FieldSelections;
}

/**
 * Get history parameters
 */
export interface GetHistoryParams {
  entityId?: string;
  limit?: number;
  offset?: number;
}

/**
 * Create snapshot parameters
 */
export interface CreateSnapshotParams {
  entityId: string;
  metadata?: Record<string, any>;
}

// Re-export contract types
export type {
  MergeHistory,
  ContactSnapshot,
  FieldSelections,
  RelationshipHandling,
  MergeStrategy,
};
