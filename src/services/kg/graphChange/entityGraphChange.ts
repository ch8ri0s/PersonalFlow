// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity-level graph-change emission shared by the entity and relationship
 * facades (AD-28; Story 80.2).
 *
 * Groups entities by type so one write that touches several types emits one
 * change per type, and applies the announcement policy: system and
 * configuration entity types are never announced. No renderer view listens
 * to them, and settings / audit / consent writes would otherwise broadcast on
 * every save. Every other type — including types added later — is announced.
 */
import type { GraphChangeOperation, GraphChangePort } from './GraphChangePort';

/** Entity types whose writes are not announced through the port. */
export const GRAPH_CHANGE_SILENT_ENTITY_TYPES: ReadonlySet<string> = new Set([
  'Setting',
  'Preference',
  'Consent',
  'Integration',
  'SyncState',
  'SyncConfig',
  'AuditLog',
  'UserSession',
]);

export interface ChangedEntityRef {
  id: string;
  type: string;
}

/**
 * Emit `operation` for `entities`, one change per announced type, ids in
 * first-seen order without duplicates. Entities without an id or a type, and
 * silent types, are skipped; nothing is emitted when nothing is left.
 */
export function emitEntityChanges(
  port: GraphChangePort,
  operation: GraphChangeOperation,
  entities: readonly ChangedEntityRef[]
): void {
  const idsByType = new Map<string, Set<string>>();
  for (const { id, type } of entities) {
    if (!id || !type || GRAPH_CHANGE_SILENT_ENTITY_TYPES.has(type)) continue;
    let ids = idsByType.get(type);
    if (!ids) {
      ids = new Set();
      idsByType.set(type, ids);
    }
    ids.add(id);
  }
  for (const [entity_type, ids] of idsByType) {
    port.emit({ entity_type, operation, entity_ids: [...ids] });
  }
}
