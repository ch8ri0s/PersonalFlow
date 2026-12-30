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
import type { PersonDuplicateRefusal } from '../../validation/RelationshipValidator.types';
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
  /**
   * Story 95.7: a `new_relation` accepted while its fact was already
   * recorded — the stored relation. Approved, and no relation was written.
   */
  duplicate?: PersonDuplicateRefusal;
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

/**
 * Story 77.2 — the search reads an approval needs to find an existing
 * company before it creates one (`CompanyExtractionService.matchCompanyInKG`:
 * by domain, then by name).
 */
export interface CompanyLookupSearch {
  findCompanyByDomain(domain: string): Promise<ServiceResult<Entity[]>>;
  fullTextSearch(
    query: string,
    entityTypes?: string[]
  ): Promise<ServiceResult<Array<{ entity: Entity }>>>;
}

/** Story 77.2 — the proposed fields a user chose to merge, as values. */
export interface ProposalMergeValues {
  first_name?: string | null;
  last_name?: string | null;
  /** Added as an extra email, never replacing one. */
  email?: string;
  company?: string;
  /** The proposal's company domain, to match an existing company first. */
  company_domain?: string;
  /** The proposal's already-matched company, when it carries one. */
  company_id?: string;
}

/** Why a merge into an existing contact was refused with nothing written. */
export type ProposalMergeRefusal =
  | 'NOT_PENDING_CONTACT'
  | 'NOT_FLAGGED_TARGET'
  | 'TARGET_NOT_FOUND'
  | 'NO_FIELDS'
  | 'EMAIL_OWNED_BY_OTHER';

/**
 * Story 77.2 — applies the chosen proposed fields onto an existing contact:
 * name / company through the shared `applyProfileDiff` engine (provenance
 * stamped), the email through the email-ownership path. Injected the same
 * way as {@link FieldConflictApplier}. A refusal returns `code` and must
 * have written nothing; any other failure is thrown or returned without a
 * code, and the merge rolls back.
 */
export type ProposalMergeApplier = (input: {
  target_entity_id: string;
  values: ProposalMergeValues;
  /** `agent:<host_id>` for an agent proposal, otherwise the reviewer. */
  actor: string;
}) => Promise<{
  success: boolean;
  error?: string;
  code?: ProposalMergeRefusal;
}>;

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
   * Story 77.2 — "Merge into existing" on a flagged contact proposal.
   * `undefined` when unwired → the merge is refused, nothing changes.
   */
  proposalMergeApplier?: ProposalMergeApplier;
  /**
   * Story 77.2 — company lookup before approval creates one. `undefined` →
   * an unmatched company is created as before.
   */
  companySearch?: CompanyLookupSearch;
  /**
   * Story 77.4 — who owns an address now, so approving an add-contact
   * proposal re-checks every email: owned by another live contact → the
   * approval is refused (stays pending); an orphan `Email` entity is reused.
   * `undefined` → approving a proposal that lists `emails` throws.
   */
  emailOwnership?: {
    /** The contact a current `has_email` links to `address`, or null. */
    resolveContactIdByEmail(address: string): Promise<string | null>;
    findByEmail(address: string): Promise<ServiceResult<Entity[]>>;
  };
  /**
   * Story 77.4 — normalises an approved contact proposal's `tags` into Tag
   * entities and `tagged_with` relations (`TagNormalizationService`).
   * `undefined` → approving a proposal that carries tags throws, leaving it
   * pending.
   */
  tagNormalizer?: {
    normalizeEntityTags(entityId: string, userId?: string): Promise<unknown>;
  };
  /**
   * Story 77.4 — writes an approved contact proposal's note (the contact
   * workflow's `addNote`). `undefined` → approving a proposal that carries a
   * note throws, leaving it pending.
   */
  noteWriter?: {
    addNote(params: {
      contactId: string;
      content: string;
      title?: string;
      format?: 'plain' | 'markdown';
      userId?: string;
    }): Promise<ServiceResult<Entity>>;
  };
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
