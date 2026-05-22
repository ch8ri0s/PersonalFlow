// SPDX-License-Identifier: EUPL-1.2
/**
 * Typed IPC response shapes for chat flows (P-51).
 *
 * The underlying IPC contracts return `ServiceResult<unknown>` so the
 * renderer previously reached into `result.data as any` / `result as
 * Record<string, any>` everywhere. This file centralises the shapes
 * the hooks actually depend on so call sites get compile-time safety
 * against drift, and the IG-1 `redirect_to` field gets a single
 * authoritative definition.
 *
 * These are *renderer views* of the backend result payload — they
 * describe the subset the UI reads, not the full domain model.
 */

// ServiceResult<T> is the global IPC envelope declared in window.d.ts.
// We don't import it here — the consumers already receive `ServiceResult`
// from chatClient / window.kg and the helpers below narrow by asserting
// field shape, so any declaration reachable in scope works.
type ServiceResult<T = unknown> = {
  success: boolean;
  data?: T;
  error?: string;
};

/** Intent redirect returned by the backend-authoritative classifier. */
export interface IntentRedirect {
  redirect_to?: 'query' | 'write';
  error_code?: string;
}

/**
 * Narrow a ServiceResult to the redirect shape. Safe to call on any
 * result — returns an empty object when the field isn't present.
 */
export function readIntentRedirect<T>(
  result: ServiceResult<T>
): IntentRedirect {
  return result as ServiceResult<T> & IntentRedirect;
}

/** Single entity reference returned by confirm-suggestion. */
export interface ConfirmedEntityPayload {
  id: string;
  type?: string;
  name?: string;
}

export interface ConfirmSuggestionData {
  entity?: ConfirmedEntityPayload;
}

/** Single item result inside a batch confirm payload. */
export interface BatchItemResultPayload {
  suggestion_id: string;
  action: string;
  success: boolean;
  entity_id?: string;
  error?: string;
}

export interface ConfirmBatchData {
  items?: BatchItemResultPayload[];
  note_path?: string;
  tags_applied?: number;
}

/** Query-result payload returned by kg:chat:query. */
export interface QueryResultItemPayload {
  entity_id?: string;
  entityId?: string;
  name?: string;
  entity_type?: string;
  entityType?: string;
  score?: number;
}

export interface QueryResultsData {
  results?: QueryResultItemPayload[];
  total?: number;
}

/** Preview data returned by kg:chat:extract (single-contact + batch share shape). */
export interface ExtractResultData {
  action?: string;
  contacts?: unknown[];
  tags?: unknown[];
  event_title?: string;
  [key: string]: unknown;
}

/** Enrichment proposal payload returned by kg:chat:enrich. */
export interface EnrichResultData {
  updates?: unknown[];
  relations?: unknown[];
  [key: string]: unknown;
}
