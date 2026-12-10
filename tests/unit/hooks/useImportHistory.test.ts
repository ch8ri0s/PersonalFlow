/**
 * @vitest-environment happy-dom
 *
 * useImportHistory Hook Unit Tests
 *
 * Tests the import history hook:
 * - History loading via IPC
 * - Filter functionality
 * - Error handling
 *
 * Story: 10.1 - Import Contacts from CSV
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useImportHistory } from '../../../src/renderer/src/components/BulkImport/hooks/useImportHistory';

describe('useImportHistory', () => {
  // Mock what the typed IPC client yields AFTER transformToCamelCase is applied
  // to the raw response — the hook only ever sees camelCase fields.
  const mockSessions = [
    {
      id: 'session-1',
      filename: 'contacts.csv',
      status: 'completed',
      totalRows: 100,
      processedRows: 100,
      successfulRows: 95,
      failedRows: 5,
      createdAt: '2026-01-01T00:00:00Z',
      completedAt: '2026-01-01T00:01:00Z',
    },
    {
      id: 'session-2',
      filename: 'leads.csv',
      status: 'failed',
      totalRows: 50,
      processedRows: 20,
      successfulRows: 18,
      failedRows: 2,
      createdAt: '2026-01-02T00:00:00Z',
    },
  ];

  // Server-side status filter, as the real get-history applies it.
  const byStatus = (_channel: string, params: { status?: string }) =>
    Promise.resolve({
      success: true,
      data: {
        sessions: params?.status
          ? mockSessions.filter((s) => s.status === params.status)
          : mockSessions,
      },
    });

  beforeEach(() => {
    vi.clearAllMocks();
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockImplementation(byStatus);
  });

  it('loads history on mount', async () => {
    const { result } = renderHook(() => useImportHistory());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    // One server-filtered page per tab, loaded once.
    for (const status of [undefined, 'completed', 'failed']) {
      expect(window.kg.invoke).toHaveBeenCalledWith('bulk-import:get-history', {
        status,
        limit: 50,
      });
    }
    expect(window.kg.invoke).toHaveBeenCalledTimes(3);
    expect(result.current.sessions).toHaveLength(2);

    // Verify row-count fields are mapped correctly from the camelCase response
    // (regression guard: an earlier mapper read snake_case here, making every
    // session show 0 rows in production).
    expect(result.current.sessions[0].totalRows).toBe(100);
    expect(result.current.sessions[0].processedRows).toBe(100);
    expect(result.current.sessions[0].successfulRows).toBe(95);
    expect(result.current.sessions[0].failedRows).toBe(5);
    expect(result.current.sessions[0].createdAt).toBe('2026-01-01T00:00:00Z');
    expect(result.current.sessions[0].completedAt).toBe('2026-01-01T00:01:00Z');
  });

  it('starts with "all" filter', () => {
    const { result } = renderHook(() => useImportHistory());

    expect(result.current.filter).toBe('all');
  });

  it('filters sessions by status', async () => {
    const { result } = renderHook(() => useImportHistory());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    // All sessions
    expect(result.current.filteredSessions).toHaveLength(2);

    // Filter to completed
    act(() => {
      result.current.setFilter('completed');
    });

    await waitFor(() => {
      expect(result.current.filteredSessions).toHaveLength(1);
      expect(result.current.filteredSessions[0].status).toBe('completed');
    });

    // Filter to failed
    act(() => {
      result.current.setFilter('failed');
    });

    await waitFor(() => {
      expect(result.current.filteredSessions).toHaveLength(1);
      expect(result.current.filteredSessions[0].status).toBe('failed');
    });
  });

  it('keeps every tab count right whichever tab is active', async () => {
    const { result } = renderHook(() => useImportHistory());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    for (const tab of ['all', 'completed', 'failed'] as const) {
      act(() => result.current.setFilter(tab));
      expect(result.current.counts).toEqual({
        all: 2,
        completed: 1,
        failed: 1,
      });
    }
    // Switching tabs reuses the loaded pages: no refetch.
    expect(window.kg.invoke).toHaveBeenCalledTimes(3);
  });

  it('handles empty history gracefully', async () => {
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: { sessions: [] },
    });

    const { result } = renderHook(() => useImportHistory());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.sessions).toHaveLength(0);
    expect(result.current.filteredSessions).toHaveLength(0);
  });

  it('handles IPC error gracefully', async () => {
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('Service unavailable')
    );

    const { result } = renderHook(() => useImportHistory());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    // Should not crash, sessions remain empty
    expect(result.current.sessions).toHaveLength(0);
  });
});
