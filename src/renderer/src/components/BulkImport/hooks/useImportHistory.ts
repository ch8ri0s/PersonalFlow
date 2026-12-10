// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect } from 'react';
import { logger } from '../../../utils/logger';
import { bulkImportClient } from '../../../ipc/clients';

export interface ImportSession {
  id: string;
  filename: string;
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
  totalRows: number;
  processedRows: number;
  successfulRows: number;
  failedRows: number;
  createdAt: string;
  completedAt?: string;
}

/**
 * Map a raw Entity (from IPC get-history response) to camelCase ImportSession.
 * `bulkImportClient` is created with `transformToCamelCase: true`, which calls
 * `deepTransformKeysToCamel` on the response data — so every nested key in
 * `.properties` is already camelCase by the time this mapper runs.
 */
function toImportSession(raw: any): ImportSession {
  const props = raw.properties ?? raw;
  return {
    id: raw.id ?? props.id,
    filename: props.filename ?? '',
    status: props.status ?? 'pending',
    totalRows: props.totalRows ?? 0,
    processedRows: props.processedRows ?? 0,
    successfulRows: props.successfulRows ?? 0,
    failedRows: props.failedRows ?? 0,
    createdAt: raw.createdAt ?? props.createdAt ?? new Date().toISOString(),
    completedAt: props.completedAt ?? undefined,
  };
}

export type HistoryFilter = 'all' | 'completed' | 'failed';

const FILTERS: readonly HistoryFilter[] = ['all', 'completed', 'failed'];
const HISTORY_LIMIT = 50;

type SessionsByFilter = Record<HistoryFilter, ImportSession[]>;

const EMPTY: SessionsByFilter = { all: [], completed: [], failed: [] };

async function fetchSessions(filter: HistoryFilter): Promise<ImportSession[]> {
  const result = await bulkImportClient['get-history']({
    status: filter === 'all' ? undefined : filter,
    limit: HISTORY_LIMIT,
  });
  if (!result.success || !result.data) return [];
  const rawSessions: any[] = (result.data as any).sessions || [];
  return rawSessions.map(toImportSession);
}

/**
 * Each tab is its own server-filtered page (the 50 most recent sessions
 * of that status), loaded once on mount. The tab counts are the lengths
 * of those pages, so the "Failed (n)" label always matches the rows the
 * Failed tab shows, whichever tab is active.
 */
export const useImportHistory = () => {
  const [byFilter, setByFilter] = useState<SessionsByFilter>(EMPTY);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState<HistoryFilter>('all');

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const pages = await Promise.all(FILTERS.map(fetchSessions));
        if (!cancelled) {
          setByFilter({ all: pages[0], completed: pages[1], failed: pages[2] });
        }
      } catch (error) {
        logger.error(
          'Failed to load import history:',
          error instanceof Error ? error : { error }
        );
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const counts: Record<HistoryFilter, number> = {
    all: byFilter.all.length,
    completed: byFilter.completed.length,
    failed: byFilter.failed.length,
  };

  return {
    sessions: byFilter.all,
    filteredSessions: byFilter[filter],
    counts,
    isLoading,
    filter,
    setFilter,
  };
};
