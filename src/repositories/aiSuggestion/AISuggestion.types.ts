// SPDX-License-Identifier: EUPL-1.2
/**
 * Public types for the AI suggestion repository facade.
 *
 * Phase 2.8 split — extracted verbatim from the monolithic
 * `AISuggestionRepository.ts`. The legacy class file re-exports every
 * symbol below so existing import sites continue to resolve unchanged.
 */

/**
 * Suggestion types that can be extracted by AI
 */
export type SuggestionType =
  | 'contact'
  | 'company'
  | 'relationship'
  | 'email'
  | 'phone';

/**
 * Status of a suggestion in the approval workflow
 */
export type SuggestionStatus =
  | 'pending'
  | 'approved'
  | 'dismissed'
  | 'deferred'
  | 'archived';

/**
 * Audit action types
 */
export type AuditAction =
  | 'created'
  | 'approved'
  | 'dismissed'
  | 'deferred'
  | 'archived'
  | 'entity_created';

/**
 * Database row representation (snake_case)
 */
export interface AISuggestionRow {
  id: string;
  suggestion_type: SuggestionType;
  payload: string; // JSON string
  confidence: number;
  status: SuggestionStatus;
  source_context: string | null;
  parent_operation_id: string | null;
  reviewed_at: string | null;
  reviewed_by: string | null;
  archived_at: string | null;
  archive_reason: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * AI Suggestion entity with parsed payload
 */
export interface AISuggestion {
  id: string;
  suggestionType: SuggestionType;
  payload: Record<string, unknown>;
  confidence: number;
  status: SuggestionStatus;
  sourceContext?: string;
  parentOperationId?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  archivedAt?: string;
  archiveReason?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Audit log entry
 */
export interface AISuggestionAudit {
  id: string;
  suggestionId: string;
  action: AuditAction;
  userId?: string;
  entityId?: string;
  originalPayload?: Record<string, unknown>;
  createdAt: string;
}

/**
 * Create suggestion input
 */
export interface CreateSuggestionInput {
  suggestionType: SuggestionType;
  payload: Record<string, unknown>;
  confidence: number;
  sourceContext?: string;
  parentOperationId?: string;
}

/**
 * Query options for listing suggestions
 */
export interface SuggestionQueryOptions {
  status?: SuggestionStatus | SuggestionStatus[];
  suggestionType?: SuggestionType | SuggestionType[];
  sourceContext?: string;
  minConfidence?: number;
  maxConfidence?: number;
  limit?: number;
  offset?: number;
  orderBy?: 'confidence' | 'created_at' | 'updated_at';
  orderDirection?: 'ASC' | 'DESC';
}
