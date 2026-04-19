// SPDX-License-Identifier: EUPL-1.2
/**
 * Relation IPC Operations
 *
 * Type definitions for relation-level IPC operations.
 * These map to the `kg:relation:*` IPC channels.
 */

import type { ServiceResult } from '../createIPCClient';

/**
 * Shape of a relation row returned by kg:relation:query.
 * Fields mirror the SQL columns (snake_case) — this is the transport layer.
 */
export interface RelationQueryRow {
  id?: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
  properties?: Record<string, unknown>;
}

/**
 * Relation operations available through IPC.
 * Channel pattern: kg:relation:${methodName}
 */
export interface RelationOperations {
  /**
   * Traverse relations from a given entity
   * Channel: kg:relation:traverse
   */
  traverse: (params: {
    entityId: string;
    depth?: number;
    relation_type?: string;
    direction?: 'incoming' | 'outgoing' | 'both';
  }) => Promise<ServiceResult<unknown[]>>;

  /**
   * Query relations by filter (from_entity_id, to_entity_id, relation_type).
   * Channel: kg:relation:query
   */
  query: (params: {
    from_entity_id?: string;
    to_entity_id?: string;
    relation_type?: string;
    limit?: number;
  }) => Promise<ServiceResult<RelationQueryRow[]>>;
}
