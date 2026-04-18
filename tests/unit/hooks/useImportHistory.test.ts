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
  const mockSessions = [
    {
      id: 'session-1',
      filename: 'contacts.csv',
      status: 'completed',
      total_rows: 100,
      processed_rows: 100,
      successful_rows: 95,
      failed_rows: 5,
      created_at: '2026-01-01T00:00:00Z',
      completed_at: '2026-01-01T00:01:00Z',
    },
    {
      id: 'session-2',
      filename: 'leads.csv',
      status: 'failed',
      total_rows: 50,
      processed_rows: 20,
      successful_rows: 18,
      failed_rows: 2,
      created_at: '2026-01-02T00:00:00Z',
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: { sessions: mockSessions },
    });
  });

  it('loads history on mount', async () => {
    const { result } = renderHook(() => useImportHistory());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(window.kg.invoke).toHaveBeenCalledWith('bulk-import:get-history', {
      status: undefined,
      limit: 50,
    });
    expect(result.current.sessions).toHaveLength(2);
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
