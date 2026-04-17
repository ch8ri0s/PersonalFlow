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
import { useImportExecution } from '../../../src/renderer/src/components/BulkImport/hooks/useImportExecution';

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
    onImportComplete: vi.fn(),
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
        successful: 8,
        failed: 2,
        skipped: 0,
        errors: [],
        completed_at: new Date().toISOString(),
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

  it('calls onImportComplete callback on success', async () => {
    const mockResult = {
      success: true,
      data: {
        session_id: 'session-123',
        total_processed: 10,
        successful: 10,
        failed: 0,
        skipped: 0,
        errors: [],
        completed_at: new Date().toISOString(),
      },
    };
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      mockResult
    );

    const { result } = renderHook(() => useImportExecution(defaultParams));

    await act(async () => {
      await result.current.startImport();
    });

    // bulkImportClient transforms response data keys to camelCase
    expect(defaultParams.onImportComplete).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: 'session-123',
        totalProcessed: 10,
        successful: 10,
        failed: 0,
      })
    );
    expect(result.current.result).toMatchObject({
      sessionId: 'session-123',
      successful: 10,
    });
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
    expect(defaultParams.onImportComplete).not.toHaveBeenCalled();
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
