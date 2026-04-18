// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity IPC Operations
 *
 * Type definitions for entity-level IPC operations.
 * These map to the `entity:*` IPC channels.
 */

import type { ServiceResult } from '../createIPCClient';

/**
 * Entity operations available through IPC.
 * Channel pattern: entity:${methodName}
 */
export interface EntityOperations {
  /**
   * Update a note's content
   * Channel: entity:updateNote
   */
  updateNote: (params: {
    noteId: string;
    content: string;
    title?: string;
    format?: string;
  }) => Promise<ServiceResult<void>>;
}
