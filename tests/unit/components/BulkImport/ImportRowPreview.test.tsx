/**
 * @vitest-environment happy-dom
 *
 * DW-1132 — ImportRowPreview's list limits and fallbacks.
 */
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  ImportRowPreview,
  MAX_PREVIEW_ROWS,
} from '../../../../src/renderer/src/components/BulkImport/components/ImportRowPreview';
import type { PreviewRow } from '../../../../src/renderer/src/components/BulkImport/importPreview';

vi.mock('react-i18next', async () =>
  (await import('../../../helpers/realI18nMock')).realEnI18nModule()
);

const row = (rowNumber: number, overrides: Partial<PreviewRow> = {}) =>
  ({
    rowNumber,
    name: `Person ${rowNumber}`,
    email: null,
    action: 'create',
    match: null,
    sameAsRow: null,
    errors: [],
    warnings: [],
    repeatedInFile: false,
    ...overrides,
  }) satisfies PreviewRow;

describe('ImportRowPreview (DW-1132)', () => {
  it('says every row is new when no row needs a look', () => {
    render(<ImportRowPreview rows={[row(1), row(2)]} />);
    expect(screen.getByTestId('import-preview-all-new')).toHaveTextContent(
      'Every row creates a new contact.'
    );
    expect(screen.queryByTestId('import-preview-table')).toBeNull();
  });

  it('lists at most MAX_PREVIEW_ROWS rows and says how many it left out', () => {
    const rows = Array.from({ length: MAX_PREVIEW_ROWS + 50 }, (_, i) =>
      row(i + 1)
    );
    render(<ImportRowPreview rows={rows} />);
    fireEvent.click(screen.getByTestId('import-preview-show-all'));

    expect(
      screen.getByTestId('import-preview-table').querySelectorAll('tbody tr')
    ).toHaveLength(MAX_PREVIEW_ROWS);
    expect(
      screen.getByText(
        `Showing the first ${MAX_PREVIEW_ROWS} of ${MAX_PREVIEW_ROWS + 50} rows.`
      )
    ).toBeInTheDocument();
  });

  it('names a row by its email, or says it has no name, and notes a repeat in the file', () => {
    render(
      <ImportRowPreview
        rows={[
          row(1, { name: null, email: 'only@x.io', repeatedInFile: true }),
          row(2, {
            name: null,
            email: null,
            action: 'skip',
            match: { id: 'c', name: null, email: 'c@x.io' },
          }),
        ]}
      />
    );
    expect(screen.getByTestId('import-preview-row-1')).toHaveTextContent(
      'only@x.io'
    );
    expect(screen.getByTestId('import-preview-row-1')).toHaveTextContent(
      'This email appears more than once in the file.'
    );
    expect(screen.getByTestId('import-preview-row-2')).toHaveTextContent(
      '(no name)'
    );
    expect(screen.getByTestId('import-preview-outcome-2')).toHaveTextContent(
      'Skipped: c@x.io already exists'
    );
  });

  it('names the earlier row a repeat matches, and shows a not-enforced problem as a note', () => {
    render(
      <ImportRowPreview
        rows={[
          row(3, { action: 'skip', sameAsRow: 1 }),
          row(4, { action: 'update', sameAsRow: 1 }),
          row(5, { action: 'create', sameAsRow: 1 }),
          row(6, {
            warnings: [
              {
                rowNumber: 6,
                fieldName: 'phone',
                errorType: 'invalid_format',
                errorMessage: 'Invalid phone number format',
              },
            ],
          }),
        ]}
      />
    );
    for (const n of [3, 4, 5]) {
      expect(
        screen.getByTestId(`import-preview-outcome-${n}`)
      ).toHaveTextContent(/row 1/);
    }
    // Known problems read in the UI language, not main's English text.
    expect(screen.getByTestId('import-preview-warning-6')).toHaveTextContent(
      'Saved as written: the phone number is not valid'
    );
  });

  it("falls back to main's message for a problem it has no wording for", () => {
    render(
      <ImportRowPreview
        rows={[
          row(2, {
            action: 'error',
            errors: [
              {
                rowNumber: 2,
                fieldName: 'website',
                errorType: 'something_new',
                errorMessage: 'Website is blocked',
              },
            ],
          }),
        ]}
      />
    );
    expect(screen.getByTestId('import-preview-outcome-2')).toHaveTextContent(
      'Error: Website is blocked'
    );
  });

  it('a one-row file has no in-file repeats, so no note about them', () => {
    render(<ImportRowPreview rows={[row(1)]} />);
    expect(screen.queryByTestId('import-preview-in-file-note')).toBeNull();
  });

  it('says that near-duplicates inside the file are not forecast (DW-1297)', () => {
    render(<ImportRowPreview rows={[row(1), row(2)]} />);
    expect(screen.getByTestId('import-preview-in-file-note')).toHaveTextContent(
      'Other near-duplicates inside the file'
    );
  });

  it('the scrolling table is a labelled region that takes keyboard focus', () => {
    render(<ImportRowPreview rows={[row(1, { action: 'skip' })]} />);
    const region = screen.getByRole('region', {
      name: 'Rows and what the import does with each',
    });
    expect(region).toHaveAttribute('tabindex', '0');
  });
});
