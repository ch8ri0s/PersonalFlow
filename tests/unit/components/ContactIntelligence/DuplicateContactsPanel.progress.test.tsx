// SPDX-License-Identifier: EUPL-1.2
/**
 * PERF-02 — the duplicate panel shows determinate scan progress.
 *
 * A cancel button is only actionable if the user can see how far the scan
 * has got, so an in-flight scan renders a real progress bar instead of the
 * indeterminate pulse alone.
 */

import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { render } from '../../../../src/utils/test-utils';
import DuplicateContactsPanel from '../../../../src/renderer/src/components/ContactIntelligence/DuplicateContactsPanel';

function renderPanel(
  overrides: Partial<React.ComponentProps<typeof DuplicateContactsPanel>> = {}
) {
  return render(
    <DuplicateContactsPanel
      duplicates={[]}
      isLoading={false}
      isScanning={false}
      mergeInProgress={null}
      scannedContactsCount={null}
      scanProgress={null}
      error={null}
      onLoadDuplicates={vi.fn()}
      onCancelScan={vi.fn()}
      onPreviewMerge={vi.fn()}
      onStartMerge={vi.fn()}
      {...overrides}
    />
  );
}

const PROGRESS_TESTID = 'intelligence-duplicates-panel-scan-progress';

describe('DuplicateContactsPanel — scan progress', () => {
  it('renders no progress bar while idle', () => {
    renderPanel();

    expect(screen.queryByTestId(PROGRESS_TESTID)).not.toBeInTheDocument();
  });

  it('renders no progress bar when scanning without a progress tick yet', () => {
    renderPanel({ isScanning: true, scanProgress: null });

    expect(screen.queryByTestId(PROGRESS_TESTID)).not.toBeInTheDocument();
  });

  it('renders a determinate progress bar for an in-flight scan', () => {
    renderPanel({
      isScanning: true,
      scanProgress: { percent: 42, stage: 'Compare' },
    });

    const container = screen.getByTestId(PROGRESS_TESTID);
    expect(container).toBeInTheDocument();

    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '42');
    expect(bar).toHaveAttribute('aria-valuemin', '0');
    expect(bar).toHaveAttribute('aria-valuemax', '100');
  });

  it('labels the progress bar for screen readers', () => {
    renderPanel({
      isScanning: true,
      scanProgress: { percent: 42, stage: 'Compare' },
    });

    expect(screen.getByRole('progressbar')).toHaveAccessibleName();
  });

  it('shows the current stage alongside the percentage', () => {
    renderPanel({
      isScanning: true,
      scanProgress: { percent: 42, stage: 'Compare' },
    });

    const status = screen.getByTestId(
      'intelligence-duplicates-panel-scan-progress-status'
    );
    expect(status).toHaveTextContent('Compare');
    expect(status).toHaveTextContent('42');
  });

  it('falls back to percentage only when the stage is unknown', () => {
    renderPanel({
      isScanning: true,
      scanProgress: { percent: 7, stage: null },
    });

    const status = screen.getByTestId(
      'intelligence-duplicates-panel-scan-progress-status'
    );
    expect(status).toHaveTextContent('7');
  });

  it('keeps the cancel button reachable while progress is shown', () => {
    renderPanel({
      isScanning: true,
      scanProgress: { percent: 42, stage: 'Compare' },
    });

    expect(
      screen.getByTestId('intelligence-duplicates-panel-cancel-button')
    ).toBeInTheDocument();
  });
});

describe('DuplicateContactsPanel — cancelled scan', () => {
  it('shows a cancelled state instead of "no duplicates found"', () => {
    renderPanel({ isCancelled: true });

    expect(
      screen.getByTestId('intelligence-duplicates-panel-cancelled')
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('intelligence-duplicates-panel-empty')
    ).not.toBeInTheDocument();
  });

  it('keeps the idle empty state when the scan simply found nothing', () => {
    renderPanel({ isCancelled: false });

    expect(
      screen.getByTestId('intelligence-duplicates-panel-empty')
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('intelligence-duplicates-panel-cancelled')
    ).not.toBeInTheDocument();
  });
});
