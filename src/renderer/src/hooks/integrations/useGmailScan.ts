/**
 * useGmailScan Hook
 * Story 5.2: Discover Contacts from Gmail
 *
 * Provides Gmail contact discovery scanning state and actions.
 * Handles progress tracking, cancellation, and suggestion creation.
 */

import { useState, useEffect, useCallback, useRef } from 'react';

export interface GmailScanProgress {
  status: 'idle' | 'scanning' | 'completed' | 'cancelled' | 'error';
  totalEmails: number;
  scannedEmails: number;
  discoveredContacts: number;
  duplicatesSkipped: number;
  startedAt: string;
  estimatedRemainingSeconds?: number;
  errorMessage?: string;
  scanRatePerMinute?: number;
  /** Story 5.6: Rate limit status for UI display */
  rateLimited?: boolean;
  rateLimitRetryInSeconds?: number;
  /** Number of suggestions created after scan completion */
  suggestionsCreated?: number;
  /** Number of contacts filtered as noise by classifier */
  noiseFiltered?: number;
}

/**
 * Transform backend snake_case progress to frontend camelCase
 */
function transformProgress(raw: Record<string, unknown>): GmailScanProgress {
  return {
    status: (raw.status as GmailScanProgress['status']) || 'idle',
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
    rateLimitRetryInSeconds: raw.rate_limit_retry_in_seconds as number | undefined,
    suggestionsCreated: raw.suggestions_created as number | undefined,
    noiseFiltered: raw.noise_filtered as number | undefined,
  };
}

const IDLE_PROGRESS: GmailScanProgress = {
  status: 'idle',
  totalEmails: 0,
  scannedEmails: 0,
  discoveredContacts: 0,
  duplicatesSkipped: 0,
  startedAt: '',
};

export interface UseGmailScanReturn {
  progress: GmailScanProgress;
  isScanning: boolean;
  isCompleted: boolean;
  hasError: boolean;
  startScan: (options?: {
    incremental?: boolean;
    maxEmails?: number;
  }) => Promise<void>;
  cancelScan: () => Promise<void>;
  createSuggestions: () => Promise<{
    totalDiscovered: number;
    suggestionsCreated: number;
  } | null>;
  /** Story 5.6: Start a refresh scan. Pass force=true for full rescan. */
  refreshScan: (options?: { maxEmails?: number; force?: boolean }) => Promise<void>;
  /** Story 5.6: Get last scan timestamp */
  getLastScanTimestamp: () => Promise<string | null>;
  error: string | null;
}

export function useGmailScan(): UseGmailScanReturn {
  const [progress, setProgress] = useState<GmailScanProgress>(IDLE_PROGRESS);
  const [error, setError] = useState<string | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);

  // Subscribe to progress events
  useEffect(() => {
    unsubscribeRef.current = window.kg.gmailScan.onProgress(
      (rawProgress: any) => {
        setProgress(transformProgress(rawProgress as Record<string, unknown>));
      }
    );

    return () => {
      if (unsubscribeRef.current) {
        unsubscribeRef.current();
        unsubscribeRef.current = null;
      }
    };
  }, []);

  const startScan = useCallback(
    async (options?: { incremental?: boolean; maxEmails?: number }) => {
      setError(null);
      setProgress({
        ...IDLE_PROGRESS,
        status: 'scanning',
        startedAt: new Date().toISOString(),
      });

      const result = await window.kg.gmailScan.start({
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
    []
  );

  const cancelScan = useCallback(async () => {
    const result = await window.kg.gmailScan.cancel();
    if (!result.success) {
      setError(result.error || 'Failed to cancel scan');
    }
  }, []);

  const createSuggestions = useCallback(async () => {
    const result = await window.kg.gmailScan.createSuggestions();
    if (result.success && result.data) {
      return {
        totalDiscovered: result.data.total_discovered,
        suggestionsCreated: result.data.suggestions_created,
      };
    }
    setError(result.error || 'Failed to create suggestions');
    return null;
  }, []);

  // Story 5.6: Incremental refresh (with optional force full rescan)
  const refreshScan = useCallback(
    async (options?: { maxEmails?: number; force?: boolean }) => {
      setError(null);
      setProgress({
        ...IDLE_PROGRESS,
        status: 'scanning',
        startedAt: new Date().toISOString(),
      });

      try {
        const result = await window.kg.invoke('gmail:refresh', {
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
    []
  );

  // Story 5.6: Last scan timestamp
  const getLastScanTimestamp = useCallback(async (): Promise<string | null> => {
    try {
      const result = await window.kg.invoke('gmail:scan:last-timestamp', {});
      if (result.success && result.data) {
        return result.data.last_scan_at ?? null;
      }
    } catch {
      // IPC failure — silently return null
    }
    return null;
  }, []);

  return {
    progress,
    isScanning: progress.status === 'scanning',
    isCompleted: progress.status === 'completed',
    hasError: progress.status === 'error',
    startScan,
    cancelScan,
    createSuggestions,
    refreshScan,
    getLastScanTimestamp,
    error,
  };
}
