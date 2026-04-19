// SPDX-License-Identifier: EUPL-1.2
/**
 * useImportExecution Hook
 * Handles import execution and state management
 */

import { useState, useCallback } from 'react';
import { bulkImportClient } from '../../../ipc/clients';

interface ImportResult {
  session_id: string;
  total_processed: number;
  successful: number;
  failed: number;
  skipped: number;
  errors: Array<{
    row_number: number;
    error: string;
  }>;
  completed_at: string;
}

interface UseImportExecutionParams {
  sessionId: string;
  mappings: any[];
  importOptions: {
    duplicate_handling: 'skip' | 'update' | 'create_anyway';
    create_companies: boolean;
    user_id?: string;
  };
  onImportComplete: (result: ImportResult) => void;
}

export const useImportExecution = ({
  sessionId,
  mappings,
  importOptions,
  onImportComplete,
}: UseImportExecutionParams) => {
  const [isImporting, setIsImporting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [startTime, setStartTime] = useState<number | null>(null);

  const startImport = useCallback(async () => {
    setIsImporting(true);
    setError(null);
    setStartTime(Date.now());

    try {
      const importResult = await bulkImportClient.execute({
        sessionId: sessionId,
        mappings: mappings,
        importOptions: importOptions,
      });

      if (!importResult.success) {
        throw new Error(importResult.error || 'Import failed');
      }

      setResult(importResult.data as ImportResult);
      onImportComplete(importResult.data as ImportResult);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsImporting(false);
    }
  }, [sessionId, mappings, importOptions, onImportComplete]);

  return {
    isImporting,
    result,
    error,
    startTime,
    startImport,
    setIsImporting,
  };
};
