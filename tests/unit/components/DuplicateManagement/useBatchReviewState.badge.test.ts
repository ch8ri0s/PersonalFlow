// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * DW-344: each batch-review resolution tells the rail badge once it commits.
 */
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const notify = vi.hoisted(() => vi.fn());
const markReviewed = vi.hoisted(() => vi.fn());
const dismiss = vi.hoisted(() => vi.fn());
const executeMerge = vi.hoisted(() => vi.fn());

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  useParams: () => ({}),
}));
vi.mock(
  '../../../../src/renderer/src/hooks/domain/duplicateQueueSignal',
  () => ({ notifyDuplicateQueueChanged: notify })
);
vi.mock('../../../../src/renderer/src/hooks', () => ({
  useDuplicateDetection: () => ({
    batchSession: { id: 'b1' },
    currentBatchGroup: { id: 'g1' },
    isLoading: false,
    error: null,
    getBatchQueue: vi.fn(),
    markReviewed,
    dismiss,
    nextBatchGroup: vi.fn(),
    previousBatchGroup: vi.fn(),
    recordBatchDecision: vi.fn(),
    endBatchSession: vi.fn(),
    clearError: vi.fn(),
  }),
  useMergeOperations: () => ({
    executeMerge,
    isLoading: false,
    error: null,
    validationResult: null,
    clearError: vi.fn(),
  }),
}));

import { useBatchReviewState } from '../../../../src/renderer/src/components/DuplicateManagement/hooks/useBatchReviewState';

describe('useBatchReviewState — badge signal (DW-344)', () => {
  beforeEach(() => {
    notify.mockReset();
    markReviewed.mockReset().mockResolvedValue(undefined);
    dismiss.mockReset().mockResolvedValue(undefined);
    executeMerge.mockReset().mockResolvedValue({ merge_history_id: 'm1' });
  });

  it('notifies after a skip, a dismiss and a merge commit', async () => {
    const { result } = renderHook(() => useBatchReviewState({}));

    await act(async () => {
      result.current.handleSkip();
    });
    expect(notify).toHaveBeenCalledTimes(1);

    await act(async () => {
      result.current.handleDismiss();
    });
    expect(notify).toHaveBeenCalledTimes(2);

    await act(async () => {
      await result.current.handleMerge('a', ['b'], {} as never, {} as never);
    });
    expect(notify).toHaveBeenCalledTimes(3);
  });

  it('does not notify before the resolution resolves', () => {
    dismiss.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useBatchReviewState({}));
    act(() => {
      result.current.handleDismiss();
    });
    expect(notify).not.toHaveBeenCalled();
  });
});
