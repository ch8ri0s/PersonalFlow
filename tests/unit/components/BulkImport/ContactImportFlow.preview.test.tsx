/**
 * @vitest-environment happy-dom
 *
 * DW-1132 — the shared import flow's duplicate preview, cancel and stop,
 * with the REAL wizard, validation step, options panel and row preview
 * (only the file chooser and the mapping table are stubs) over the real
 * typed client; `window.kg.invoke` answers per channel in the snake_case
 * wire shape main sends.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';

vi.mock('react-i18next', async () =>
  (await import('../../../helpers/realI18nMock')).realEnI18nModule()
);
vi.mock(
  '../../../../src/renderer/src/components/BulkImport/ContactFileChooser',
  () => ({
    ContactFileChooser: ({
      onCsvSelected,
    }: {
      onCsvSelected: (file: File) => void;
    }) => (
      <button onClick={() => onCsvSelected(new File(['a\n1'], 'people.csv'))}>
        upload
      </button>
    ),
  })
);
vi.mock(
  '../../../../src/renderer/src/components/BulkImport/ColumnMappingInterface',
  () => ({
    ColumnMappingInterface: ({
      onMappingsConfigured,
    }: {
      onMappingsConfigured: (mappings: unknown[]) => void;
    }) => (
      <button
        onClick={() =>
          onMappingsConfigured([
            {
              csvColumnName: 'Email',
              mappedToField: 'email',
              confidence: 1,
              sampleValues: [],
            },
          ])
        }
      >
        confirm mappings
      </button>
    ),
  })
);

import { ContactImportFlow } from '../../../../src/renderer/src/components/BulkImport/ContactImportFlow';

const invoke = () => window.kg.invoke as ReturnType<typeof vi.fn>;

const VALIDATION = {
  session_id: 'session-1',
  valid_count: 3,
  error_count: 1,
  duplicate_count: 0,
  errors: [
    {
      row_number: 4,
      field_name: 'email',
      error_type: 'invalid_format',
      error_message: 'Invalid email format',
    },
  ],
  validated_at: '2026-12-13',
};

const DUPLICATES = {
  session_id: 'session-1',
  total_rows: 4,
  rows: [
    {
      row_number: 1,
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      match: { id: 'c-ada', name: 'Ada King', email: 'ada@example.com' },
      same_as_row: null,
    },
    {
      row_number: 2,
      name: 'Alan Turing',
      email: 'alan@x.io',
      match: null,
      same_as_row: null,
    },
    {
      row_number: 3,
      name: 'Grace Hopper',
      email: 'g@x.io',
      match: null,
      same_as_row: null,
    },
    {
      row_number: 4,
      name: 'Bad Row',
      email: 'nope',
      match: null,
      same_as_row: null,
    },
  ],
};

function answer(overrides: Record<string, unknown> = {}) {
  invoke().mockImplementation((channel: string) => {
    if (channel in overrides) return Promise.resolve(overrides[channel]);
    switch (channel) {
      case 'bulk-import:upload-csv':
        return Promise.resolve({
          success: true,
          data: {
            session_id: 'session-1',
            parse_result: {
              filename: 'people.csv',
              total_rows: 4,
              preview_rows: [{ Email: 'ada@example.com' }],
            },
          },
        });
      case 'bulk-import:validate':
        return Promise.resolve({ success: true, data: VALIDATION });
      case 'bulk-import:detect-duplicates':
        return Promise.resolve({ success: true, data: DUPLICATES });
      default:
        return Promise.resolve({ success: true, data: {} });
    }
  });
}

/** Upload → mapping → validation results. */
async function toValidated() {
  render(<ContactImportFlow onViewContacts={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'upload' }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'confirm mappings' })
  );
  fireEvent.click(await screen.findByTestId('validation-results-start'));
  await screen.findByTestId('validation-results-proceed');
}

const channelsCalled = () => invoke().mock.calls.map(([channel]) => channel);

