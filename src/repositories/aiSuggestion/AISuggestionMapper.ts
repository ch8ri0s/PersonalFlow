// SPDX-License-Identifier: EUPL-1.2
/**
 * Pure-function mapper helpers for AI suggestion rows.
 *
 * Phase 2.8 CPD remediation — `toEntity` and `safeParseJson` were
 * duplicated across three sub-repos and the facade. Extracted here so
 * every consumer (CRUD, Query, Audit, Facade) imports a single
 * implementation. The facade keeps a 1-line `toEntity` forwarder
 * because `SuggestionApprovalService` reaches into it via bracket
 * notation (`repo['toEntity'](row)`).
 */

import { logger } from '../../utils/logger';
import type { AISuggestion, AISuggestionRow } from './AISuggestion.types';

/**
 * Convert database row to entity (snake_case → camelCase, JSON parse).
 */
export function aiSuggestionRowToEntity(row: AISuggestionRow): AISuggestion {
  return {
    id: row.id,
    suggestionType: row.suggestion_type,
    payload: safeParseSuggestionJson(row.payload, row.id) ?? {},
    confidence: row.confidence,
    status: row.status,
    sourceContext: row.source_context ?? undefined,
    parentOperationId: row.parent_operation_id ?? undefined,
    reviewedAt: row.reviewed_at ?? undefined,
    reviewedBy: row.reviewed_by ?? undefined,
    archivedAt: row.archived_at ?? undefined,
    archiveReason: row.archive_reason ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Defensive JSON parse — returns undefined and logs a warning when the
 * stored payload is malformed. Used by `aiSuggestionRowToEntity` (row
 * payloads) and by `AISuggestionAuditRepository.getAuditHistory`
 * (audit-row `original_payload`).
 */
export function safeParseSuggestionJson(
  json: string,
  contextId: string
): Record<string, unknown> | undefined {
  try {
    return JSON.parse(json);
  } catch {
    logger.warn('Failed to parse audit original_payload', { contextId });
    return undefined;
  }
}
