// SPDX-License-Identifier: EUPL-1.2
/**
 * useImportExecution Hook
 * Runs `bulk-import:execute` and normalizes its result into report counts.
 * `stopImport` asks main to stop between batches (`bulk-import:cancel-import`,
 * DW-1132); execute then resolves with what was saved before the stop.
 *
 * The wire (camelCased at the bridge) is the bulk-import service result:
 * `{totalProcessed, created[], updated[], merged[], errors[{index, error}],
 * sessionId}` (Story 93.5: the old `successful` / `failed` fields were never
 * sent). `normalizeCsvImportResult` turns it into counts.
 */

import { useState, useCallback } from 'react';
import { bulkImportClient } from '../../../ipc/clients';
import { logger } from '../../../utils/logger';

/** One row the import could not save. */
export interface CsvImportFailedRow {
  /** 1-based position among the file's data rows (header excluded). */
  rowNumber: number;
  error: string;
}

/** The CSV import report, in counts. */
export interface CsvImportReport {
  sessionId: string;
  totalProcessed: number;
  /** New contacts (`created`). */
  added: number;
  /** Existing contacts updated or merged into (`updated` + `merged`). */
  merged: number;
  /** Rows neither added, merged nor failed (e.g. duplicates skipped); never negative. */
  skipped: number;
  failed: number;
  errors: CsvImportFailedRow[];
  /**
   * DW-1132: the user stopped the import before every row was processed.
   * Rows committed before the stop are counted above and stay saved.
   */
  cancelled: boolean;
}

const lengthOf = (value: unknown): number =>
  Array.isArray(value) ? value.length : 0;

const toFailedRow = (raw: unknown, position: number): CsvImportFailedRow => {
  const entry = (raw ?? {}) as { index?: unknown; error?: unknown };
  const index = typeof entry.index === 'number' ? entry.index : position;
  return {
    rowNumber: index + 1,
    error: typeof entry.error === 'string' ? entry.error : '',
  };
};

/** The execute result as report counts. Pure; tolerates missing arrays. */
export function normalizeCsvImportResult(raw: unknown): CsvImportReport {
  const data = (raw ?? {}) as Record<string, unknown>;
  const added = lengthOf(data.created);
  const merged = lengthOf(data.updated) + lengthOf(data.merged);
  const errors = Array.isArray(data.errors)
    ? data.errors.map((entry, position) => toFailedRow(entry, position))
    : [];
  const totalProcessed =
    typeof data.totalProcessed === 'number' ? data.totalProcessed : 0;
  return {
    sessionId: typeof data.sessionId === 'string' ? data.sessionId : '',
    totalProcessed,
    added,
    merged,
    skipped: Math.max(0, totalProcessed - added - merged - errors.length),
    failed: errors.length,
    errors,
    cancelled: data.cancelled === true,
  };
}

export type CsvImportStatus =
  | { status: 'importing' }
  | { status: 'done'; report: CsvImportReport }
  | { status: 'failed'; reason: string };

interface UseImportExecutionParams {
  sessionId: string;
  mappings: unknown[];
  importOptions: {
    duplicate_handling: 'skip' | 'update' | 'create_anyway';
    create_companies: boolean;
    user_id?: string;
  };
  /** Each status the import goes through (importing, then done or failed). */
  onStatusChange?: (status: CsvImportStatus) => void;
}

export const useImportExecution = ({
  sessionId,
  mappings,
  importOptions,
  onStatusChange,
}: UseImportExecutionParams) => {
  const [isImporting, setIsImporting] = useState(false);
  const [result, setResult] = useState<CsvImportReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [startTime, setStartTime] = useState<number | null>(null);
  const [isStopping, setIsStopping] = useState(false);

  const startImport = useCallback(async () => {
    setIsImporting(true);
    setIsStopping(false);
    setError(null);
    setStartTime(Date.now());
    onStatusChange?.({ status: 'importing' });

    try {
      const importResult = await bulkImportClient.execute({
        sessionId: sessionId,
        mappings: mappings,
        importOptions: importOptions,
      });

      if (!importResult.success) {
        throw new Error(importResult.error || '');
      }

      const report = normalizeCsvImportResult(importResult.data);
      setResult(report);
      onStatusChange?.({ status: 'done', report });
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      logger.error('CSV import failed', { error: reason });
      setError(reason);
      onStatusChange?.({ status: 'failed', reason });
    } finally {
      setIsImporting(false);
    }
  }, [sessionId, mappings, importOptions, onStatusChange]);

  /**
   * Stop the running import between batches. The execute call still
   * resolves (with `cancelled`), so the report shows what was saved.
   */
  const stopImport = useCallback(async () => {
    setIsStopping(true);
    try {
      const stop = await bulkImportClient['cancel-import']({ sessionId });
      if (!stop.success) {
        throw new Error(stop.error || '');
      }
      // Not running any more (finished meanwhile): execute's result stands.
      // A stop main kept for a run not yet started still holds.
      if (!stop.data?.cancelled && !stop.data?.queued) setIsStopping(false);
    } catch (err) {
      logger.error('Stopping the CSV import failed', {
        error: err instanceof Error ? err.message : String(err),
      });
      setIsStopping(false);
    }
  }, [sessionId]);

  return {
    isImporting,
    result,
    error,
    startTime,
    startImport,
    stopImport,
    isStopping,
    setIsImporting,
  };
};
