/**
 * @vitest-environment happy-dom
 *
 * useImportExecution Hook Unit Tests
 *
 * Tests the import execution hook:
 * - IPC call verification
 * - Error handling
 * - State management
 *
 * Story: 10.1 - Import Contacts from CSV
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import {
  normalizeCsvImportResult,
  useImportExecution,
} from '../../../src/renderer/src/components/BulkImport/hooks/useImportExecution';

describe('useImportExecution', () => {
  const defaultParams = {
    sessionId: 'session-123',
    mappings: [
      {
        csvColumnName: 'First Name',
        mappedToField: 'firstName',
        confidence: 100,
        sampleValues: ['John'],
      },
    ],
    importOptions: {
      duplicate_handling: 'skip' as const,
      create_companies: true,
    },
    onStatusChange: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('starts with correct initial state', () => {
    const { result } = renderHook(() => useImportExecution(defaultParams));

    expect(result.current.isImporting).toBe(false);
    expect(result.current.result).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.startTime).toBeNull();
  });

  it('calls bulk-import:execute IPC channel on startImport', async () => {
    const mockResult = {
      success: true,
      data: {
        session_id: 'session-123',
        total_processed: 10,
        created: [],
        updated: [],
        merged: [],
        errors: [],
      },
    };
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      mockResult
    );

    const { result } = renderHook(() => useImportExecution(defaultParams));

    await act(async () => {
      await result.current.startImport();
    });

    expect(window.kg.invoke).toHaveBeenCalledWith('bulk-import:execute', {
      session_id: 'session-123',
      mappings: [
        {
          csv_column_name: 'First Name',
          mapped_to_field: 'firstName',
          confidence: 100,
          sample_values: ['John'],
        },
      ],
      import_options: defaultParams.importOptions,
    });
  });

  it('normalizes the real wire shape and reports importing then done (Story 93.5)', async () => {
    // The bulk-import service result: entity arrays, errors with `index`.
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: true,
      data: {
        session_id: 'session-123',
        total_processed: 10,
        created: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
        updated: [{ id: 'd' }],
        merged: [{ id: 'e' }],
        errors: [{ index: 6, item: {}, error: 'Missing first name' }],
        warnings: [],
        processing_time_ms: 12,
      },
    });

    const { result } = renderHook(() => useImportExecution(defaultParams));

    await act(async () => {
      await result.current.startImport();
    });

    const report = {
      sessionId: 'session-123',
      totalProcessed: 10,
      added: 3,
      merged: 2,
      skipped: 4,
      failed: 1,
      errors: [{ rowNumber: 7, error: 'Missing first name' }],
      cancelled: false,
    };
    expect(defaultParams.onStatusChange.mock.calls).toEqual([
      [{ status: 'importing' }],
      [{ status: 'done', report }],
    ]);
    expect(result.current.result).toEqual(report);
    expect(result.current.isImporting).toBe(false);
  });

  it('sets error state on failure', async () => {
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: false,
      error: 'Import failed: database error',
    });

    const { result } = renderHook(() => useImportExecution(defaultParams));

    await act(async () => {
      await result.current.startImport();
    });

    expect(result.current.error).toBe('Import failed: database error');
    expect(result.current.isImporting).toBe(false);
    expect(defaultParams.onStatusChange).toHaveBeenLastCalledWith({
      status: 'failed',
      reason: 'Import failed: database error',
    });
  });

  it('handles rejected promise', async () => {
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('Network error')
    );

    const { result } = renderHook(() => useImportExecution(defaultParams));

    await act(async () => {
      await result.current.startImport();
    });

    expect(result.current.error).toBe('Network error');
    expect(result.current.isImporting).toBe(false);
  });
});

describe('useImportExecution stopImport (DW-1132)', () => {
  const params = {
    sessionId: 'session-9',
    mappings: [],
    importOptions: {
      duplicate_handling: 'skip' as const,
      create_companies: false,
    },
  };

  it('asks main to stop this session and stays "stopping" while the stop holds', async () => {
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: true,
      data: { cancelled: true },
    });
    const { result } = renderHook(() => useImportExecution(params));

    await act(async () => {
      await result.current.stopImport();
    });

    expect(window.kg.invoke).toHaveBeenCalledWith('bulk-import:cancel-import', {
      session_id: 'session-9',
    });
    expect(result.current.isStopping).toBe(true);
  });

  it('stays "stopping" when main kept the stop for a run that has not reached it yet', async () => {
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: true,
      data: { cancelled: false, queued: true },
    });
    const { result } = renderHook(() => useImportExecution(params));

    await act(async () => {
      await result.current.stopImport();
    });

    expect(result.current.isStopping).toBe(true);
  });

  it('a refused stop request lets the user try again', async () => {
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      success: false,
      error: 'Rate limited',
    });
    const { result } = renderHook(() => useImportExecution(params));

    await act(async () => {
      await result.current.stopImport();
    });

    expect(result.current.isStopping).toBe(false);
  });

  it('reads cancelled:true from the execute answer into the report', () => {
    expect(
      normalizeCsvImportResult({
        totalProcessed: 1,
        created: [{}],
        cancelled: true,
      }).cancelled
    ).toBe(true);
  });
});

describe('normalizeCsvImportResult (Story 93.5)', () => {
  it('derives counts from the arrays; skipped never goes below 0', () => {
    expect(
      normalizeCsvImportResult({
        totalProcessed: 2,
        created: [{}, {}],
        updated: [{}],
        merged: [],
        errors: [],
      })
    ).toMatchObject({ added: 2, merged: 1, skipped: 0, failed: 0 });
  });

  it('tolerates missing arrays and fields', () => {
    expect(normalizeCsvImportResult(undefined)).toEqual({
      sessionId: '',
      totalProcessed: 0,
      added: 0,
      merged: 0,
      skipped: 0,
      failed: 0,
      errors: [],
      cancelled: false,
    });
  });

  it('numbers failed rows from their 0-based index (1-based data rows)', () => {
    expect(
      normalizeCsvImportResult({
        totalProcessed: 3,
        errors: [{ index: 0, error: 'bad' }, { error: 'no index' }],
      }).errors
    ).toEqual([
      { rowNumber: 1, error: 'bad' },
      { rowNumber: 2, error: 'no index' },
    ]);
  });
});
