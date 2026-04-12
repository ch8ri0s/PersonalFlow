// SPDX-License-Identifier: EUPL-1.2
/**
 * useAuditLog - Hook for fetching and managing audit log data
 * Story 6-6: View Audit Log
 *
 * Manages filter state, pagination, and data fetching for the audit log.
 * Fetches data from backend (snake_case) and transforms to camelCase.
 */
import { useState, useEffect, useCallback } from 'react';
import { privacyClient } from '../../ipc/clients';

/** Audit event types (camelCase frontend) */
export type AuditEventType =
  | 'import'
  | 'export'
  | 'sync'
  | 'ai_processing'
  | 'consent_change'
  | 'data_access';

/** Frontend audit log entry (camelCase) */
export interface AuditLogEntryFrontend {
  id: string;
  eventType: AuditEventType;
  description: string;
  integration: string | null;
  processedLocally: boolean;
  metadataJson: string | null;
  timestamp: string;
}

/** Filter state */
export interface AuditLogFilters {
  eventType?: AuditEventType;
  integration?: string;
  dateFrom?: string;
  dateTo?: string;
}

/** Paginated result */
export interface AuditLogResult {
  entries: AuditLogEntryFrontend[];
  total: number;
  limit: number;
  offset: number;
}

/** Transform backend snake_case entry to frontend camelCase */
function transformEntry(data: {
  id: string;
  event_type: string;
  description: string;
  integration: string | null;
  processed_locally: boolean;
  metadata_json: string | null;
  timestamp: string;
}): AuditLogEntryFrontend {
  return {
    id: data.id,
    eventType: data.event_type as AuditEventType,
    description: data.description,
    integration: data.integration,
    processedLocally: data.processed_locally,
    metadataJson: data.metadata_json,
    timestamp: data.timestamp,
  };
}

export interface UseAuditLogReturn {
  entries: AuditLogEntryFrontend[];
  total: number;
  page: number;
  totalPages: number;
  isLoading: boolean;
  error: string | null;
  filters: AuditLogFilters;
  setFilters: (filters: AuditLogFilters) => void;
  setPage: (page: number) => void;
  refresh: () => void;
  exportLog: (format: 'csv' | 'json') => Promise<string | null>;
}

const PAGE_SIZE = 50;

export function useAuditLog(): UseAuditLogReturn {
  const [entries, setEntries] = useState<AuditLogEntryFrontend[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<AuditLogFilters>({});

  const fetchAuditLog = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const backendFilters: Record<string, unknown> = {};
      if (filters.eventType) backendFilters.event_type = filters.eventType;
      if (filters.integration) backendFilters.integration = filters.integration;
      if (filters.dateFrom) backendFilters.date_from = filters.dateFrom;
      if (filters.dateTo) backendFilters.date_to = filters.dateTo;

      const result = await privacyClient.getAuditLog({
        filters:
          Object.keys(backendFilters).length > 0 ? backendFilters : undefined,
        pagination: {
          limit: PAGE_SIZE,
          offset: page * PAGE_SIZE,
        },
      });

      if (result?.success && result.data) {
        const data = result.data as { entries: any[]; total: number };
        setEntries(data.entries.map(transformEntry));
        setTotal(data.total);
      } else {
        setError(result?.error || 'Failed to load audit log');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load audit log');
    } finally {
      setIsLoading(false);
    }
  }, [filters, page]);

  useEffect(() => {
    fetchAuditLog();
  }, [fetchAuditLog]);

  const handleSetFilters = useCallback((newFilters: AuditLogFilters) => {
    setFilters(newFilters);
    setPage(0); // Reset page when filters change
  }, []);

  const exportLog = useCallback(
    async (format: 'csv' | 'json'): Promise<string | null> => {
      try {
        const dateRange: Record<string, string> = {};
        if (filters.dateFrom) dateRange.from = filters.dateFrom;
        if (filters.dateTo) dateRange.to = filters.dateTo;

        const result = await privacyClient.exportAuditLog({
          format,
          dateRange: Object.keys(dateRange).length > 0 ? dateRange : undefined,
        });

        if (result?.success && result.data) {
          return result.data as string;
        }
        return null;
      } catch {
        return null;
      }
    },
    [filters.dateFrom, filters.dateTo]
  );

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return {
    entries,
    total,
    page,
    totalPages,
    isLoading,
    error,
    filters,
    setFilters: handleSetFilters,
    setPage,
    refresh: fetchAuditLog,
    exportLog,
  };
}
