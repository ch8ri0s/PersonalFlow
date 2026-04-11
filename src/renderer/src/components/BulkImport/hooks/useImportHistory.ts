// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect } from 'react';
import { logger } from '../../../utils/logger';
import { bulkImportClient } from '../../../ipc/clients';

interface ImportSession {
  id: string;
  filename: string;
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
  total_rows: number;
  processed_rows: number;
  successful_rows: number;
  failed_rows: number;
  created_at: string;
  completed_at?: string;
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
        setSessions((result.data as any).sessions || []);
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
