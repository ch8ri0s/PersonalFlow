// SPDX-License-Identifier: EUPL-1.2
/**
 * Company duplicate scan transport for `useCompanyIntelligence`.
 *
 * Lives beside the hook (which sits at the file/function size ratchet) so the
 * hook only owns state transitions while this module owns the IPC round
 * trips and the PERF-02 cancel semantics.
 */

import { logger } from '../../utils/logger';
import { duplicateDirectClient } from '../../ipc/clients';
import type { DuplicateGroup } from '../../../../contracts/dedup/duplicate-detection.contract';

export type CompanyDuplicateScanOutcome =
  | { status: 'ok'; groups: DuplicateGroup[] }
  /** PERF-02: the user aborted the scan — an outcome, not a fault. */
  | { status: 'cancelled' }
  | { status: 'error'; error: string };

/**
 * Run the find-all pipeline for companies, then re-read persisted groups so
 * preserved ones survive a run that found nothing new.
 */
export async function runCompanyDuplicateScan(): Promise<CompanyDuplicateScanOutcome> {
  try {
    const response: any = await duplicateDirectClient.findAll({
      entityType: 'Company',
    });

    if (response.success && response.data) {
      const groupsResponse: any = await duplicateDirectClient.getGroups({
        filters: { entity_type: 'Company', status: 'pending' },
        pagination: { limit: 50, offset: 0 },
        include_members: true,
      });
      const groups =
        groupsResponse.success && groupsResponse.data
          ? groupsResponse.data.groups || []
          : response.data.duplicate_groups || [];
      return { status: 'ok', groups };
    }
    if (response.code === 'CANCELLED') {
      logger.info('Company duplicate scan cancelled by user');
      return { status: 'cancelled' };
    }
    return {
      status: 'error',
      error: response.error || 'Failed to scan for duplicates',
    };
  } catch (error) {
    logger.error('Error scanning for company duplicates:', { error });
    return {
      status: 'error',
      error:
        error instanceof Error
          ? error.message
          : 'Failed to scan for duplicates',
    };
  }
}

/**
 * PERF-02 — abort the in-flight find-all. A failed cancel leaves the scan
 * running, which the busy indicator already communicates, so transport
 * errors are logged rather than surfaced.
 */
export async function requestCompanyDuplicateScanCancel(): Promise<void> {
  try {
    await duplicateDirectClient.cancelScan();
  } catch (err) {
    logger.warn('Failed to cancel company duplicate scan:', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
