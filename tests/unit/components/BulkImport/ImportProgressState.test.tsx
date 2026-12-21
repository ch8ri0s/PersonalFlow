import { describe, it, expect } from 'vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { ImportProgressState } from '../../../../src/renderer/src/components/BulkImport/components/ImportProgressState';

describe('ImportProgressState', () => {
  // camelCase — the shape bulkImportClient delivers to the renderer
  const defaultProgress = {
    processedRows: 50,
    successfulRows: 48,
    failedRows: 2,
    totalRows: 100,
  };

  const defaultOptions = {
    duplicate_handling: 'skip' as const,
    create_companies: true,
  };

  it('renders importing title with i18n', () => {
    render(
      <ImportProgressState
        progress={defaultProgress}
        percentage={50}
        estimatedTimeRemaining="1m"
        importOptions={defaultOptions}
      />
    );

    expect(screen.getByText('Importing Contacts...')).toBeInTheDocument();
  });

  it('renders rows processed with counts', () => {
    render(
      <ImportProgressState
        progress={defaultProgress}
        percentage={50}
        estimatedTimeRemaining="1m"
        importOptions={defaultOptions}
      />
    );

    expect(screen.getByText('50 of 100 rows processed')).toBeInTheDocument();
  });

  it('renders starting import text when progress and percent are unknown', () => {
    render(
      <ImportProgressState
        progress={null}
        percentage={null}
        estimatedTimeRemaining="--"
        importOptions={defaultOptions}
      />
    );

    expect(screen.getByText('Starting import...')).toBeInTheDocument();
  });

  it('shows a host percent as text when there are no row counts (Story 93.5)', () => {
    render(
      <ImportProgressState
        progress={null}
        percentage={40}
        estimatedTimeRemaining="--"
        importOptions={defaultOptions}
      />
    );

    expect(screen.getByText('40% of the rows imported')).toBeInTheDocument();
    expect(screen.queryByText('Starting import...')).not.toBeInTheDocument();
  });

  it('renders progress bar', () => {
    render(
      <ImportProgressState
        progress={defaultProgress}
        percentage={50}
        estimatedTimeRemaining="1m"
        importOptions={defaultOptions}
      />
    );

    expect(
      screen.getByTestId('import-execution-progress-bar')
    ).toBeInTheDocument();
  });

  it('renders percentage in progress circle', () => {
    render(
      <ImportProgressState
        progress={defaultProgress}
        percentage={50}
        estimatedTimeRemaining="1m"
        importOptions={defaultOptions}
      />
    );

    expect(screen.getByText('50%')).toBeInTheDocument();
  });

  it('applies custom data-testid', () => {
    render(
      <ImportProgressState
        progress={defaultProgress}
        percentage={50}
        estimatedTimeRemaining="1m"
        importOptions={defaultOptions}
        data-testid="custom"
      />
    );

    expect(screen.getByTestId('custom-progress')).toBeInTheDocument();
  });

  it('uses default data-testid when none provided', () => {
    render(
      <ImportProgressState
        progress={defaultProgress}
        percentage={50}
        estimatedTimeRemaining="1m"
        importOptions={defaultOptions}
      />
    );

    expect(screen.getByTestId('import-execution-progress')).toBeInTheDocument();
  });
});
