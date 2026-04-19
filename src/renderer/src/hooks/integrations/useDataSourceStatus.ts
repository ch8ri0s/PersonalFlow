// SPDX-License-Identifier: EUPL-1.2
/**
 * useDataSourceStatus - Generic data source status hook
 * Story 5.10 Task 3.2: Provides scan status polling for any data source.
 */

import { useState, useCallback } from 'react';
import type { DataSourceScanProgress } from './useDataSourceScan';

export interface UseDataSourceStatusReturn {
  status: DataSourceScanProgress | null;
  loading: boolean;
  error: string | null;
  fetchStatus: () => Promise<void>;
}

function transformStatus(raw: Record<string, unknown>): DataSourceScanProgress {
  return {
    status: (raw.status as DataSourceScanProgress['status']) || 'idle',
    totalEmails: (raw.total_emails as number) || 0,
    scannedEmails: (raw.scanned_emails as number) || 0,
    discoveredContacts: (raw.discovered_contacts as number) || 0,
    duplicatesSkipped: (raw.duplicates_skipped as number) || 0,
    startedAt: (raw.started_at as string) || '',
    estimatedRemainingSeconds: raw.estimated_remaining_seconds as
      | number
      | undefined,
    errorMessage: raw.error_message as string | undefined,
    scanRatePerMinute: raw.scan_rate_per_minute as number | undefined,
    rateLimited: raw.rate_limited as boolean | undefined,
    rateLimitRetryInSeconds: raw.rate_limit_retry_in_seconds as
      | number
      | undefined,
  };
}

export function useDataSourceStatus(
  sourceId: string
): UseDataSourceStatusReturn {
  const [status, setStatus] = useState<DataSourceScanProgress | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg.invoke(
        `datasource:${sourceId}:scan:status`,
        {}
      );
      if (result.success && result.data) {
        setStatus(transformStatus(result.data as Record<string, unknown>));
      } else {
        setError(result.error || 'Failed to fetch status');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }, [sourceId]);

  return { status, loading, error, fetchStatus };
}
