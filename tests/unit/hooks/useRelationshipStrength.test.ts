// SPDX-License-Identifier: EUPL-1.2
/** Story 11.2 — renderer hooks over kg:strength:* (AC-013 client path). */
import { renderHook, waitFor, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { RelationshipStrength } from '../../../src/renderer/src/ipc/operations/strengthOperations';

const mockClient = vi.hoisted(() => ({
  get: vi.fn(),
  recompute: vi.fn(),
  list: vi.fn(),
}));
vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  strengthClient: mockClient,
}));

import {
  useRelationshipStrength,
  useStrengthMap,
} from '../../../src/renderer/src/hooks/domain/useRelationshipStrength';

const row = (
  contactId: string,
  score = 60,
  over: Partial<RelationshipStrength> = {}
): RelationshipStrength => ({
  contactId,
  score,
  band: 'good',
  recency: 1,
  frequency: 0.5,
  mix: 0,
  coattend: 0,
  daysSinceLast: 3,
  interactions12m: 14,
  lastInteractionAt: '2026-10-15T00:00:00.000Z',
  hasEmail12m: true,
  hasCalendar12m: false,
  meetingCount: 0,
  formulaVersion: 1,
  computedAt: 1,
  ...over,
});

describe('useRelationshipStrength', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockClient.get.mockResolvedValue({ success: true, data: row('c1') });
    mockClient.recompute.mockResolvedValue({
      success: true,
      data: row('c1', 80),
    });
  });

  it('loads the stored score for the contact', async () => {
    const { result } = renderHook(() => useRelationshipStrength('c1'));
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mockClient.get).toHaveBeenCalledWith({ contactId: 'c1' });
    expect(result.current.strength?.score).toBe(60);
  });

  it('a missing score is null, not an error', async () => {
    mockClient.get.mockResolvedValue({ success: true, data: null });
    const { result } = renderHook(() => useRelationshipStrength('c1'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.strength).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it('surfaces a failed load as an error and keeps strength null', async () => {
    mockClient.get.mockResolvedValue({ success: false, error: 'boom' });
    const { result } = renderHook(() => useRelationshipStrength('c1'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBe('boom');
    expect(result.current.strength).toBeNull();
  });

  it('recompute() asks the main process and shows the fresh score', async () => {
    const { result } = renderHook(() => useRelationshipStrength('c1'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => {
      await result.current.recompute();
    });
    expect(mockClient.recompute).toHaveBeenCalledWith({ contactId: 'c1' });
    expect(result.current.strength?.score).toBe(80);
  });

  it('refetches when the contact changes and ignores a stale response', async () => {
    let resolveFirst: (v: unknown) => void = () => {};
    mockClient.get
      .mockImplementationOnce(
        () => new Promise((r) => (resolveFirst = r as (v: unknown) => void))
      )
      .mockResolvedValueOnce({ success: true, data: row('c2', 22) });
    const { result, rerender } = renderHook(
      ({ id }) => useRelationshipStrength(id),
      { initialProps: { id: 'c1' } }
    );
    rerender({ id: 'c2' });
    await waitFor(() => expect(result.current.strength?.score).toBe(22));
    await act(async () => {
      resolveFirst({ success: true, data: row('c1', 99) });
    });
    expect(result.current.strength?.score).toBe(22);
  });

  it('does nothing without a contact id', async () => {
    const { result } = renderHook(() => useRelationshipStrength(undefined));
    expect(result.current.isLoading).toBe(false);
    expect(mockClient.get).not.toHaveBeenCalled();
  });
});

describe('useStrengthMap', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockClient.list.mockResolvedValue({
      success: true,
      data: [row('a', 10), row('b', 90)],
    });
  });

  it('fetches the visible ids once and exposes a lookup map', async () => {
    const { result } = renderHook(() => useStrengthMap(['a', 'b']));
    await waitFor(() => expect(result.current.size).toBe(2));
    expect(mockClient.list).toHaveBeenCalledWith({ contactIds: ['a', 'b'] });
    expect(result.current.get('b')?.score).toBe(90);
  });

  it('does not refetch when re-rendered with the same ids in a new array', async () => {
    const { result, rerender } = renderHook(({ ids }) => useStrengthMap(ids), {
      initialProps: { ids: ['a', 'b'] },
    });
    await waitFor(() => expect(result.current.size).toBe(2));
    rerender({ ids: ['a', 'b'] });
    expect(mockClient.list).toHaveBeenCalledTimes(1);
  });

  it('drops the previous page when the next response is malformed', async () => {
    const { result, rerender } = renderHook(({ ids }) => useStrengthMap(ids), {
      initialProps: { ids: ['a', 'b'] },
    });
    await waitFor(() => expect(result.current.size).toBe(2));

    mockClient.list.mockResolvedValue({ success: true, data: { rows: [] } });
    rerender({ ids: ['c'] });
    await waitFor(() => expect(result.current.size).toBe(0));
  });

  it('drops the previous page when the next request rejects', async () => {
    const { result, rerender } = renderHook(({ ids }) => useStrengthMap(ids), {
      initialProps: { ids: ['a', 'b'] },
    });
    await waitFor(() => expect(result.current.size).toBe(2));

    mockClient.list.mockRejectedValue(new Error('ipc down'));
    rerender({ ids: ['c'] });
    await waitFor(() => expect(result.current.size).toBe(0));
  });

  it('skips the call for an empty page and survives a failure', async () => {
    const empty = renderHook(() => useStrengthMap([]));
    expect(empty.result.current.size).toBe(0);
    expect(mockClient.list).not.toHaveBeenCalled();

    mockClient.list.mockResolvedValue({ success: false, error: 'x' });
    const failed = renderHook(() => useStrengthMap(['z']));
    await waitFor(() => expect(mockClient.list).toHaveBeenCalled());
    expect(failed.result.current.size).toBe(0);
  });
});
