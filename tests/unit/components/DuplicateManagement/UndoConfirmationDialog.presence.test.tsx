// SPDX-License-Identifier: EUPL-1.2
/**
 * UndoConfirmationDialog counts in `modalCount` only while it actually
 * renders — `open && merge` (Story 86.2).
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { UndoConfirmationDialog } from '../../../../src/renderer/src/components/DuplicateManagement/UndoConfirmationDialog';
import { useUIStore } from '../../../../src/renderer/src/stores/uiStore';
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

const renderDialog = (open: boolean, value: MergeHistory | null) => (
  <UndoConfirmationDialog
    open={open}
    merge={value}
    isUndoing={false}
    onConfirm={vi.fn()}
    onCancel={vi.fn()}
  />
);

const modalCount = () => useUIStore.getState().modalCount;

describe('UndoConfirmationDialog — modal presence', () => {
  beforeEach(() => {
    useUIStore.setState({ modalCount: 0, layerCount: 0 });
  });

  it('counts while open with a merge', () => {
    render(renderDialog(true, merge));

    expect(screen.getByTestId('undo-confirmation-dialog')).toBeInTheDocument();
    expect(modalCount()).toBe(1);
  });

  it('describes the undo with the number of entities it restores', () => {
    render(renderDialog(true, merge));

    expect(
      screen.getByText(
        'Are you sure you want to undo this merge? This will restore 2 original entities.'
      )
    ).toBeInTheDocument();
  });

  it('does not count while open without a merge (nothing renders)', () => {
    render(renderDialog(true, null));

    expect(
      screen.queryByTestId('undo-confirmation-dialog')
    ).not.toBeInTheDocument();
    expect(modalCount()).toBe(0);
  });

  it('does not count while closed', () => {
    render(renderDialog(false, merge));

    expect(modalCount()).toBe(0);
  });

  it('releases on close and on unmount', () => {
    const { rerender, unmount } = render(renderDialog(true, merge));
    expect(modalCount()).toBe(1);

    rerender(renderDialog(false, merge));
    expect(modalCount()).toBe(0);

    rerender(renderDialog(true, merge));
    expect(modalCount()).toBe(1);

    unmount();
    expect(modalCount()).toBe(0);
  });
});
