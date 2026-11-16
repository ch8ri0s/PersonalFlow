// SPDX-License-Identifier: EUPL-1.2
/**
 * useTasks (M9): list + mutate tasks through the typed client, refetching on
 * `kg:change` for tasks (AD-16).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

const { mockList, mockCreate, mockUpdate, mockDelete, subscribe } = vi.hoisted(
  () => ({
    mockList: vi.fn(),
    mockCreate: vi.fn(),
    mockUpdate: vi.fn(),
    mockDelete: vi.fn(),
    subscribe: vi.fn(),
  })
);

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  taskClient: {
    list: mockList,
    create: mockCreate,
    update: mockUpdate,
    delete: mockDelete,
  },
}));

vi.mock('../../../../src/renderer/src/services/UnifiedDataService', () => ({
  dataService: { subscribe },
}));

import { useTasks } from '../../../../src/renderer/src/hooks/domain/useTasks';

const task = (id: string, completedAt: number | null = null) => ({
  id,
  content: `Task ${id}`,
  dueAt: null,
  dueHasTime: false,
  completedAt,
  reminderAt: null,
  recordIds: [],
  bucket: 'none' as const,
});

let changeListener: ((changes: unknown[]) => void) | null = null;
const unsubscribe = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  changeListener = null;
  subscribe.mockImplementation((_type: string, cb: (c: unknown[]) => void) => {
    changeListener = cb;
    return unsubscribe;
  });
  mockList.mockResolvedValue({ success: true, data: [task('a')] });
});

describe('useTasks', () => {
  it('loads tasks with the local time zone and the given filters', async () => {
    const { result } = renderHook(() =>
      useTasks({ recordId: 'c1', includeCompleted: true })
    );
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.tasks.map((t) => t.id)).toEqual(['a']);
    expect(result.current.error).toBeNull();
    expect(mockList).toHaveBeenCalledWith({
      recordId: 'c1',
      includeCompleted: true,
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
  });

  it('reports an error and keeps the tasks it already had', async () => {
    const { result } = renderHook(() => useTasks());
    await waitFor(() => expect(result.current.loading).toBe(false));

    mockList.mockResolvedValue({ success: false, error: 'boom' });
    await act(async () => {
      await result.current.reload();
    });
    expect(result.current.error).toBe('boom');
    expect(result.current.tasks.map((t) => t.id)).toEqual(['a']);
  });

  it('reports a thrown call as an error', async () => {
    mockList.mockRejectedValue(new Error('ipc down'));
    const { result } = renderHook(() => useTasks());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe('ipc down');
    expect(result.current.tasks).toEqual([]);
  });

  it('refetches when a task changes, and unsubscribes on unmount', async () => {
    const { result, unmount } = renderHook(() => useTasks());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(subscribe).toHaveBeenCalledWith('task', expect.any(Function));

    mockList.mockResolvedValue({
      success: true,
      data: [task('a'), task('b')],
    });
    await act(async () => {
      changeListener?.([{ entityType: 'task', operation: 'created' }]);
    });
    await waitFor(() => expect(result.current.tasks).toHaveLength(2));

    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('a slow stale response never overwrites a newer one (latest wins)', async () => {
    let releaseFirst: (v: unknown) => void = () => {};
    mockList.mockReset();
    mockList.mockImplementationOnce(
      () => new Promise((resolve) => (releaseFirst = resolve))
    );
    mockList.mockResolvedValueOnce({ success: true, data: [task('new')] });

    const { result } = renderHook(() => useTasks());
    await act(async () => {
      await result.current.reload();
    });
    expect(result.current.tasks.map((t) => t.id)).toEqual(['new']);

    await act(async () => {
      releaseFirst({ success: true, data: [task('stale')] });
    });
    expect(result.current.tasks.map((t) => t.id)).toEqual(['new']);
  });

  describe('mutations', () => {
    it('toggleComplete completes an open task and reloads', async () => {
      mockUpdate.mockResolvedValue({ success: true, data: task('a', 5) });
      const { result } = renderHook(() => useTasks());
      await waitFor(() => expect(result.current.loading).toBe(false));

      let ok = false;
      await act(async () => {
        ok = await result.current.toggleComplete(task('a'));
      });
      expect(ok).toBe(true);
      expect(mockUpdate).toHaveBeenCalledWith({
        id: 'a',
        patch: { completed: true },
      });
      expect(mockList).toHaveBeenCalledTimes(2);
    });

    it('toggleComplete reopens a completed task', async () => {
      mockUpdate.mockResolvedValue({ success: true, data: task('a') });
      const { result } = renderHook(() => useTasks());
      await waitFor(() => expect(result.current.loading).toBe(false));
      await act(async () => {
        await result.current.toggleComplete(task('a', 99));
      });
      expect(mockUpdate).toHaveBeenCalledWith({
        id: 'a',
        patch: { completed: false },
      });
    });

    it('a failed update returns false and surfaces the error', async () => {
      mockUpdate.mockResolvedValue({ success: false, error: 'locked' });
      const { result } = renderHook(() => useTasks());
      await waitFor(() => expect(result.current.loading).toBe(false));

      let ok = true;
      await act(async () => {
        ok = await result.current.toggleComplete(task('a'));
      });
      expect(ok).toBe(false);
      expect(result.current.mutationError).toBe('locked');
    });

    it('remove deletes and reloads', async () => {
      mockDelete.mockResolvedValue({ success: true, data: { deleted: true } });
      const { result } = renderHook(() => useTasks());
      await waitFor(() => expect(result.current.loading).toBe(false));
      let ok = false;
      await act(async () => {
        ok = await result.current.remove('a');
      });
      expect(ok).toBe(true);
      expect(mockDelete).toHaveBeenCalledWith({ id: 'a' });
    });

    it('a failed delete returns false', async () => {
      mockDelete.mockResolvedValue({ success: false, error: 'nope' });
      const { result } = renderHook(() => useTasks());
      await waitFor(() => expect(result.current.loading).toBe(false));
      let ok = true;
      await act(async () => {
        ok = await result.current.remove('a');
      });
      expect(ok).toBe(false);
      expect(result.current.mutationError).toBe('nope');
    });
  });
});
