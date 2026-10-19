// SPDX-License-Identifier: EUPL-1.2
/**
 * useDataSourceScan - Generic data source scan hook
 * Story 5.10 Task 3.1: Provides scan state and actions for any data source.
 *
 * Handles progress tracking, cancellation, refresh, and suggestion creation
 * via generic `datasource:${sourceId}:*` IPC channels.
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  createDatasourceClient,
  createDatasourceEvents,
} from '../../ipc/clients';

export interface DataSourceScanProgress {
  status: 'idle' | 'scanning' | 'completed' | 'cancelled' | 'error';
  totalEmails: number;
  scannedEmails: number;
  discoveredContacts: number;
  duplicatesSkipped: number;
  startedAt: string;
  estimatedRemainingSeconds?: number;
  errorMessage?: string;
  /** Consent refusal code (`CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE`) when consent stopped the scan. */
  errorCode?: string;
  scanRatePerMinute?: number;
  rateLimited?: boolean;
  rateLimitRetryInSeconds?: number;
  suggestionsCreated?: number;
  noiseFiltered?: number;
}

/**
 * Transform backend snake_case progress to frontend camelCase
 */
function transformProgress(
  raw: Record<string, unknown>
): DataSourceScanProgress {
  return {
    status: (raw.status as DataSourceScanProgress['status']) || 'idle',
    totalEmails: (raw.total_emails as number) || 0,
    scannedEmails: (raw.scanned_emails as number) || 0,
    discoveredContacts: (raw.discovered_contacts as number) || 0,
    duplicatesSkipped: (raw.duplicates_skipped as number) || 0,
    startedAt: (raw.started_at as string) || '',
    estimatedRemainingSeconds: raw.estimated_remaining_seconds as
      number | undefined,
    errorMessage: raw.error_message as string | undefined,
    errorCode: raw.error_code as string | undefined,
    scanRatePerMinute: raw.scan_rate_per_minute as number | undefined,
    rateLimited: raw.rate_limited as boolean | undefined,
    rateLimitRetryInSeconds: raw.rate_limit_retry_in_seconds as
      number | undefined,
    suggestionsCreated: raw.suggestions_created as number | undefined,
    noiseFiltered: raw.noise_filtered as number | undefined,
  };
}

const IDLE_PROGRESS: DataSourceScanProgress = {
  status: 'idle',
  totalEmails: 0,
  scannedEmails: 0,
  discoveredContacts: 0,
  duplicatesSkipped: 0,
  startedAt: '',
};

export interface UseDataSourceScanReturn {
  progress: DataSourceScanProgress;
  isScanning: boolean;
  isCompleted: boolean;
  hasError: boolean;
  startScan: (options?: {
    incremental?: boolean;
    maxEmails?: number;
  }) => Promise<void>;
  cancelScan: () => Promise<void>;
  refreshScan: (options?: {
    maxEmails?: number;
    force?: boolean;
  }) => Promise<void>;
  error: string | null;
}

export function useDataSourceScan(sourceId: string): UseDataSourceScanReturn {
  const [progress, setProgress] =
    useState<DataSourceScanProgress>(IDLE_PROGRESS);
  const [error, setError] = useState<string | null>(null);
  const events = useMemo(() => createDatasourceEvents(sourceId), [sourceId]);
  const datasource = useMemo(
    () => createDatasourceClient(sourceId),
    [sourceId]
  );

  // Subscribe to progress events on the generic channel
  useEffect(() => {
    return events.on('scan:progress', (rawProgress) => {
      setProgress(
        transformProgress(rawProgress as unknown as Record<string, unknown>)
      );
    });
  }, [events]);

  const startScan = useCallback(
    async (options?: { incremental?: boolean; maxEmails?: number }) => {
      setError(null);
      setProgress({
        ...IDLE_PROGRESS,
        status: 'scanning',
        startedAt: new Date().toISOString(),
      });

      const result = await datasource['scan:start']({
        incremental: options?.incremental,
        max_emails: options?.maxEmails,
      });

      if (!result.success) {
        setError(result.error || 'Failed to start scan');
        setProgress((prev) => ({
          ...prev,
          status: 'error',
          errorMessage: result.error,
        }));
      }
    },
    [datasource]
  );

  const cancelScan = useCallback(async () => {
    const result = await datasource['scan:cancel']();
    if (!result.success) {
      setError(result.error || 'Failed to cancel scan');
    }
  }, [datasource]);

  const refreshScan = useCallback(
    async (options?: { maxEmails?: number; force?: boolean }) => {
      setError(null);
      setProgress({
        ...IDLE_PROGRESS,
        status: 'scanning',
        startedAt: new Date().toISOString(),
      });

      try {
        const result = await datasource.refresh({
          max_emails: options?.maxEmails,
          force: options?.force,
        });

        if (!result.success) {
          setError(result.error || 'Failed to start refresh scan');
          setProgress((prev) => ({
            ...prev,
            status: 'error',
            errorMessage: result.error,
          }));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unknown error');
        setProgress((prev) => ({
          ...prev,
          status: 'error',
          errorMessage: err instanceof Error ? err.message : 'Unknown error',
        }));
      }
    },
    [datasource]
  );

  return {
    progress,
    isScanning: progress.status === 'scanning',
    isCompleted: progress.status === 'completed',
    hasError: progress.status === 'error',
    startScan,
    cancelScan,
    refreshScan,
    error,
  };
}
