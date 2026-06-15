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
import type { ServiceResult } from '../../../../types/services';
import type { StructuralRelationService } from '../../relationship/StructuralRelationService';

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
  /** Story 48.2: wire tier:'structural' relations on Gmail contact approval. */
  structuralRelationService?: StructuralRelationService;
}
