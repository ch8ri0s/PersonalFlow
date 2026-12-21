// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge success toast: opt-in Undo button.
 *
 * The button appears only when the caller passes `onUndone` with a merge
 * history id (undo is keyed by that id; the N-way path passes an entity id
 * and must not get a button). Clicking it undoes the merge, announces the
 * restore and lets the caller reload; a failed undo shows an error instead.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';

const toast = vi.hoisted(() => ({
  success: vi.fn(),
  successWithUndo: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
  loading: vi.fn(),
  dismiss: vi.fn(),
}));
const undoMerge = vi.hoisted(() => vi.fn());

vi.mock('../../../../src/renderer/src/hooks', () => ({
  useToast: () => toast,
  useTranslation: () => ({ t: (key: string) => `t:${key}` }),
}));
vi.mock(
  '../../../../src/renderer/src/hooks/mergeOperations/useMergeUndo',
  () => ({ useMergeUndo: () => ({ undoMerge }) })
);

import { useMergeNotifications } from '../../../../src/renderer/src/components/DuplicateManagement/useMergeNotifications';

/** Click the toast's Undo button: run the callback it was given. */
const clickUndo = async () => {
  const onUndo = toast.successWithUndo.mock.calls[0][1] as () => Promise<void>;
  await onUndo();
};

describe('useMergeNotifications — Undo on the merge success toast', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows a plain success toast when no onUndone is given', () => {
    const { result } = renderHook(() => useMergeNotifications());

    result.current.showMergeSuccess({
      mergedCount: 2,
      canUndo: true,
      mergeHistoryId: 'mh-1',
    });

    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.successWithUndo).not.toHaveBeenCalled();
  });

  it('shows no Undo button without a merge history id', () => {
    const { result } = renderHook(() => useMergeNotifications());

    result.current.showMergeSuccess({ mergedCount: 2, onUndone: vi.fn() });

    expect(toast.successWithUndo).not.toHaveBeenCalled();
  });

  it('offers Undo, which undoes the merge, announces it and calls onUndone', async () => {
    undoMerge.mockResolvedValue({
      restored_entities: [{ id: 'a' }, { id: 'b' }],
    });
    const onUndone = vi.fn();
    const { result } = renderHook(() => useMergeNotifications());

    result.current.showMergeSuccess({
      mergedCount: 2,
      canUndo: true,
      mergeHistoryId: 'mh-1',
      onUndone,
    });

    expect(toast.successWithUndo).toHaveBeenCalledWith(
      '2 records merged successfully',
      expect.any(Function),
      expect.objectContaining({ undoLabel: 't:merge.success.undo' })
    );

    await clickUndo();

    expect(undoMerge).toHaveBeenCalledWith('mh-1');
    expect(toast.success).toHaveBeenCalledWith(
      '2 records restored',
      expect.anything()
    );
    expect(onUndone).toHaveBeenCalledTimes(1);
  });

  it('reports a failed undo and does not call onUndone', async () => {
    undoMerge.mockResolvedValue(null);
    const onUndone = vi.fn();
    const { result } = renderHook(() => useMergeNotifications());

    result.current.showMergeSuccess({
      mergedCount: 2,
      mergeHistoryId: 'mh-1',
      onUndone,
    });
    await clickUndo();

    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(onUndone).not.toHaveBeenCalled();
  });
});
