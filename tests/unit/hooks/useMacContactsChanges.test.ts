// @vitest-environment happy-dom
// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

// Mock the typed appleSyncClient before importing the hook.
// vi.hoisted is required so the mock fns are available when vi.mock
// (hoisted to top) builds its factory.
const { mockAppleSyncClient } = vi.hoisted(() => ({
  mockAppleSyncClient: {
    detectChanges: vi.fn(),
    getDetectedChanges: vi.fn(),
    acceptChange: vi.fn(),
    ignoreChange: vi.fn(),
    acceptAllChanges: vi.fn(),
    getChangeStats: vi.fn(),
  },
}));

vi.mock('../../../src/renderer/src/ipc/clients', async () => {
  const actual = await vi.importActual<
    typeof import('../../../src/renderer/src/ipc/clients')
  >('../../../src/renderer/src/ipc/clients');
  return {
    ...actual,
    appleSyncClient: mockAppleSyncClient,
  };
});

import { useMacContactsChanges } from '../../../src/renderer/src/hooks/integrations/useMacContactsChanges';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useMacContactsChanges', () => {
  it('should initialize with empty state', () => {
    mockAppleSyncClient.getDetectedChanges.mockResolvedValue({
      success: true,
      data: [],
    });

    const { result } = renderHook(() => useMacContactsChanges());

    expect(result.current.changes).toEqual([]);
    expect(result.current.stats).toBeNull();
    expect(result.current.loading).toBe(false);
    expect(result.current.detecting).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('should call detectChanges IPC', async () => {
    mockAppleSyncClient.detectChanges.mockResolvedValue({
      success: true,
      data: { total: 1, changes: [] },
    });
    mockAppleSyncClient.getDetectedChanges.mockResolvedValue({
      success: true,
      data: [],
    });

    const { result } = renderHook(() => useMacContactsChanges());

    await act(async () => {
      const detectResult = await result.current.detectChanges();
      expect(detectResult).toEqual({ total: 1, changes: [] });
    });

    expect(mockAppleSyncClient.detectChanges).toHaveBeenCalledTimes(1);
  });

  it('should call acceptChange IPC and remove from list', async () => {
    mockAppleSyncClient.acceptChange.mockResolvedValue({ success: true });
    mockAppleSyncClient.getDetectedChanges.mockResolvedValue({
      success: true,
      data: [],
    });

    const { result } = renderHook(() => useMacContactsChanges());

    await act(async () => {
      const success = await result.current.acceptChange('change-1');
      expect(success).toBe(true);
    });

    expect(mockAppleSyncClient.acceptChange).toHaveBeenCalledWith({
      changeId: 'change-1',
    });
  });

  it('should call ignoreChange IPC', async () => {
    mockAppleSyncClient.ignoreChange.mockResolvedValue({ success: true });
    mockAppleSyncClient.getDetectedChanges.mockResolvedValue({
      success: true,
      data: [],
    });

    const { result } = renderHook(() => useMacContactsChanges());

    await act(async () => {
      const success = await result.current.ignoreChange('change-1');
      expect(success).toBe(true);
    });

    expect(mockAppleSyncClient.ignoreChange).toHaveBeenCalledWith({
      changeId: 'change-1',
    });
  });

  it('should call acceptAll IPC', async () => {
    mockAppleSyncClient.acceptAllChanges.mockResolvedValue({ success: true });
    mockAppleSyncClient.getDetectedChanges.mockResolvedValue({
      success: true,
      data: [],
    });

    const { result } = renderHook(() => useMacContactsChanges());

    await act(async () => {
      const success = await result.current.acceptAll('entity-1');
      expect(success).toBe(true);
    });

    expect(mockAppleSyncClient.acceptAllChanges).toHaveBeenCalledWith({
      contactId: 'entity-1',
    });
  });

  it('should set error on detection failure', async () => {
    mockAppleSyncClient.detectChanges.mockResolvedValue({
      success: false,
      error: 'Bridge failed',
    });
    mockAppleSyncClient.getDetectedChanges.mockResolvedValue({
      success: true,
      data: [],
    });

    const { result } = renderHook(() => useMacContactsChanges());

    await act(async () => {
      const detectResult = await result.current.detectChanges();
      expect(detectResult).toBeNull();
    });

    expect(result.current.error).toBe('Bridge failed');
  });

  it('should refresh stats', async () => {
    mockAppleSyncClient.getChangeStats.mockResolvedValue({
      success: true,
      data: { pending: 3, accepted: 1, ignored: 0, applied: 5 },
    });
    mockAppleSyncClient.getDetectedChanges.mockResolvedValue({
      success: true,
      data: [],
    });

    const { result } = renderHook(() => useMacContactsChanges());

    await act(async () => {
      await result.current.refreshStats();
    });

    expect(result.current.stats).toEqual({
      pending: 3,
      accepted: 1,
      ignored: 0,
      applied: 5,
    });
  });
});
