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
import type { GraphChangePort } from '../../graphChange/GraphChangePort';
import type { JobChangeHintSuppressionWriterLike } from '../../../../repositories/JobChangeHintSuppressionRepository.types';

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

/**
 * Story 56.3 — applies a confirmed `employment_conflict` suggestion: creates the
 * extracted historical `works_at` the user chose over the graph's existing
 * value. Same shape as {@link FieldConflictApplier}; kept distinct so the
 * routing/guards read clearly. `undefined` when unwired → approving such a
 * suggestion throws (leaving it `pending`, data-safe).
 */
export type EmploymentConflictApplier = (
  payload: Record<string, unknown>
) => Promise<{ success: boolean; error?: string }>;

/**
 * Story 59.3 — applies a confirmed LinkedIn-DMA job-change suggestion
 * (standalone `linkedin_dma_job_change`, or a 55.6 hint the diff coalesced
 * evidence into) through the diff/apply engine. Same shape as
 * {@link FieldConflictApplier}; kept as its own alias so the routing/guards
 * read clearly. `undefined` when unwired → approving such a suggestion
 * throws (leaving it `pending`, data-safe).
 */
export type LinkedInDmaJobChangeApplier = (
  payload: Record<string, unknown>
) => Promise<{ success: boolean; error?: string }>;

export interface SuggestionApprovalDependencies {
  entityService: {
    createEntity(
      type: string,
      properties: Record<string, unknown>
    ): Promise<ServiceResult<Entity>>;
    /** Story 77.6 — attribute the row to an agent actor (`created_by`). */
    createEntity(options: {
      type: string;
      data: Record<string, unknown>;
      userId?: string;
    }): Promise<ServiceResult<Entity>>;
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
  /**
   * Story 56.3 — applies a confirmed `employment_conflict` suggestion (creates
   * the extracted historical works_at). `undefined` when unwired (tests /
   * unrelated flows) — approving such a suggestion throws, leaving it pending.
   */
  employmentConflictApplier?: EmploymentConflictApplier;
  /**
   * Story 59.3 — applies a confirmed LinkedIn-DMA job-change suggestion
   * (works_at rotation + provenance via the shared diff/apply engine).
   * `undefined` when unwired (tests / unrelated flows) — approving such a
   * suggestion throws, leaving it pending.
   */
  linkedInDmaJobChangeApplier?: LinkedInDmaJobChangeApplier;
  /**
   * AD-28 (Story 80.3) — outward channel for committed changes. The
   * service's suggestion repository announces every suggestion write
   * (`entity_type: 'suggestion'`), and a confirmed conflict approval
   * announces the contact it rotated. Omitted → the no-op port.
   */
  graphChangePort?: GraphChangePort;
  /**
   * Story 55.6 — writes a permanent `(contact_id, sender_domain)` suppression
   * when a `job_change` hint is dismissed, so the same mismatch never
   * re-surfaces. `undefined` when unwired (tests / non-electron callers) → the
   * dismiss still succeeds, just without persisting a suppression.
   */
  jobChangeHintSuppressionRepo?: JobChangeHintSuppressionWriterLike;
}
