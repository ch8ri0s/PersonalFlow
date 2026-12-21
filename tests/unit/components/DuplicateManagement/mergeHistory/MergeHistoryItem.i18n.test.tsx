// SPDX-License-Identifier: EUPL-1.2
/**
 * The merge-history card speaks through the translations: title, badges,
 * counts, undo state and the card's single accessible name.
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '../../../../../src/utils/test-utils';

import { MergeHistoryItem } from '../../../../../src/renderer/src/components/DuplicateManagement/components/mergeHistory/MergeHistoryItem';
import { MergeHistoryPagination } from '../../../../../src/renderer/src/components/DuplicateManagement/components/mergeHistory/MergeHistoryPagination';
import { formatListWithEllipsis } from '../../../../../src/renderer/src/components/DuplicateManagement/components/mergeHistory/formatters';
import type { MergeHistory } from '../../../../../contracts/dedup/merge-operations.contract';

function buildMerge(overrides: Partial<MergeHistory> = {}): MergeHistory {
  return {
    id: 'merge-1',
    source_entity_type: 'Contact',
    source_entity_ids: ['a', 'b'],
    source_entity_names: ['Ada', 'Ada L.', 'A. Lovelace', 'Lovelace'],
    target_entity_id: 'a',
    target_entity_name: 'Ada Lovelace',
    merge_strategy: 'manual',
    merged_at: '2026-01-05T10:00:00.000Z',
    merged_by: '',
    is_undone: false,
    field_selections: { email: 'a', phone: 'b' },
    ...overrides,
  } as MergeHistory;
}

function renderItem(merge: MergeHistory, canUndo = true) {
  const onUndoClick = vi.fn();
  const onSelectMerge = vi.fn();
  render(
    <MergeHistoryItem
      merge={merge}
      canUndo={canUndo}
      onUndoClick={onUndoClick}
      onSelectMerge={onSelectMerge}
    />
  );
  return { onUndoClick, onSelectMerge };
}

describe('MergeHistoryItem', () => {
  it('renders a completed merge from the translations', () => {
    renderItem(buildMerge());

    const card = screen.getByTestId('merge-history-item-merge-1');
    expect(card).toHaveTextContent('Contact Merge: Ada Lovelace');
    expect(card).toHaveTextContent('Completed');
    expect(card).toHaveTextContent('Manual');
    expect(card).toHaveTextContent('Unknown user');
    expect(card).toHaveTextContent('2 entities merged');
    expect(card).toHaveTextContent('Ada, Ada L., A. Lovelace +1 more');
    expect(card).toHaveTextContent('Merged into: Ada Lovelace');
    expect(card).toHaveTextContent('Fields merged: 2 fields');
  });

  it('gives the card one accessible name carrying status and count', () => {
    renderItem(buildMerge());

    const open = screen.getByTestId('merge-history-open-merge-1');
    expect(open.tagName).toBe('BUTTON');
    expect(
      screen.getByTestId('merge-history-item-merge-1')
    ).not.toHaveAttribute('role');
    expect(open.getAttribute('aria-label')).toMatch(
      /^Merge into Ada Lovelace from .+, completed, 2 entities merged\./
    );
  });

  it('undoes without selecting the card', () => {
    const { onUndoClick, onSelectMerge } = renderItem(buildMerge());

    const undo = screen.getByTestId('merge-history-undo-button-merge-1');
    expect(undo).toHaveTextContent('Undo');
    expect(undo).toHaveAttribute('aria-label', 'Undo this merge operation');
    fireEvent.click(undo);

    expect(onUndoClick).toHaveBeenCalledWith('merge-1');
    expect(onSelectMerge).not.toHaveBeenCalled();
  });

  it('opens the merge through a real button that does not contain Undo', () => {
    const { onSelectMerge } = renderItem(buildMerge());

    const open = screen.getByTestId('merge-history-open-merge-1');
    expect(open).not.toContainElement(
      screen.getByTestId('merge-history-undo-button-merge-1')
    );
    fireEvent.click(open);

    expect(onSelectMerge).toHaveBeenCalledTimes(1);
  });

  it('describes an undone merge: who, when and why', () => {
    renderItem(
      buildMerge({
        is_undone: true,
        undone_at: '2026-01-06T10:00:00.000Z',
        undone_by: 'olivier',
        undo_reason: 'Wrong person',
        target_entity_name: undefined,
        merge_strategy: 'bulk_import',
        source_entity_names: undefined,
      })
    );

    const card = screen.getByTestId('merge-history-item-merge-1');
    expect(card).toHaveTextContent('Contact Merge');
    expect(card).toHaveTextContent('bulk_import');
    expect(card).toHaveTextContent(/Undone on .+ by olivier/);
    expect(card).toHaveTextContent('Reason: Wrong person');
    expect(
      screen
        .getByTestId('merge-history-open-merge-1')
        .getAttribute('aria-label')
    ).toMatch(/^Merge into unknown entity from .+, undone,/);
    expect(
      screen.getByTestId('merge-history-undone-badge-merge-1')
    ).toHaveAttribute('aria-label', 'This merge has been undone');
  });

  it('says so when a merge can no longer be undone', () => {
    renderItem(buildMerge({ merge_strategy: 'auto' }), false);

    expect(
      screen.getByTestId('merge-history-undo-unavailable-merge-1')
    ).toHaveTextContent('Undo not available');
    expect(screen.getByText('Automatic')).toBeInTheDocument();
  });
});

describe('MergeHistoryPagination', () => {
  it('shows the range and translated controls', () => {
    const onNextPage = vi.fn();
    render(
      <MergeHistoryPagination
        currentPage={1}
        pageSize={20}
        totalCount={45}
        hasMore
        isLoading={false}
        onPreviousPage={vi.fn()}
        onNextPage={onNextPage}
      />
    );

    expect(screen.getByTestId('merge-history-pagination')).toHaveTextContent(
      '21–40 of 45'
    );
    expect(
      screen.getByTestId('merge-history-pagination-prev')
    ).toHaveTextContent('Previous');
    fireEvent.click(screen.getByTestId('merge-history-pagination-next'));
    expect(onNextPage).toHaveBeenCalledTimes(1);
  });
});

describe('formatListWithEllipsis', () => {
  it('lists everything when it fits and counts the rest otherwise', () => {
    expect(formatListWithEllipsis(['a', 'b'])).toBe('a, b');
    expect(formatListWithEllipsis(['a', 'b', 'c'], 2)).toBe('a, b +1');
  });
});
