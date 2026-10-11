// SPDX-License-Identifier: EUPL-1.2
/**
 * Apple sync health snapshot, extracted from AppleContactsSyncService so the
 * service stays under its 500-line budget (same delegation pattern the file
 * already uses for write-back and performance).
 */

import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import { logger } from '../../../utils/logger';

export interface AppleSyncHealth {
  last_sync: string | null;
  token_state: 'present' | 'resync-pending';
  pending_conflicts: number;
  quarantined_count: number;
}

export interface AppleSyncHealthDeps {
  // Sync or async: both are awaited, so a synchronous store needs no wrapper.
  loadToken: () => unknown;
  loadLastSyncCompletedAt: () => string | null | Promise<string | null>;
  countOpenConflicts: () => number;
  countQuarantined: () => number;
}

/**
 * Compose the Apple sync health snapshot. Dependency-injected (four thin
 * readers) so it is unit-testable without a token store, conflict repo or
 * sync-status repo.
 */
export async function getAppleSyncHealth(
  deps: AppleSyncHealthDeps
): Promise<ServiceResult<AppleSyncHealth>> {
  try {
    const token = await deps.loadToken();
    const lastSync = await deps.loadLastSyncCompletedAt();
    return {
      success: true,
      data: {
        last_sync: lastSync,
        token_state: token ? 'present' : 'resync-pending',
        pending_conflicts: deps.countOpenConflicts(),
        // Story 53.7 Task 5.4: poison-item quarantine count (AC5) — degrades
        // to 0 pre-migration (SyncStatusRepository's own guard).
        quarantined_count: deps.countQuarantined(),
      },
    };
  } catch (error) {
    logger.error('Failed to compute Apple sync health', {
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
