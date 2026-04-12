/**
 * useDuplicateCount Hook Tests
 *
 * Tests the hook that provides the pending duplicate count
 * for the navigation badge.
 *
 * @vitest-environment happy-dom
 */

import { renderHook, waitFor, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useDuplicateCount } from '../../../src/renderer/src/hooks/domain/useDuplicateCount';

// Mock IPC clients (production code imports duplicateDirectClient from ipc/clients)
const mockGetGroups = vi.hoisted(() => vi.fn());

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  duplicateDirectClient: {
    getGroups: mockGetGroups,
  },
}));

// Mock the logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock useServiceReadiness to always return ready
vi.mock('../../../src/renderer/src/hooks/app/useServiceReadiness', () => ({
  useServiceReadiness: () => ({
    ready: true,
    loading: false,
    error: null,
    availableServices: [],
    totalServices: 0,
    checkServicesReady: vi.fn(),
    waitForServices: vi.fn(),
  }),
}));

describe('useDuplicateCount', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return 0 count initially while loading', () => {
    mockGetGroups.mockResolvedValue({
      success: true,
      data: { groups: [], total_count: 0, has_more: false },
    });

    const { result } = renderHook(() => useDuplicateCount());

    expect(result.current.count).toBe(0);
    expect(result.current.isLoading).toBe(true);
  });

  it('should fetch pending duplicate count on mount', async () => {
    mockGetGroups.mockResolvedValue({
      success: true,
      data: { groups: [], total_count: 5, has_more: false },
    });

    const { result } = renderHook(() => useDuplicateCount());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.count).toBe(5);
    expect(mockGetGroups).toHaveBeenCalledWith(
      expect.objectContaining({
        filters: { status: 'pending' },
        pagination: { limit: 1, offset: 0 },
        include_members: false,
      })
    );
  });

  it('should return 0 on error', async () => {
    mockGetGroups.mockResolvedValue({
      success: false,
      error: 'Service unavailable',
    });

    const { result } = renderHook(() => useDuplicateCount());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.count).toBe(0);
  });

  it('should handle network errors gracefully', async () => {
    mockGetGroups.mockRejectedValue(new Error('Network error'));

    const { result } = renderHook(() => useDuplicateCount());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.count).toBe(0);
  });

  it('should provide a refresh function', async () => {
    mockGetGroups
      .mockResolvedValueOnce({
        success: true,
        data: { groups: [], total_count: 3, has_more: false },
      })
      .mockResolvedValueOnce({
        success: true,
        data: { groups: [], total_count: 7, has_more: false },
      });

    const { result } = renderHook(() => useDuplicateCount());

    await waitFor(() => {
      expect(result.current.count).toBe(3);
    });

    await act(async () => {
      await result.current.refresh();
    });

    await waitFor(() => {
      expect(result.current.count).toBe(7);
    });
  });
});
