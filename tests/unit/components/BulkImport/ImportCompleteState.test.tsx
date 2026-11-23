import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ImportCompleteState } from '../../../../src/renderer/src/components/BulkImport/components/ImportCompleteState';

/**
 * ImportCompleteState (and ImportResultSummary / ErrorTable underneath)
 * consume the bulk-import:execute result AFTER the bulkImportClient
 * preload transform — camelCase keys (totalProcessed, rowNumber), not
 * the snake_case wire shape.
 */
describe('ImportCompleteState', () => {
  it('shows the totals from a camelCase result without errors', () => {
    render(
      <ImportCompleteState
        onViewContacts={vi.fn()}
        onImportAnother={vi.fn()}
        result={{
          totalProcessed: 10,
          successful: 10,
          failed: 0,
          errors: [],
        }}
      />
    );

    expect(
      screen.getByTestId('import-execution-complete-header').textContent
    ).toContain('Successfully imported 10 of 10');
    expect(
      screen.getByTestId('import-execution-complete-total').textContent
    ).toContain('10');
    expect(
      screen.getByTestId('import-execution-complete-success-rate').textContent
    ).toContain('100%');
    expect(
      screen.getByTestId('import-execution-complete-success')
    ).toBeInTheDocument();
  });

  it('shows the partial-failure warning and camelCase error rows', () => {
    render(
      <ImportCompleteState
        onViewContacts={vi.fn()}
        onImportAnother={vi.fn()}
        result={{
          totalProcessed: 10,
          successful: 8,
          failed: 2,
          errors: [
            { rowNumber: 3, error: 'Duplicate email' },
            { rowNumber: 7, error: 'Missing first name' },
          ],
        }}
      />
    );

    expect(
      screen.getByTestId('import-execution-complete-header').textContent
    ).toContain('Successfully imported 8 of 10');
    expect(
      screen.getByTestId('import-execution-complete-warning').textContent
    ).toContain('8 contacts imported, 2 failed');
    expect(
      screen.getByTestId('import-execution-complete-success-rate').textContent
    ).toContain('80%');

    const row3 = screen.getByTestId('import-execution-complete-error-row-3');
    expect(row3.textContent).toContain('#3');
    expect(row3.textContent).toContain('Duplicate email');
    expect(
      screen.getByTestId('import-execution-complete-error-row-7').textContent
    ).toContain('Missing first name');
  });

  it('leaves through the callbacks, never through window.location', () => {
    const onViewContacts = vi.fn();
    const onImportAnother = vi.fn();
    render(
      <ImportCompleteState
        onViewContacts={onViewContacts}
        onImportAnother={onImportAnother}
        result={{ totalProcessed: 1, successful: 1, failed: 0, errors: [] }}
      />
    );

    fireEvent.click(
      screen.getByTestId('import-execution-complete-view-contacts')
    );
    fireEvent.click(
      screen.getByTestId('import-execution-complete-import-another')
    );

    expect(onViewContacts).toHaveBeenCalledTimes(1);
    expect(onImportAnother).toHaveBeenCalledTimes(1);
  });
});
