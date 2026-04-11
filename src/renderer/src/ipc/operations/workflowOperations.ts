// SPDX-License-Identifier: EUPL-1.2
/**
 * Workflow IPC Operations
 *
 * Type definitions for workflow-level IPC operations.
 * These map to the `kg:workflow:*` IPC channels.
 */

import type { ServiceResult } from '../createIPCClient';

/**
 * Workflow operations available through IPC.
 * Channel pattern: kg:workflow:${methodName}
 */
export interface WorkflowOperations {
  /**
   * Merge duplicate entities
   * Channel: kg:workflow:mergeEntities
   */
  mergeEntities: (params: {
    primaryEntityId: string;
    duplicateEntityIds: string[];
  }) => Promise<ServiceResult<unknown>>;
}
