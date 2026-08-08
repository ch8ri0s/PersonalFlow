import { describe, it, expect } from 'vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { ProgressStats } from '../../../../src/renderer/src/components/BulkImport/components/ProgressStats';

describe('ProgressStats', () => {
  // camelCase — the shape bulkImportClient delivers to the renderer
  const defaultProgress = {
    processedRows: 75,
    successfulRows: 70,
    failedRows: 5,
  };

  it('renders all four stat cards', () => {
    render(
      <ProgressStats
        progress={defaultProgress}
        estimatedTimeRemaining="2m 30s"
      />
    );

    expect(
      screen.getByTestId('import-execution-progress-stats')
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('import-execution-progress-processed')
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('import-execution-progress-successful')
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('import-execution-progress-failed')
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('import-execution-progress-time-left')
    ).toBeInTheDocument();
  });

  it('displays i18n labels for stat cards', () => {
    render(
      <ProgressStats
        progress={defaultProgress}
        estimatedTimeRemaining="2m 30s"
      />
    );

    expect(screen.getByText('Processed')).toBeInTheDocument();
    expect(screen.getByText('Successful')).toBeInTheDocument();
    expect(screen.getByText('Failed')).toBeInTheDocument();
    expect(screen.getByText('Time Left')).toBeInTheDocument();
  });

  it('displays correct progress values', () => {
    render(
      <ProgressStats
        progress={defaultProgress}
        estimatedTimeRemaining="1m 15s"
      />
    );

    expect(screen.getByText('75')).toBeInTheDocument();
    expect(screen.getByText('70')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('1m 15s')).toBeInTheDocument();
  });

  it('applies custom data-testid', () => {
    render(
      <ProgressStats
        progress={defaultProgress}
        estimatedTimeRemaining="0s"
        data-testid="custom-stats"
      />
    );

    expect(screen.getByTestId('custom-stats')).toBeInTheDocument();
  });
});
