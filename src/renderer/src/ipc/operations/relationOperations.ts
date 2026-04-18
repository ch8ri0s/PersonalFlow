// SPDX-License-Identifier: EUPL-1.2
/**
 * Relation IPC Operations
 *
 * Type definitions for relation-level IPC operations.
 * These map to the `kg:relation:*` IPC channels.
 */

import type { ServiceResult } from '../createIPCClient';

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
}