describe('ContactImportFlow — duplicate preview, cancel, stop (DW-1132)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    answer();
  });

  it('checks the mapped rows against existing contacts with the same session and mappings as validate', async () => {
    await toValidated();

    const detect = invoke().mock.calls.find(
      ([channel]) => channel === 'bulk-import:detect-duplicates'
    )!;
    const validate = invoke().mock.calls.find(
      ([channel]) => channel === 'bulk-import:validate'
    )!;
    expect(detect[1]).toEqual({
      session_id: 'session-1',
      mappings: validate[1].mappings,
    });
    expect(
      screen.getByTestId('validation-results-existing-matches').textContent
    ).toBe(
      '1 row matches a contact you already have. You choose what happens to it in the next step.'
    );
  });

  it('previews each row under the chosen duplicate handling and follows a change of handling', async () => {
    await toValidated();
    fireEvent.click(screen.getByTestId('validation-results-proceed'));

    const preview = await screen.findByTestId('import-preview');
    // Default: skip duplicates.
    expect(
      within(preview).getByTestId('import-preview-outcome-1').textContent
    ).toBe('Skipped: Ada King already exists');
    expect(
      within(preview).getByTestId('import-preview-outcome-4').textContent
    ).toBe('Error: the email address is not valid');
    // Plain new rows are listed only on "Show all rows".
    expect(within(preview).queryByTestId('import-preview-row-2')).toBeNull();
    expect(
      within(preview).getByTestId('import-preview-count-create').textContent
    ).toBe('2 new contacts');
    expect(
      within(preview).getByTestId('import-preview-count-skip').textContent
    ).toBe('1 row skipped');
    expect(
      within(preview).getByTestId('import-preview-count-error').textContent
    ).toBe('1 row with errors');

    fireEvent.click(
      screen.getByTestId('import-options-panel-duplicate-update')
    );
    expect(
      within(preview).getByTestId('import-preview-outcome-1').textContent
    ).toBe('Updates Ada King');
    expect(
      within(preview).getByTestId('import-preview-count-update').textContent
    ).toBe('1 contact updated');

    fireEvent.click(
      screen.getByTestId('import-options-panel-duplicate-create-anyway')
    );
    expect(
      within(preview).getByTestId('import-preview-outcome-1').textContent
    ).toBe('New contact, although Ada King already exists');

    fireEvent.click(within(preview).getByTestId('import-preview-show-all'));
    expect(
      within(preview).getByTestId('import-preview-outcome-2').textContent
    ).toBe('New contact');
    // Rows are a real table with column headers.
    expect(
      within(preview)
        .getAllByRole('columnheader')
        .map((h) => h.textContent)
    ).toEqual(['Row', 'Contact', 'What happens']);
  });

  it('a failed duplicate check still lets the import go on, and says it could not check', async () => {
    answer({
      'bulk-import:detect-duplicates': {
        success: false,
        error: 'Search unavailable',
      },
    });
    await toValidated();
    expect(
      screen.queryByTestId('validation-results-existing-matches')
    ).toBeNull();

    fireEvent.click(screen.getByTestId('validation-results-proceed'));
    expect(
      await screen.findByTestId('import-preview-check-failed')
    ).toHaveTextContent('could not be checked against your contacts');
    expect(screen.queryByTestId('import-preview')).toBeNull();
    expect(screen.getByTestId('import-options-panel-submit')).toBeEnabled();
  });

  it('Cancel before the import goes back to the file chooser without importing', async () => {
    await toValidated();
    fireEvent.click(screen.getByTestId('validation-results-proceed'));
    await screen.findByTestId('import-preview');

    fireEvent.click(screen.getByRole('button', { name: 'Cancel import' }));

    expect(
      await screen.findByRole('button', { name: 'upload' })
    ).toBeInTheDocument();
    expect(channelsCalled()).not.toContain('bulk-import:execute');
    expect(screen.queryByTestId('csv-import-cancel')).toBeNull();
  });

  it('Stop during the import asks main to stop and the report says rows were not imported', async () => {
    let finishImport!: (value: unknown) => void;
    answer({
      'bulk-import:execute': new Promise((resolve) => {
        finishImport = resolve;
      }),
      'bulk-import:cancel-import': { success: true, data: { cancelled: true } },
    });
    await toValidated();
    fireEvent.click(screen.getByTestId('validation-results-proceed'));
    fireEvent.click(await screen.findByTestId('import-options-panel-submit'));

    const stop = await screen.findByTestId('import-execution-stop');
    expect(stop).toHaveTextContent('Stop import');
    // No "Cancel import" once rows are being written.
    expect(screen.queryByTestId('csv-import-cancel')).toBeNull();
    fireEvent.click(stop);

    await waitFor(() =>
      expect(invoke()).toHaveBeenCalledWith('bulk-import:cancel-import', {
        session_id: 'session-1',
      })
    );
    // The button stays focusable (aria-disabled, not disabled) and the
    // stop is announced in a status region; a second press sends nothing.
    const stopButton = screen.getByTestId('import-execution-stop');
    expect(stopButton).toHaveAttribute('aria-disabled', 'true');
    expect(stopButton).toBeEnabled();
    expect(
      screen.getByTestId('import-execution-stop-status')
    ).toHaveTextContent('Stopping…');
    expect(screen.getByTestId('import-execution-stop-status')).toHaveAttribute(
      'role',
      'status'
    );
    const cancelCalls = () =>
      invoke().mock.calls.filter(
        ([channel]) => channel === 'bulk-import:cancel-import'
      ).length;
    const before = cancelCalls();
    fireEvent.click(stopButton);
    expect(cancelCalls()).toBe(before);

    finishImport({
      success: true,
      data: {
        session_id: 'session-1',
        total_processed: 2,
        created: [{ id: 'a' }, { id: 'b' }],
        updated: [],
        merged: [],
        errors: [],
        cancelled: true,
      },
    });

    const stopped = await screen.findByTestId(
      'import-execution-complete-stopped'
    );
    expect(stopped).toHaveTextContent('You stopped the import');
    expect(stopped).toHaveTextContent(
      'Contacts saved before the stop are kept. The remaining rows were not imported.'
    );
    expect(
      screen.getByTestId('import-execution-complete-success')
    ).toHaveTextContent('2 contacts added.');
  });

  it('a stop that finds no running import leaves Stop usable', async () => {
    answer({
      'bulk-import:execute': new Promise(() => undefined),
      'bulk-import:cancel-import': {
        success: true,
        data: { cancelled: false },
      },
    });
    await toValidated();
    fireEvent.click(screen.getByTestId('validation-results-proceed'));
    fireEvent.click(await screen.findByTestId('import-options-panel-submit'));
    fireEvent.click(await screen.findByTestId('import-execution-stop'));

    await waitFor(() =>
      expect(screen.getByTestId('import-execution-stop')).toHaveAttribute(
        'aria-disabled',
        'false'
      )
    );
  });
});
