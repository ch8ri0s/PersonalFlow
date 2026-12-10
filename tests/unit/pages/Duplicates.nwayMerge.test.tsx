// SPDX-License-Identifier: EUPL-1.2
/**
 * A completed N-way merge resolves its duplicate group (like a two-record
 * merge does), so the group stops showing as pending once its members are
 * merged away.
 *
 * @vitest-environment happy-dom
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

const group = vi.hoisted(() => ({
  id: 'group-3',
  entity_type: 'Contact',
  members: [{ entity_id: 'e-1' }, { entity_id: 'e-2' }, { entity_id: 'e-3' }],
}));

const stable = vi.hoisted(() => ({
  detection: {
    dismiss: vi.fn(),
    markReviewed: vi.fn().mockResolvedValue(undefined),
  },
  merge: {
    executeMerge: vi.fn(),
    undoMerge: vi.fn(),
    validationResult: null,
    isLoading: false,
  },
  undo: { canUndoMerge: vi.fn().mockResolvedValue({ can_undo: true }) },
  notifications: { showMergeSuccess: vi.fn() },
  sweep: { isSweeping: false, runSweep: vi.fn(), cancelSweep: vi.fn() },
  translation: { tDuplicates: (key: string) => key },
}));

vi.mock('../../../src/renderer/src/hooks', () => ({
  useDuplicateDetection: () => stable.detection,
  useMergeOperations: () => stable.merge,
  useTranslation: () => stable.translation,
}));
vi.mock('../../../src/renderer/src/hooks/mergeOperations/useMergeUndo', () => ({
  useMergeUndo: () => stable.undo,
}));
vi.mock(
  '../../../src/renderer/src/components/DuplicateManagement/useMergeNotifications',
  () => ({ useMergeNotifications: () => stable.notifications })
);
vi.mock(
  '../../../src/renderer/src/pages/duplicates/useHistoricalSweep',
  () => ({ useHistoricalSweep: () => stable.sweep })
);
vi.mock('../../../src/renderer/src/components/DuplicateManagement', () => ({
  DuplicateListView: ({
    onSelectGroup,
  }: {
    onSelectGroup: (g: typeof group) => void;
  }) => (
    <button type="button" onClick={() => onSelectGroup(group)}>
      open-group
    </button>
  ),
  SideBySideComparisonView: () => null,
  MergeReviewPanel: () => null,
  NWayMergeView: ({
    onMergeComplete,
  }: {
    onMergeComplete: (mergedEntityId: string) => void;
  }) => (
    <button type="button" onClick={() => onMergeComplete('e-1')}>
      finish-nway
    </button>
  ),
  MergeHistoryView: () => null,
  UndoConfirmationDialog: () => null,
}));

import Duplicates from '../../../src/renderer/src/pages/Duplicates';

describe('Duplicates page — N-way merge completion', () => {
  it('marks the merged group reviewed, then confirms and returns to the list', async () => {
    render(
      <MemoryRouter initialEntries={['/duplicates']}>
        <Duplicates />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByText('open-group'));
    fireEvent.click(screen.getByText('finish-nway'));

    await waitFor(() =>
      expect(stable.notifications.showMergeSuccess).toHaveBeenCalledWith({
        mergedCount: 3,
        canUndo: true,
        mergeHistoryId: 'e-1',
      })
    );
    expect(stable.detection.markReviewed).toHaveBeenCalledTimes(1);
    expect(stable.detection.markReviewed).toHaveBeenCalledWith(
      'group-3',
      'merge',
      'N-way merge into e-1'
    );
    // Back on the list.
    expect(screen.getByText('open-group')).toBeInTheDocument();
  });
});
