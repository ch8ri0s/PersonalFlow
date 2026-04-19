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

  // Gmail-specific: create suggestions via legacy channel.
  // Using the raw `invoke` escape hatch because this is a single one-off
  // channel without a natural home in the existing typed clients. The
  // handler returns snake_case directly (invoke applies no transform).
  const createSuggestions = useCallback(async () => {
    const result = (await window.kg.invoke(
      'gmail:scan:createSuggestions',
      {}
    )) as {
      success: boolean;
      data?: { total_discovered: number; suggestions_created: number };
    };
    if (result.success && result.data) {
      return {
        totalDiscovered: result.data.total_discovered,
        suggestionsCreated: result.data.suggestions_created,
      };
    }
    return null;
  }, []);

  // Gmail-specific: last scan timestamp via legacy channel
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
    ...scan,
    createSuggestions,
    getLastScanTimestamp,
  };
}
