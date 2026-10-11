// SPDX-License-Identifier: EUPL-1.2
/**
 * useSyncConflicts — Review Inbox data hook (Story 53.2, test-debt review
 * STRENGTHEN 7). Section-level conflict flow: two open conflicts arrive from
 * syncConflictClient.listOpen; resolving one calls resolve with the right
 * conflictId + per-field choices and removes exactly that conflict from the
 * list; refresh() re-fetches from the client.
 */
import { renderHook, waitFor, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { useSyncConflicts } from '../../../../src/renderer/src/hooks/sync/useSyncConflicts';
import type { SyncConflictRecord } from '../../../../src/renderer/src/ipc/operations/syncConflictOperations';

const mockSyncConflictClient = vi.hoisted(() => ({
  listOpen: vi.fn(),
  resolve: vi.fn(),
}));

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  syncConflictClient: mockSyncConflictClient,
}));

const mockToast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));

vi.mock('../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => mockToast,
}));

function conflict(
  id: string,
  ident: string,
  overrides: Partial<SyncConflictRecord> = {}
): SyncConflictRecord {
  return {
    id,
    source: 'apple',
    ident,
    basePayload: null,
    localPayload: { ident, first_name: 'Dave' },
    remotePayload: { ident, first_name: 'David' },
    localVersion: 'lv1',
    remoteVersion: 'rv1',
    status: 'open',
    resolution: null,
    resolvedAt: null,
    createdAt: '2026-07-13T00:00:00.000Z',
    updatedAt: '2026-07-13T00:00:00.000Z',
    ...overrides,
  };
}

describe('useSyncConflicts (Story 53.2 Review Inbox)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSyncConflictClient.listOpen.mockResolvedValue({
      success: true,
      data: [conflict('cf-1', 'ident-1'), conflict('cf-2', 'ident-2')],
    });
    mockSyncConflictClient.resolve.mockResolvedValue({
      success: true,
      data: { outcome: 'resolved', appliedFields: ['first_name'] },
    });
  });

  it('loads the open conflicts on mount', async () => {
    const { result } = renderHook(() => useSyncConflicts());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.conflicts.map((c) => c.id)).toEqual(['cf-1', 'cf-2']);
    expect(result.current.error).toBeNull();
  });

  it('resolve() calls the client with the right conflictId + choices and removes exactly that conflict', async () => {
    const { result } = renderHook(() => useSyncConflicts());
    await waitFor(() => {
      expect(result.current.conflicts).toHaveLength(2);
    });

    let ok = false;
    await act(async () => {
      ok = await result.current.resolve('cf-1', { first_name: 'local' });
    });

    expect(ok).toBe(true);
    expect(mockSyncConflictClient.resolve).toHaveBeenCalledTimes(1);
    expect(mockSyncConflictClient.resolve).toHaveBeenCalledWith({
      conflictId: 'cf-1',
      perFieldChoices: { first_name: 'local' },
    });
    // Exactly the resolved conflict left the list; the other stays.
    expect(result.current.conflicts.map((c) => c.id)).toEqual(['cf-2']);
    expect(mockToast.success).toHaveBeenCalledTimes(1);
  });

  it('refresh() re-fetches the open list from the client', async () => {
    const { result } = renderHook(() => useSyncConflicts());
    await waitFor(() => {
      expect(result.current.conflicts).toHaveLength(2);
    });

    // Backend state moved on: only one conflict remains open.
    mockSyncConflictClient.listOpen.mockResolvedValue({
      success: true,
      data: [conflict('cf-2', 'ident-2')],
    });

    await act(async () => {
      result.current.refresh();
    });

    await waitFor(() => {
      expect(result.current.conflicts.map((c) => c.id)).toEqual(['cf-2']);
    });
    expect(mockSyncConflictClient.listOpen).toHaveBeenCalledTimes(2);
  });

  it('a failed resolve keeps the conflict in the list and surfaces a toast error', async () => {
    mockSyncConflictClient.resolve.mockResolvedValue({
      success: false,
      error: 'boom',
    });
    const { result } = renderHook(() => useSyncConflicts());
    await waitFor(() => {
      expect(result.current.conflicts).toHaveLength(2);
    });

    let ok = true;
    await act(async () => {
      ok = await result.current.resolve('cf-1', { first_name: 'remote' });
    });

    expect(ok).toBe(false);
    expect(result.current.conflicts).toHaveLength(2);
    expect(mockToast.error).toHaveBeenCalledWith('boom');
  });
});
