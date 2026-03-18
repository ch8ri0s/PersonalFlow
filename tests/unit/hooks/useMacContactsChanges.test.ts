// @vitest-environment happy-dom
// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useMacContactsChanges } from '../../../src/renderer/src/hooks/integrations/useMacContactsChanges';

// Mock window.kg.macContacts
const mockMacContacts = {
  detectChanges: vi.fn(),
  getDetectedChanges: vi.fn(),
  acceptChange: vi.fn(),
  ignoreChange: vi.fn(),
  acceptAllChanges: vi.fn(),
  getChangeStats: vi.fn(),
};

beforeEach(() => {
  vi.clearAllMocks();
  (globalThis as any).window = {
    ...(globalThis as any).window,
    kg: {
      ...((globalThis as any).window?.kg || {}),
      macContacts: mockMacContacts,
    },
  };
});

describe('useMacContactsChanges', () => {
  it('should initialize with empty state', () => {
    mockMacContacts.getDetectedChanges.mockResolvedValue({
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
    mockMacContacts.detectChanges.mockResolvedValue({
      success: true,
      data: { total: 1, changes: [] },
    });
    mockMacContacts.getDetectedChanges.mockResolvedValue({
      success: true,
      data: [],
    });

    const { result } = renderHook(() => useMacContactsChanges());

    await act(async () => {
      const detectResult = await result.current.detectChanges();
      expect(detectResult).toEqual({ total: 1, changes: [] });
    });

    expect(mockMacContacts.detectChanges).toHaveBeenCalledTimes(1);
  });

  it('should call acceptChange IPC and remove from list', async () => {
    mockMacContacts.acceptChange.mockResolvedValue({ success: true });
    mockMacContacts.getDetectedChanges.mockResolvedValue({
      success: true,
      data: [],
    });

    const { result } = renderHook(() => useMacContactsChanges());

    await act(async () => {
      const success = await result.current.acceptChange('change-1');
      expect(success).toBe(true);
    });

    expect(mockMacContacts.acceptChange).toHaveBeenCalledWith({
      changeId: 'change-1',
    });
  });

  it('should call ignoreChange IPC', async () => {
    mockMacContacts.ignoreChange.mockResolvedValue({ success: true });
    mockMacContacts.getDetectedChanges.mockResolvedValue({
      success: true,
      data: [],
    });

    const { result } = renderHook(() => useMacContactsChanges());

    await act(async () => {
      const success = await result.current.ignoreChange('change-1');
      expect(success).toBe(true);
    });

    expect(mockMacContacts.ignoreChange).toHaveBeenCalledWith({
      changeId: 'change-1',
    });
  });

  it('should call acceptAll IPC', async () => {
    mockMacContacts.acceptAllChanges.mockResolvedValue({ success: true });
    mockMacContacts.getDetectedChanges.mockResolvedValue({
      success: true,
      data: [],
    });

    const { result } = renderHook(() => useMacContactsChanges());

    await act(async () => {
      const success = await result.current.acceptAll('entity-1');
      expect(success).toBe(true);
    });

    expect(mockMacContacts.acceptAllChanges).toHaveBeenCalledWith({
      contactId: 'entity-1',
    });
  });

  it('should set error on detection failure', async () => {
    mockMacContacts.detectChanges.mockResolvedValue({
      success: false,
      error: 'Bridge failed',
    });
    mockMacContacts.getDetectedChanges.mockResolvedValue({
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
    mockMacContacts.getChangeStats.mockResolvedValue({
      success: true,
      data: { pending: 3, accepted: 1, ignored: 0, applied: 5 },
    });
    mockMacContacts.getDetectedChanges.mockResolvedValue({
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
