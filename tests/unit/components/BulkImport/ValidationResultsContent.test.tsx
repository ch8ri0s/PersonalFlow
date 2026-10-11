import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { ValidationResultsContent } from '../../../../src/renderer/src/components/BulkImport/components/ValidationResultsContent';

/**
 * ValidationResultsContent consumes the validation result AFTER the
 * bulkImportClient preload transform — i.e. camelCase keys (validCount,
 * errorCount, ...), not the snake_case wire shape the backend emits.
 * Regression tests for the shape drift that left the wizard dead at the
 * validation step (blank banner count + permanently disabled proceed).
 */
describe('ValidationResultsContent', () => {
  const noop = () => undefined;

  const baseProps = {
    selectedErrorType: null,
    onSelectErrorType: noop,
    onDownloadErrorReport: noop,
    onProceedToImport: noop,
    onBack: noop,
  };

  const makeError = (rowNumber: number) => ({
    rowNumber,
    fieldName: 'email',
    errorType: 'invalid_format',
    errorMessage: `Row ${rowNumber} has an invalid email`,
  });

  it('shows the valid row count in the success banner and enables proceed', () => {
    render(
      <ValidationResultsContent
        {...baseProps}
        validationResult={{
          validCount: 10,
          errorCount: 0,
          duplicateCount: 0,
          errors: [],
        }}
      />
    );

    const banner = screen.getByTestId('validation-results-success');
    expect(banner.textContent).toContain('All 10 rows passed validation');

    const proceed = screen.getByTestId('validation-results-proceed');
    expect(proceed).toBeEnabled();
    expect(proceed.textContent).toBe('Next: Configure Import');
  });

  it('renders summary cards with camelCase counts', () => {
    render(
      <ValidationResultsContent
        {...baseProps}
        validationResult={{
          validCount: 7,
          errorCount: 2,
          duplicateCount: 1,
          errors: [makeError(2), makeError(5)],
        }}
      />
    );

    expect(
      screen.getByTestId('validation-results-total').textContent
    ).toContain('9');
    expect(
      screen.getByTestId('validation-results-valid').textContent
    ).toContain('7');
    expect(
      screen.getByTestId('validation-results-errors').textContent
    ).toContain('2');
    expect(
      screen.getByTestId('validation-results-duplicates').textContent
    ).toContain('1');
  });

  it('disables proceed when no rows are valid', () => {
    render(
      <ValidationResultsContent
        {...baseProps}
        validationResult={{
          validCount: 0,
          errorCount: 3,
          duplicateCount: 0,
          errors: [makeError(1), makeError(2), makeError(3)],
        }}
      />
    );

    expect(screen.getByTestId('validation-results-proceed')).toBeDisabled();
    const warning = screen.getByTestId('validation-results-warning');
    expect(warning.textContent).toContain('3 rows have errors');
    expect(warning.textContent).toContain('proceed with 0 valid rows');
  });

  it('shows the warning banner, valid-row proceed label, and error breakdown when some rows fail', () => {
    render(
      <ValidationResultsContent
        {...baseProps}
        validationResult={{
          validCount: 8,
          errorCount: 2,
          duplicateCount: 0,
          errors: [makeError(2), makeError(5)],
        }}
      />
    );

    const proceed = screen.getByTestId('validation-results-proceed');
    expect(proceed).toBeEnabled();
    expect(proceed.textContent).toBe('Configure Import (8 Valid Rows)');

    // ErrorBreakdownPanel + ErrorTable read camelCase error fields
    expect(
      screen.getByTestId('validation-results-error-breakdown')
    ).toBeInTheDocument();
    const row = screen.getByTestId('import-execution-complete-error-row-2');
    expect(row.textContent).toContain('#2');
    expect(row.textContent).toContain('Row 2 has an invalid email');

    // ErrorFilterButtons group by errorType
    expect(
      screen.getByTestId('validation-results-filter-invalid_format').textContent
    ).toContain('invalid_format (2)');
  });

  it('filters the error table by the selected error type', () => {
    const onSelectErrorType = vi.fn();
    render(
      <ValidationResultsContent
        {...baseProps}
        onSelectErrorType={onSelectErrorType}
        selectedErrorType="missing_required"
        validationResult={{
          validCount: 5,
          errorCount: 2,
          duplicateCount: 0,
          errors: [
            makeError(2),
            {
              rowNumber: 4,
              fieldName: 'firstName',
              errorType: 'missing_required',
              errorMessage: 'First name is required',
            },
          ],
        }}
      />
    );

    // Only the missing_required error remains in the table
    expect(
      screen.getByTestId('import-execution-complete-error-row-4')
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('import-execution-complete-error-row-2')
    ).toBeNull();

    fireEvent.click(screen.getByTestId('validation-results-filter-all'));
    expect(onSelectErrorType).toHaveBeenCalledWith(null);
  });
});
