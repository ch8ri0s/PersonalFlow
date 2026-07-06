// SPDX-License-Identifier: EUPL-1.2
/**
 * Public types for the SuggestionApproval service facade.
 *
 * Phase 2.9 split — relocated from
 * `src/services/kg/workflows/SuggestionApprovalService.ts`. The legacy
 * file re-exports these so existing import paths keep working
 * unchanged.
 */

import type { Entity } from '../../EntityService.types';
import type { Relation } from '../../RelationshipService.types';
import type { AISuggestion } from '../../../../repositories/AISuggestionRepository';

/**
 * Result of approving a suggestion
 */
export interface ApprovalResult {
  suggestion: AISuggestion;
  entity?: Entity;
  emailEntity?: Entity;
  emailRelation?: Relation;
  companyEntity?: Entity;
  relation?: Relation;
}

/**
 * Bulk operation result
 */
export interface BulkOperationResult {
  processed: number;
  succeeded: number;
  failed: number;
  errors: Array<{ id: string; error: string }>;
}

/**
 * Suggestion counts by status
 */
export interface SuggestionCounts {
  pending: number;
  approved: number;
  dismissed: number;
  deferred: number;
  total: number;
}

/**
 * Dependencies for SuggestionApprovalService — the facade and the
 * workflow sub-service both consume this shape. Kept here so all
 * suggestionApproval modules share one definition.
 */
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';

/**
 * Story 50.5 — approve-side counterpart of a queued
 * `linkedin_field_conflict` suggestion (see
 * `linkedinCaptureReconcileConflicts.ts`'s `applyConfirmedConflict`).
 * Kept as a loosely-typed payload/result pair here (rather than importing
 * the concrete LinkedIn types) so this shared workflow-dependencies file
 * doesn't couple to a single plugin's engine.
 */
export type FieldConflictApplier = (
  payload: Record<string, unknown>
) => Promise<{ success: boolean; error?: string }>;

export interface SuggestionApprovalDependencies {
  entityService: {
    createEntity(
      type: string,
      properties: Record<string, unknown>
    ): Promise<ServiceResult<Entity>>;
  };
  relationshipService?: {
    createRelation(options: {
      from: string;
      to: string;
      type: string;
      properties?: Record<string, unknown>;
      confidence?: number;
      source?: string;
      userId?: string;
    }): Promise<ServiceResult<Relation>>;
  };
  /**
   * Story 50.5 — applies a confirmed `linkedin_field_conflict`
   * suggestion's value through the diff/apply engine instead of the
   * generic create-entity approval path. `undefined` when the caller
   * hasn't wired it (e.g. tests exercising unrelated suggestion types) —
   * `SuggestionWorkflowService.executeApproval` throws (leaving the
   * suggestion `pending`, data-safe) if a `linkedin_field_conflict`
   * suggestion is approved without this dependency present.
   */
  fieldConflictApplier?: FieldConflictApplier;
}
