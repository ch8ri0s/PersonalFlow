/**
 * @vitest-environment happy-dom
 *
 * Story 93.5 — the shared flow in dialog mode (only `onPhaseChange` and
 * `onClose`): a CSV upload of 400 rows driven to execution reports
 * importing{csv, 400} then done{csv, added 3}, and the report gets Close but
 * neither "Import another file" nor "View contacts". The step components are
 * stubs; the wizard and the flow are real.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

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
              csvColumnName: 'a',
              mappedToField: 'firstName',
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
vi.mock(
  '../../../../src/renderer/src/components/BulkImport/ValidationResults',
  () => ({
    ValidationResults: ({
      validationResult,
      onStartValidation,
      onProceedToImport,
    }: {
      validationResult: unknown;
      onStartValidation: () => void;
      onProceedToImport: () => void;
    }) => (
      <div>
        <button onClick={onStartValidation}>validate</button>
        {validationResult ? (
          <button onClick={onProceedToImport}>proceed</button>
        ) : null}
      </div>
    ),
  })
);
vi.mock(
  '../../../../src/renderer/src/components/BulkImport/ImportOptionsPanel',
  () => ({
    ImportOptionsPanel: ({
      onOptionsConfigured,
    }: {
      onOptionsConfigured: (options: unknown) => void;
    }) => (
      <button
        onClick={() =>
          onOptionsConfigured({
            duplicate_handling: 'skip',
            create_companies: false,
          })
        }
      >
        start import
      </button>
    ),
  })
);
vi.mock(
  '../../../../src/renderer/src/components/BulkImport/ImportExecution',
  () => ({
    ImportExecution: (props: {
      onStatusChange: (status: unknown) => void;
      onClose?: () => void;
      onViewContacts?: () => void;
      onImportAnother?: () => void;
    }) => (
      <div
        data-testid="execution"
        data-actions={[
          props.onClose && 'close',
          props.onViewContacts && 'view-contacts',
          props.onImportAnother && 'import-another',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <button onClick={() => props.onStatusChange({ status: 'importing' })}>
          importing
        </button>
        <button
          onClick={() =>
            props.onStatusChange({
              status: 'done',
              report: {
                sessionId: 's',
                totalProcessed: 400,
                added: 3,
                merged: 0,
                skipped: 397,
                failed: 0,
                errors: [],
              },
            })
          }
        >
          done
        </button>
      </div>
    ),
  })
);

import { ContactImportFlow } from '../../../../src/renderer/src/components/BulkImport/ContactImportFlow';

const invoke = () => window.kg.invoke as ReturnType<typeof vi.fn>;
const click = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }));

describe('ContactImportFlow (dialog mode)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    invoke().mockImplementation((channel: string) => {
      if (channel === 'bulk-import:upload-csv') {
        return Promise.resolve({
          success: true,
          data: {
            session_id: 'session-1',
            parse_result: {
              filename: 'people.csv',
              total_rows: 400,
              preview_rows: [{ a: '1' }],
            },
          },
        });
      }
      if (channel === 'bulk-import:validate') {
        return Promise.resolve({
          success: true,
          data: {
            session_id: 'session-1',
            valid_count: 400,
            error_count: 0,
            duplicate_count: 0,
            errors: [],
            validated_at: '2026-12-11',
          },
        });
      }
      return Promise.resolve({ success: true, data: {} });
    });
  });

  it('maps the CSV statuses to phases and gives the report Close only', async () => {
    const onPhaseChange = vi.fn();
    const onClose = vi.fn();
    render(
      <ContactImportFlow onPhaseChange={onPhaseChange} onClose={onClose} />
    );

    click('upload');
    await screen.findByRole('button', { name: 'confirm mappings' });
    click('confirm mappings');
    await screen.findByRole('button', { name: 'validate' });
    click('validate');
    await screen.findByRole('button', { name: 'proceed' });
    click('proceed');
    click('start import');

    const execution = await screen.findByTestId('execution');
    expect(execution).toHaveAttribute('data-actions', 'close');
    click('importing');
    click('done');

    await waitFor(() =>
      expect(onPhaseChange.mock.calls).toEqual([
        [{ kind: 'importing', format: 'csv', totalRows: 400 }],
        [{ kind: 'done', format: 'csv', added: 3 }],
      ])
    );
  });
});
