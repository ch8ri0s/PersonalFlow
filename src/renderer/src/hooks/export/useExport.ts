// SPDX-License-Identifier: EUPL-1.2
/**
 * useExport Hook - Manages contact export state and IPC calls
 * Story 6-7: Export Contact Graph
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { exportClient, exportEvents } from '../../ipc/clients';
import { useIPCEvent } from '../../ipc/hooks/useIPCEvent';

export type ExportFormat = 'vcard' | 'csv';

export interface ExportableField {
  key: string;
  label: string;
  category: 'basic' | 'contact' | 'employment' | 'metadata';
}

export interface ExportProgress {
  current: number;
  total: number;
  percentage: number;
  phase: 'fetching' | 'processing' | 'writing';
}

export interface ExportResult {
  path: string;
  count: number;
}

export interface UseExportReturn {
  format: ExportFormat;
  setFormat: (format: ExportFormat) => void;
  availableFields: ExportableField[];
  selectedFields: string[];
  setSelectedFields: (fields: string[]) => void;
  isLoading: boolean;
  progress: ExportProgress | null;
  error: string | null;
  result: ExportResult | null;
  exportContacts: (contactIds: string[]) => Promise<void>;
  reset: () => void;
}

async function fetchExportableFields(): Promise<ExportableField[]> {
  try {
    const response = await exportClient.getFields({});
    if (response.success && response.data) {
      return response.data as ExportableField[];
    }
    return [];
  } catch (_err) {
    // Fields will be empty but export can still work for vCard
    return [];
  }
}

export function useExport(): UseExportReturn {
  const [format, setFormat] = useState<ExportFormat>('vcard');
  const [availableFields, setAvailableFields] = useState<ExportableField[]>([]);
  const [selectedFields, setSelectedFields] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);

  // Track mounted state so in-flight export promises don't call setters on an
  // unmounted component (e.g. user closes the dialog mid-export). Story 10.2 P4.
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Load available fields on mount
  useEffect(() => {
    fetchExportableFields().then((fields) => {
      if (fields.length === 0) return;
      setAvailableFields(fields);
      // Select all fields by default
      setSelectedFields(fields.map((f: ExportableField) => f.key));
    });
  }, []);

  // Listen for progress events
  useIPCEvent(exportEvents, 'progress', (data) => {
    setProgress(data);
  });

  const exportContacts = useCallback(
    async (contactIds: string[]) => {
      setIsLoading(true);
      setError(null);
      setResult(null);
      setProgress(null);

      try {
        let response;
        if (format === 'vcard') {
          response = await exportClient.toVCard({
            contactIds,
          });
        } else {
          response = await exportClient.toCsv({
            contactIds,
            fields: selectedFields,
          });
        }

        if (!isMountedRef.current) return;
        if (response.success && response.data) {
          setResult(response.data as ExportResult);
        } else {
          setError(response.error || 'Export failed');
        }
      } catch (err) {
        if (!isMountedRef.current) return;
        setError(err instanceof Error ? err.message : 'Export failed');
      } finally {
        if (isMountedRef.current) {
          setIsLoading(false);
        }
      }
    },
    [format, selectedFields]
  );

  const reset = useCallback(() => {
    setIsLoading(false);
    setProgress(null);
    setError(null);
    setResult(null);
  }, []);

  return {
    format,
    setFormat,
    availableFields,
    selectedFields,
    setSelectedFields,
    isLoading,
    progress,
    error,
    result,
    exportContacts,
    reset,
  };
}
