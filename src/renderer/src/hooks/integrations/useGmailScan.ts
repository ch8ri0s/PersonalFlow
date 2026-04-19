// SPDX-License-Identifier: EUPL-1.2
/**
 * useGmailScan Hook - Thin wrapper around useDataSourceScan('gmail')
 * Story 5.10 Task 3.5: Gmail-specific scan hook delegating to generic hook.
 *
 * Preserves the original UseGmailScanReturn interface for backward compat.
 * Gmail-specific methods (createSuggestions, getLastScanTimestamp) remain
 * as they use legacy gmail:* channels not yet migrated to generic.
 */

import { useCallback } from 'react';
import { gmailScanClient } from '../../ipc/clients';
import { useDataSourceScan } from './useDataSourceScan';
import type { DataSourceScanProgress } from './useDataSourceScan';

/** Re-export progress type under the Gmail-specific name for backward compat */
export type GmailScanProgress = DataSourceScanProgress;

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
  refreshScan: (options?: {
    maxEmails?: number;
    force?: boolean;
  }) => Promise<void>;
  /** Story 5.6: Get last scan timestamp */
  getLastScanTimestamp: () => Promise<string | null>;
  error: string | null;
}

export function useGmailScan(): UseGmailScanReturn {
  const scan = useDataSourceScan('gmail');

  // Gmail-specific: create suggestions via gmail:scan:createSuggestions channel
  const createSuggestions = useCallback(async () => {
    const result = await gmailScanClient.createSuggestions();
    if (result.success && result.data) {
      const d = result.data as {
        total_discovered?: number;
        suggestions_created?: number;
      };
      return {
        totalDiscovered: d.total_discovered ?? 0,
        suggestionsCreated: d.suggestions_created ?? 0,
      };
    }
    return null;
  }, []);

  // Gmail-specific: last scan timestamp via gmail:scan:last-timestamp channel
  const getLastScanTimestamp = useCallback(async (): Promise<string | null> => {
    try {
      const result = await gmailScanClient['last-timestamp']();
      if (result.success && result.data) {
        return result.data.last_scan_at ?? null;
      }
    } catch {
      // IPC failure — silently return null
    }
    return null;
  }, []);

  return {
    ...scan,
    createSuggestions,
    getLastScanTimestamp,
  };
}
