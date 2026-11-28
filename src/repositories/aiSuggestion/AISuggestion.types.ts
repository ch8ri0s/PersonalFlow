// SPDX-License-Identifier: EUPL-1.2
/**
 * Public types for the AI suggestion repository facade.
 *
 * Phase 2.8 split — extracted verbatim from the monolithic
 * `AISuggestionRepository.ts`. The legacy class file re-exports every
 * symbol below so existing import sites continue to resolve unchanged.
 */

/**
 * Every value the `ai_suggestions.suggestion_type` CHECK accepts (mirrors
 * migration 20261125000000). Accepting a value is not the same as being able
 * to approve it: approval resolves a row to a `SuggestionKind`
 * (`services/kg/workflows/suggestionApproval/suggestionKinds.ts`) and throws
 * for any row with no applier.
 */
export type SuggestionType =
  | 'contact'
  | 'company'
  | 'relationship'
  | 'email'
  | 'phone'
  // Story 55.6 — a "possible job change — verify on LinkedIn" hint emitted
  // when an inbound corporate sender domain contradicts the recorded employer.
  | 'job_change'
  // Agent kinds (AD-23). Their appliers arrive with 77.4 / 77.5 / 78.1.
  | 'new_contact'
  | 'update_contact'
  | 'new_relation'
  | 'add_observation'
  | 'end_relation'
  | 'interaction'
  // Accepted by the CHECK since 20260218100000; no producer, no applier.
  | 'merge_duplicate'
  | 'enrich_data';

/**
 * Status of a suggestion in the approval workflow
 */
export type SuggestionStatus =
  'pending' | 'approved' | 'dismissed' | 'deferred' | 'archived';

/**
 * Audit action types
 */
export type AuditAction =
  | 'created'
  | 'approved'
  | 'dismissed'
  | 'deferred'
  | 'archived'
  | 'entity_created'
  // Story 77.6 — an approval changed / hard-deleted an existing row;
  // `before_json` holds `{ table, row }` as it was.
  | 'entity_updated'
  | 'entity_deleted';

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
  /** Story 77.6 — the row as it was before an approval changed it. */
  beforeJson?: Record<string, unknown>;
  createdAt: string;
}

/**
 * Story 77.6 — one row an approval created, changed or deleted, recorded on
 * its own audit row. `before_json` is `{ table, row }` (the row as it was) for
 * a change or delete, and null for a created row.
 */
export interface ApprovalAuditRowInput {
  suggestion_id: string;
  action: 'entity_created' | 'entity_updated' | 'entity_deleted';
  user_id: string;
  entity_id: string;
  before_json: Record<string, unknown> | null;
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
  /**
   * Story 77.1: only rows whose `source_context` starts with this prefix
   * (case-sensitive), e.g. `agent:` for the Inbox's From agents filter.
   */
  sourceContextPrefix?: string;
  /**
   * Filter to suggestions whose JSON `payload` carries `entity_id` equal
   * to this value. `ai_suggestions` has no `entity_id` column — the id
   * lives inside the payload blob — so the filter is pushed down via
   * `json_extract(payload, '$.entity_id')` rather than post-filtering in
   * JS. Story 50.6 conflict-idempotency: scope the scan to one contact so
   * a target's conflict is still found beyond the `LIMIT` when many other
   * contacts have queued suggestions.
   */
  entityId?: string;
  /**
   * Story 77.3: only rows whose `payload.email`, lower-cased, equals this
   * (already lower-cased) address, pushed into SQL like `entityId`.
   */
  payloadEmail?: string;
  /**
   * Story 77.3: only rows created at or after this ISO instant (the
   * `created_at` column holds `toISOString()` values, so a string compare
   * orders them).
   */
  createdSince?: string;
  minConfidence?: number;
  maxConfidence?: number;
  limit?: number;
  offset?: number;
  orderBy?: 'confidence' | 'created_at' | 'updated_at';
  orderDirection?: 'ASC' | 'DESC';
}

/**
 * Story 77.1: the pending cap a capped create checks, per
 * `(sourceContext, payload.provenance.session_id)`.
 */
export interface PendingCap {
  sourceContext: string;
  sessionId: string;
  limit: number;
}

/**
 * DW-335 — what replaces `ai_suggestions.payload` once the contact the
 * suggestion was about is deleted. Valid JSON (the mapper parses it, and
 * `json_extract(payload, …)` filters raise on invalid JSON) with none of the
 * fields readers look for, so every reader falls back to its "unknown" label.
 */
export const REDACTED_SUGGESTION_PAYLOAD = '{"redacted":true}';

/** DW-335 — rows changed by one `redactContact` call. */
export interface SuggestionRedactionCounts {
  audit_rows: number;
  suggestions: number;
  /** The suggestions whose payload this call redacted (announced as updated). */
  suggestion_ids: string[];
}
