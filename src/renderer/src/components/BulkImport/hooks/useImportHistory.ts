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

export const useImportHistory = () => {
  const [sessions, setSessions] = useState<ImportSession[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'completed' | 'failed'>('all');

  const loadHistory = async () => {
    setIsLoading(true);
    try {
      const result = await bulkImportClient['get-history']({
        status: filter === 'all' ? undefined : filter,
        limit: 50,
      });

      if (result.success && result.data) {
        const rawSessions: any[] = (result.data as any).sessions || [];
        setSessions(rawSessions.map(toImportSession));
      }
    } catch (error) {
      logger.error(
        'Failed to load import history:',
        error instanceof Error ? error : { error }
      );
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  const filteredSessions = sessions.filter((s) => {
    if (filter === 'all') return true;
    return s.status === filter;
  });

  return {
    sessions,
    filteredSessions,
    isLoading,
    filter,
    setFilter,
  };
};
