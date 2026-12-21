// SPDX-License-Identifier: EUPL-1.2
/**
 * StreamlinedConfirmationDialog counts as a modal exactly while it renders —
 * `open && confirmationData` (Story 86.2).
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  StreamlinedConfirmationDialog,
  type ConfirmationData,
} from '../../../src/renderer/src/components/contact/StreamlinedConfirmationDialog';
import { useUIStore } from '../../../src/renderer/src/stores/uiStore';

const confirmationData: ConfirmationData = {
  message: 'A similar contact already exists.',
};

const renderDialog = (open: boolean, data: ConfirmationData | null) => (
  <StreamlinedConfirmationDialog
    open={open}
    confirmationData={data}
    confirmationTimer={null}
    isExecuting={false}
    onProceed={vi.fn()}
    onCancel={vi.fn()}
  />
);

const modalCount = () => useUIStore.getState().modalCount;

describe('StreamlinedConfirmationDialog — modal presence', () => {
  beforeEach(() => {
    useUIStore.setState({ modalCount: 0, layerCount: 0 });
  });

  it('counts while shown and releases on close and unmount', () => {
    const { rerender, unmount } = render(renderDialog(true, confirmationData));
    expect(
      screen.getByText('A similar contact already exists.')
    ).toBeInTheDocument();
    expect(modalCount()).toBe(1);

    rerender(renderDialog(false, confirmationData));
    expect(modalCount()).toBe(0);

    rerender(renderDialog(true, confirmationData));
    expect(modalCount()).toBe(1);

    unmount();
    expect(modalCount()).toBe(0);
  });

  it('does not count while open without data (nothing renders)', () => {
    render(renderDialog(true, null));

    expect(
      screen.queryByText('A similar contact already exists.')
    ).not.toBeInTheDocument();
    expect(modalCount()).toBe(0);
  });
});
