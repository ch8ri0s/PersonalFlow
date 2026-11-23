// SPDX-License-Identifier: EUPL-1.2
/**
 * The Undo button of a merge-history row hands its merge to `onUndoRequest`
 * without first selecting the row: the button stops propagation, so the
 * row's own click never fires.
 *
 * @vitest-environment happy-dom
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { MergeHistory } from '../../../../src/contracts/dedup/merge-operations.contract';

const merge: MergeHistory = {
  id: 'merge-1',
  source_entity_ids: ['contact-a', 'contact-b'],
  source_entity_type: 'Contact',
  target_entity_id: 'contact-merged',
  field_selections: {},
  relationship_handling: {
    emails: 'merge_all',
    phones: 'merge_all',
    companies: 'keep_primary',
  },
  merged_by: 'user-1',
  merged_at: '2026-02-10T10:00:00Z',
  merge_strategy: 'manual',
  is_undone: false,
  target_entity_name: 'Ada Lovelace',
};

const mergeOperations = vi.hoisted(() => ({
  mergeHistory: [] as unknown[],
  recentMerges: [] as unknown[],
  isLoading: false,
  error: null,
  totalCount: 1,
  hasMore: false,
  getMergeHistory: vi.fn(),
  getRecentMerges: vi.fn(),
  canUndoMerge: vi.fn().mockResolvedValue({ can_undo: true }),
  clearError: vi.fn(),
}));
mergeOperations.recentMerges = [merge];

vi.mock('../../../../src/renderer/src/hooks', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useMergeOperations: () => mergeOperations,
}));

import { MergeHistoryView } from '../../../../src/renderer/src/components/DuplicateManagement/MergeHistoryView';

describe('MergeHistoryView undo button', () => {
  it('passes the row merge to onUndoRequest and does not select the row', async () => {
    const onUndoRequest = vi.fn();
    const onSelectMerge = vi.fn();
    render(
      <MergeHistoryView
        onUndoRequest={onUndoRequest}
        onSelectMerge={onSelectMerge}
      />
    );

    fireEvent.click(
      await screen.findByTestId('merge-history-undo-button-merge-1')
    );

    expect(onUndoRequest).toHaveBeenCalledTimes(1);
    expect(onUndoRequest).toHaveBeenCalledWith(merge);
    expect(onSelectMerge).not.toHaveBeenCalled();
  });
});
