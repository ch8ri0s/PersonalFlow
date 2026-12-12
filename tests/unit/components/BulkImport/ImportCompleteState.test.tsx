import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ImportCompleteState } from '../../../../src/renderer/src/components/BulkImport/components/ImportCompleteState';

vi.mock('react-i18next', async () =>
  (await import('../../../helpers/realI18nMock')).realEnI18nModule()
);

/**
 * ImportCompleteState (and ImportResultSummary / ErrorTable underneath)
 * render the normalized CSV report (Story 93.5): added, merged, skipped,
 * failed, from `normalizeCsvImportResult`.
 */
const clean = {
  totalProcessed: 10,
  added: 7,
  merged: 2,
  skipped: 1,
  failed: 0,
  errors: [],
};

describe('ImportCompleteState', () => {
  it('shows added, merged and skipped from a clean report', () => {
    render(
      <ImportCompleteState
        onViewContacts={vi.fn()}
        onImportAnother={vi.fn()}
        result={clean}
      />
    );

    expect(
      screen.getByTestId('import-execution-complete-header')
    ).toHaveTextContent('Import finished10 rows processed');
    expect(
      screen.getByTestId('import-execution-complete-added')
    ).toHaveTextContent('Added7');
    expect(
      screen.getByTestId('import-execution-complete-merged')
    ).toHaveTextContent('Merged2');
    expect(
      screen.getByTestId('import-execution-complete-skipped')
    ).toHaveTextContent('Skipped1');
    expect(
      screen.getByTestId('import-execution-complete-failed')
    ).toHaveTextContent('Failed0');
    expect(
      screen.getByTestId('import-execution-complete-success')
    ).toHaveTextContent('7 contacts added.');
    expect(
      screen.queryByTestId('import-execution-complete-errors')
    ).not.toBeInTheDocument();
  });

  it('the counts are a valid definition list: each dt/dd group sits directly in the dl (Story 93.10)', () => {
    render(
      <ImportCompleteState
        onViewContacts={vi.fn()}
        onImportAnother={vi.fn()}
        result={clean}
      />
    );
    const list = screen.getByTestId('import-execution-complete-summary');
    expect(list.tagName).toBe('DL');
    const groups = Array.from(list.children);
    expect(groups).toHaveLength(4);
    for (const group of groups) {
      expect(group.tagName).toBe('DIV');
      expect(Array.from(group.children).map((child) => child.tagName)).toEqual([
        'DT',
        'DD',
      ]);
    }
    // The icon is decorative and inside the dd.
    const icon = groups[0].querySelector('dd svg');
    expect(icon).toHaveAttribute('aria-hidden', 'true');
  });

  it('says so when nothing new was added', () => {
    render(
      <ImportCompleteState
        onClose={vi.fn()}
        result={{ ...clean, added: 0, merged: 0, skipped: 10 }}
      />
    );
    expect(
      screen.getByTestId('import-execution-complete-success')
    ).toHaveTextContent('No new contacts were added.');
  });

  it('lists the failed rows with their reason', () => {
    render(
      <ImportCompleteState
        onViewContacts={vi.fn()}
        onImportAnother={vi.fn()}
        result={{
          ...clean,
          added: 5,
          failed: 2,
          errors: [
            { rowNumber: 3, error: 'Duplicate email' },
            { rowNumber: 7, error: '' },
          ],
        }}
      />
    );

    expect(
      screen.getByTestId('import-execution-complete-warning')
    ).toHaveTextContent('2 rows could not be imported');
    expect(
      screen.getByTestId('import-execution-complete-warning')
    ).toHaveTextContent('The other rows were imported.');
    expect(screen.getByText('2 errors')).toBeInTheDocument();
    const row3 = screen.getByTestId('import-execution-complete-error-row-3');
    expect(row3).toHaveTextContent('#3');
    expect(row3).toHaveTextContent('Duplicate email');
    expect(
      screen.getByTestId('import-execution-complete-error-row-7')
    ).toHaveTextContent('No reason given.');
  });

  it('page: leaves through "View contacts" and "Import another file"', () => {
    const onViewContacts = vi.fn();
    const onImportAnother = vi.fn();
    render(
      <ImportCompleteState
        onViewContacts={onViewContacts}
        onImportAnother={onImportAnother}
        result={clean}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'View contacts' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Import another file' })
    );

    expect(onViewContacts).toHaveBeenCalledTimes(1);
    expect(onImportAnother).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByTestId('import-execution-complete-close')
    ).not.toBeInTheDocument();
  });

  it('dialog: offers Close only, never "View contacts"', () => {
    const onClose = vi.fn();
    render(<ImportCompleteState onClose={onClose} result={clean} />);

    expect(screen.getAllByRole('button')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('every row failed: never says the other rows were imported', () => {
    render(
      <ImportCompleteState
        onClose={vi.fn()}
        result={{
          totalProcessed: 1,
          added: 0,
          merged: 0,
          skipped: 0,
          failed: 1,
          errors: [{ rowNumber: 1, error: 'bad' }],
        }}
      />
    );
    const warning = screen.getByTestId('import-execution-complete-warning');
    expect(warning).toHaveTextContent('No row was imported.');
    expect(warning).not.toHaveTextContent('The other rows were imported.');
  });

  it('focuses the report heading when it appears', () => {
    render(<ImportCompleteState onClose={vi.fn()} result={clean} />);
    expect(
      screen.getByRole('heading', { name: 'Import finished' })
    ).toHaveFocus();
  });
});
