// SPDX-License-Identifier: EUPL-1.2
/**
 * Pure helpers for chat message persistence and restore (P-21, P-35,
 * P-36). Extracted from `useChatMessages.ts` so the rehydration logic
 * can be unit-tested without mounting the full hook.
 */

import type { StoredChatMessage } from '../../../ipc/chatClient';
import type { ChatMessageData } from './chatMessageBuilders';

/** Session-context entry. Mirrors the shape in useChatMessages. */
export interface ConfirmedEntity {
  entityId: string;
  entityType: string;
  entityName: string;
}

/**
 * Narrow union matching the backend `message.type` enum / DB CHECK
 * constraint. The renderer has extra meta-types (currently only
 * `query-result`) that don't map to a preview card surface — those
 * collapse to `'assistant'` on persist so the enum stays narrow.
 */
export type PersistableMessageType =
  | 'user'
  | 'assistant'
  | 'preview-card'
  | 'batch-preview-card'
  | 'enrichment-preview-card';

/**
 * Human-readable summary for a persisted `query-result` message.
 *
 * Epic 38 close-out: query-result messages collapse to `'assistant'`
 * on persist (the DB enum has no query-result type). Previously the
 * raw `queryResultData` JSON was stored as content, so a restored
 * session showed `{"results":[...],"total":N}` as a chat bubble.
 * Entity names are language-neutral, so no i18n at persist time.
 */
export function summarizeQueryResultForPersistence(data: {
  results: Array<{ name?: string }>;
  total?: number;
}): string {
  const names = data.results
    .map((r) => r.name)
    .filter((n): n is string => Boolean(n));
  if (names.length === 0) return `(${data.total ?? 0})`;
  return names.join(', ');
}

export function toPersistableType(type: string): PersistableMessageType {
  if (
    type === 'user' ||
    type === 'assistant' ||
    type === 'preview-card' ||
    type === 'batch-preview-card' ||
    type === 'enrichment-preview-card'
  ) {
    return type;
  }
  return 'assistant';
}

/** Add `value` to `set` when it is a truthy string. Keeps call sites
 *  readable and avoids duplicating the type narrow + truthy check. */
function addIfString(set: Set<string>, value: unknown): void {
  if (typeof value === 'string' && value) set.add(value);
}

function collectPreviewIds(
  ids: Set<string>,
  preview: Record<string, unknown> | undefined
): void {
  if (!preview) return;
  addIfString(ids, preview.suggestedEntityId);
  addIfString(ids, preview.existingEntityId);
}

function collectBatchIds(
  ids: Set<string>,
  batch: Record<string, unknown> | undefined
): void {
  const contacts = batch?.contacts as
    | Array<Record<string, unknown>>
    | undefined;
  if (!contacts) return;
  for (const c of contacts) {
    addIfString(ids, c.suggestedEntityId);
    addIfString(ids, c.existingEntityId);
  }
}

function collectEnrichIds(
  ids: Set<string>,
  enrich: Record<string, unknown> | undefined
): void {
  if (!enrich) return;
  addIfString(ids, enrich.targetEntityId);
  const relations = enrich.relations as
    | Array<Record<string, unknown>>
    | undefined;
  if (!relations) return;
  for (const r of relations) addIfString(ids, r.targetEntityId);
}

/**
 * Collect entity ids referenced by a rich preview/batch/enrichment
 * message so they can be persisted alongside the row (P-21). The
 * renderer uses these on session restore to rebuild pronoun
 * resolution context.
 */
export function extractReferencedEntityIds(
  msg: ChatMessageData
): string[] | undefined {
  const ids = new Set<string>();
  collectPreviewIds(
    ids,
    msg.previewData as Record<string, unknown> | undefined
  );
  collectBatchIds(
    ids,
    msg.batchPreviewData as Record<string, unknown> | undefined
  );
  collectEnrichIds(
    ids,
    msg.enrichmentPreviewData as Record<string, unknown> | undefined
  );
  return ids.size > 0 ? Array.from(ids) : undefined;
}

/**
 * Parse a stored `content` string back into its original runtime
 * shape (P-36). Preview/batch/enrichment messages were serialized
 * to JSON on save; plain user/assistant messages stay literal.
 * Returns null when the content can't be rehydrated (corrupt JSON,
 * unknown type) — callers drop those rather than render JSON blobs.
 */
export function rehydrateStoredMessage(
  stored: StoredChatMessage
): ChatMessageData | null {
  // Fix for Invalid Date: the wire is `created_at` (snake_case).
  // Accept the legacy camelCase key too for backward compat with any
  // rows written before StoredChatMessage was corrected.
  const rawCreated =
    stored.created_at ??
    (stored as unknown as { createdAt?: string }).createdAt;
  const timestamp = rawCreated ? new Date(rawCreated) : new Date();
  switch (stored.type) {
    case 'user':
    case 'assistant':
      return {
        id: stored.id,
        type: stored.type,
        content: stored.content,
        timestamp,
      };
    case 'preview-card':
      return rehydrateJsonMessage(
        stored,
        'preview-card',
        'previewData',
        timestamp
      );
    case 'batch-preview-card':
      return rehydrateJsonMessage(
        stored,
        'batch-preview-card',
        'batchPreviewData',
        timestamp
      );
    case 'enrichment-preview-card':
      return rehydrateJsonMessage(
        stored,
        'enrichment-preview-card',
        'enrichmentPreviewData',
        timestamp
      );
    default:
      return null;
  }
}

function rehydrateJsonMessage(
  stored: StoredChatMessage,
  type: ChatMessageData['type'],
  dataField: 'previewData' | 'batchPreviewData' | 'enrichmentPreviewData',
  timestamp: Date
): ChatMessageData | null {
  try {
    const parsed = JSON.parse(stored.content);
    return {
      id: stored.id,
      type,
      content: '',
      timestamp,
      [dataField]: parsed,
    } as ChatMessageData;
  } catch {
    return null;
  }
}

/**
 * Aggregate entity ids referenced across all restored messages so
 * pronoun-resolution context is reconstructed as if the original
 * conversation had just happened (P-21). Iterates in chronological
 * order so "most recent" stays most recent.
 */
export function collectConfirmedEntitiesFromHistory(
  history: StoredChatMessage[]
): ConfirmedEntity[] {
  const result: ConfirmedEntity[] = [];
  const seen = new Set<string>();
  for (const msg of history) {
    const ids =
      msg.confirmed_entity_ids ??
      (msg as unknown as { confirmedEntityIds?: string[] }).confirmedEntityIds;
    if (!ids) continue;
    for (const entityId of ids) {
      if (seen.has(entityId)) continue;
      seen.add(entityId);
      result.push({
        entityId,
        entityType: 'Contact',
        entityName: '',
      });
    }
  }
  return result;
}
