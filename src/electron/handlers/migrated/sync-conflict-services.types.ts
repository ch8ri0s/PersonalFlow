// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the sync-conflict IPC handler factory
 * functions (Story 53.2, Task 6).
 */
import type { SyncConflictRepository } from '../../../services/kg/sync/SyncConflictRepository';
import type { ConflictResolutionService } from '../../../services/kg/sync/ConflictResolutionService';

export interface SyncConflictHandlerServices {
  syncConflictRepository?: SyncConflictRepository | null;
  conflictResolutionService?: ConflictResolutionService | null;
}
