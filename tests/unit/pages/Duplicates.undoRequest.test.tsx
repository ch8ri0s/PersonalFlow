// SPDX-License-Identifier: EUPL-1.2
/**
 * The merge history's Undo button opens the undo dialog for that merge, with
 * no prior row selection.
 *
 * @vitest-environment happy-dom
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

const stable = vi.hoisted(() => ({
  detection: { dismiss: vi.fn(), markReviewed: vi.fn() },
  merge: {
    executeMerge: vi.fn(),
    undoMerge: vi.fn(),
    validationResult: null,
    isLoading: false,
  },
  undo: { canUndoMerge: vi.fn().mockResolvedValue({ can_undo: true }) },
  notifications: {},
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
  DuplicateListView: () => null,
  SideBySideComparisonView: () => null,
  MergeReviewPanel: () => null,
  NWayMergeView: () => null,
  MergeHistoryView: ({
    onUndoRequest,
  }: {
    onUndoRequest: (merge: { id: string }) => void;
  }) => (
    <button type="button" onClick={() => onUndoRequest({ id: 'merge-1' })}>
      undo-merge-1
    </button>
  ),
  UndoConfirmationDialog: ({
    open,
    merge,
  }: {
    open: boolean;
    merge: { id: string } | null;
  }) => (open ? <div role="dialog">undo:{merge?.id}</div> : null),
}));

import Duplicates from '../../../src/renderer/src/pages/Duplicates';

describe('Duplicates page — undo request', () => {
  it('opens the undo dialog for the requested merge', () => {
    render(
      <MemoryRouter initialEntries={['/duplicates?tab=history']}>
        <Duplicates />
      </MemoryRouter>
    );
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByText('undo-merge-1'));

    expect(screen.getByRole('dialog')).toHaveTextContent('undo:merge-1');
  });
});
