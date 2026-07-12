// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 50.5 — dependency-injection + payload types for LinkedIn
 * capture reconciliation.
 *
 * Extracted to a leaf module (same pattern as `linkedinTabDiffDeps.ts`)
 * so `linkedinCaptureReconcile.ts` and
 * `linkedinCaptureReconcileConflicts.ts` can share these shapes without
 * importing each other's implementation — that would form an import
 * cycle since the reconcile orchestrator calls into the conflicts
 * module and vice versa is never needed, but both need the same types.
 */

import type { ApplyDiffDeps } from './linkedinTabDiffDeps';
import type {
  AISuggestion,
  CreateSuggestionInput,
  SuggestionQueryOptions,
} from '../../repositories/AISuggestionRepository';

/**
 * Subset of a LinkedIn capture body relevant to reconciliation. The
 * full capture (see `contactDataSchema` in
 * `src/plugins/linkedin/server/linkedinApiHandlers.ts`) carries more
 * fields (emails, phones, notes, tags, ...) — those stay on the
 * residual `updateContact` call and never reach this module.
 */
export interface CaptureContactData {
  first_name?: string;
  last_name?: string;
  company?: string;
  job_title?: string;
  location?: string;
  linkedin_url?: string;
  [key: string]: unknown;
}

/**
 * Narrow `AISuggestionRepository` surface needed for Review Inbox
 * conflict queueing + the idempotency scan that prevents re-queueing
 * the same conflict on every capture retry.
 */
export interface SuggestionQueueLike {
  create(input: CreateSuggestionInput): Promise<unknown>;
  findWithOptions(options: SuggestionQueryOptions): Promise<AISuggestion[]>;
}

export interface ReconcileCaptureDeps extends ApplyDiffDeps {
  suggestionQueue: SuggestionQueueLike;
}

export interface ReconcileCaptureResult {
  /** Fields auto-applied through the diff/apply engine this call. */
  appliedFields: string[];
  /** Fields that disagreed with an already-stored value and were queued instead. */
  conflictFields: string[];
  /** Count of NEW Review Inbox suggestions created (excludes already-queued matches). */
  queuedConflicts: number;
  /**
   * Story 50.6 patch — Branch-A provenance observations are written AFTER
   * the apply transaction commits (so a provenance-write failure never rolls
   * back an already-valid data apply). If any of those post-commit writes
   * throws, the field name lands here so the caller can surface that the
   * apply succeeded but its audit observation is missing. Empty on the happy
   * path.
   */
  provenanceIncompleteFields: string[];
}

/**
 * Payload shape queued to the Review Inbox (`ai_suggestions`,
 * `suggestion_type: 'contact'`) for a capture field that disagreed with
 * an already-stored value. `SuggestionWorkflowService.executeApproval`
 * recognises `kind: 'linkedin_field_conflict'` and routes approval
 * through `applyConfirmedConflict` instead of the generic
 * create-entity path.
 */
export interface LinkedInFieldConflictPayload {
  kind: 'linkedin_field_conflict';
  entity_id: string;
  field: 'company' | 'job_title' | 'location';
  prior_value: string | null;
  new_value: string;
  source: string;
  timestamp: string;
  first_name?: string;
  last_name?: string;
}
