// SPDX-License-Identifier: EUPL-1.2
/**
 * PERF-02 — the Duplicates page can cancel a scan and see how far it got.
 *
 * The find-all scan is the same main-process job Contact Intelligence runs,
 * so this surface needs the same escape hatch instead of a refresh button
 * that only goes grey for the duration.
 */

import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { render } from '../../../../src/utils/test-utils';
import { DuplicateListFilters } from '../../../../src/renderer/src/components/DuplicateManagement/components/DuplicateListControls';

const CANCEL_TESTID = 'duplicates-list-cancel-button';
const PROGRESS_TESTID = 'duplicates-list-scan-progress';

function renderFilters(
  overrides: Partial<React.ComponentProps<typeof DuplicateListFilters>> = {}
) {
  const onCancelScan = vi.fn();
  const utils = render(
    <DuplicateListFilters
      statusFilter="all"
      entityTypeFilter="all"
      confidenceMin={0.7}
      isLoading={false}
      totalCount={0}
      scanProgress={null}
      onStatusFilterChange={vi.fn()}
      onEntityTypeFilterChange={vi.fn()}
      onConfidenceChange={vi.fn()}
      onScan={vi.fn()}
      onCancelScan={onCancelScan}
      {...overrides}
    />
  );
  return { ...utils, onCancelScan };
}

describe('DuplicateListFilters — cancel and progress', () => {
  it('hides the cancel button while idle', () => {
    renderFilters();

    expect(screen.queryByTestId(CANCEL_TESTID)).not.toBeInTheDocument();
  });

  it('offers a cancel button during a scan', () => {
    renderFilters({ isLoading: true });

    expect(screen.getByTestId(CANCEL_TESTID)).toBeInTheDocument();
  });

  it('requests cancellation when the button is pressed', () => {
    const { onCancelScan } = renderFilters({ isLoading: true });

    fireEvent.click(screen.getByTestId(CANCEL_TESTID));

    expect(onCancelScan).toHaveBeenCalledTimes(1);
  });

  it('keeps the cancel button enabled while the scan button is disabled', () => {
    renderFilters({ isLoading: true });

    expect(screen.getByTestId(CANCEL_TESTID)).toBeEnabled();
    expect(screen.getByTestId('duplicates-list-refresh-button')).toBeDisabled();
  });

  it('renders determinate progress once the first tick arrives', () => {
    renderFilters({
      isLoading: true,
      scanProgress: { percent: 63, stage: 'Compare' },
    });

    expect(screen.getByTestId(PROGRESS_TESTID)).toBeInTheDocument();
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '63');
    expect(bar).toHaveAccessibleName();
  });

  it('shows no progress bar before the first tick', () => {
    renderFilters({ isLoading: true, scanProgress: null });

    expect(screen.queryByTestId(PROGRESS_TESTID)).not.toBeInTheDocument();
  });

  it('drops the progress bar once the scan ends', () => {
    renderFilters({
      isLoading: false,
      scanProgress: { percent: 63, stage: 'Compare' },
    });

    expect(screen.queryByTestId(PROGRESS_TESTID)).not.toBeInTheDocument();
  });

  it('renders without a cancel handler wired', () => {
    render(
      <DuplicateListFilters
        statusFilter="all"
        entityTypeFilter="all"
        confidenceMin={0.7}
        isLoading
        totalCount={0}
        onStatusFilterChange={vi.fn()}
        onEntityTypeFilterChange={vi.fn()}
        onConfidenceChange={vi.fn()}
        onScan={vi.fn()}
      />
    );

    expect(screen.queryByTestId(CANCEL_TESTID)).not.toBeInTheDocument();
  });
});
