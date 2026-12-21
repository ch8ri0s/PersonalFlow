/**
 * @vitest-environment happy-dom
 *
 * ImportContacts Page Unit Tests
 *
 * Tests the CSV import workflow page:
 * - Step transitions (upload → mapping → validation → options → execution)
 * - Component rendering at each step
 * - IPC call verification
 * - Error handling
 *
 * Story: 10.1 - Import Contacts from CSV; 90.2 - export steps at the top
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import React from 'react';

// Must mock child components before importing the page
vi.mock(
  '../../../src/renderer/src/components/BulkImport/ContactFileChooser',
  () => ({
    ContactFileChooser: ({
      onCsvSelected,
      onVCardsSelected,
      isUploading,
      uploadError,
    }: {
      onCsvSelected: (file: File) => void;
      onVCardsSelected: (files: File[]) => void;
      isUploading?: boolean;
      uploadError?: string | null;
    }) => (
      <div data-testid="csv-upload-zone">
        <button
          data-testid="upload-file-button"
          onClick={() => onCsvSelected(new File(['a,b\n1,2'], 'test.csv'))}
          disabled={isUploading}
        >
          Upload
        </button>
        <button
          data-testid="choose-vcards-button"
          onClick={() =>
            onVCardsSelected([
              new File(['BEGIN:VCARD'], 'a.vcf'),
              new File(['BEGIN:VCARD'], 'b.vcf'),
            ])
          }
        >
          vCards
        </button>
        {isUploading && (
          <span data-testid="uploading-indicator">Uploading...</span>
        )}
        {uploadError && <span data-testid="upload-error">{uploadError}</span>}
      </div>
    ),
  })
);

vi.mock(
  '../../../src/renderer/src/components/BulkImport/VCardImportFlow',
  () => ({
    VCardImportFlow: ({
      files,
      onFilesChange,
      onExit,
      onViewContacts,
      onClose,
    }: {
      files: File[];
      onFilesChange: (files: File[]) => void;
      onExit: () => void;
      onViewContacts?: () => void;
      onClose?: () => void;
    }) => (
      <div
        data-testid="vcard-import-flow"
        data-view-contacts={onViewContacts ? 'yes' : 'no'}
        data-close={onClose ? 'yes' : 'no'}
      >
        <span data-testid="vcard-file-names">
          {files.map((f) => f.name).join(',')}
        </span>
        <button
          data-testid="vcard-remove-first"
          onClick={() => onFilesChange(files.slice(1))}
        >
          Remove
        </button>
        <button data-testid="vcard-back" onClick={onExit}>
          Back
        </button>
      </div>
    ),
  })
);

vi.mock(
  '../../../src/renderer/src/components/BulkImport/ColumnMappingInterface',
  () => ({
    ColumnMappingInterface: ({
      onMappingsConfigured,
      onBack,
    }: {
      csvColumns: string[];
      previewRows: any[];
      onMappingsConfigured: (mappings: any[]) => void;
      onBack: () => void;
    }) => (
      <div data-testid="column-mapping-interface">
        <button
          data-testid="confirm-mappings"
          onClick={() =>
            onMappingsConfigured([
              {
                csvColumnName: 'First Name',
                mappedToField: 'firstName',
                confidence: 100,
                sampleValues: ['John'],
              },
            ])
          }
        >
          Confirm
        </button>
        <button data-testid="mapping-back" onClick={onBack}>
          Back
        </button>
      </div>
    ),
  })
);

vi.mock(
  '../../../src/renderer/src/components/BulkImport/ValidationResults',
  () => ({
    ValidationResults: ({
      validationResult,
      onStartValidation,
      onDownloadErrorReport,
      onProceedToImport,
      onBack,
    }: {
      sessionId: string;
      validationResult: any;
      isValidating: boolean;
      onStartValidation: () => void;
      onDownloadErrorReport: () => void;
      onProceedToImport: () => void;
      onBack: () => void;
    }) => (
      <div
        data-testid="validation-results"
        data-has-result={validationResult ? 'yes' : 'no'}
      >
        <button data-testid="start-validation" onClick={onStartValidation}>
          Validate
        </button>
        <button
          data-testid="download-error-report"
          onClick={onDownloadErrorReport}
        >
          Download report
        </button>
        <button data-testid="proceed-to-import" onClick={onProceedToImport}>
          Proceed
        </button>
        <button data-testid="validation-back" onClick={onBack}>
          Back
        </button>
      </div>
    ),
  })
);

vi.mock(
  '../../../src/renderer/src/components/BulkImport/ImportOptionsPanel',
  () => ({
    ImportOptionsPanel: ({
      onOptionsConfigured,
      onBack,
    }: {
      onOptionsConfigured: (options: any) => void;
      onBack: () => void;
      validRowCount: number;
      duplicateCount: number;
    }) => (
      <div data-testid="import-options-panel">
        <button
          data-testid="start-import"
          onClick={() =>
            onOptionsConfigured({
              duplicate_handling: 'skip',
              create_companies: true,
              auto_tag: false,
              batch_size: 50,
            })
          }
        >
          Start Import
        </button>
        <button data-testid="options-back" onClick={onBack}>
          Back
        </button>
      </div>
    ),
    ImportOptions: {},
  })
);

vi.mock(
  '../../../src/renderer/src/components/BulkImport/ImportExecution',
  () => ({
    ImportExecution: ({
      onBack,
      onStatusChange,
      onViewContacts,
      onImportAnother,
      onClose,
    }: {
      sessionId: string;
      mappings: any[];
      importOptions: any;
      onStatusChange?: (status: any) => void;
      onBack: () => void;
      onViewContacts?: () => void;
      onImportAnother?: () => void;
      onClose?: () => void;
    }) => (
      <div
        data-testid="import-execution"
        // The page's report keeps "View contacts" and "Import another file".
        data-report-actions={[
          onViewContacts && 'view-contacts',
          onImportAnother && 'import-another',
          onClose && 'close',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <span>Importing...</span>
        <button
          data-testid="execution-complete"
          onClick={() =>
            onStatusChange?.({
              status: 'done',
              report: {
                added: 2,
                merged: 0,
                skipped: 0,
                failed: 0,
                errors: [],
              },
            })
          }
        >
          Complete
        </button>
        <button
          data-testid="execution-import-another"
          onClick={onImportAnother}
        >
          Import another
        </button>
        <button data-testid="execution-back" onClick={onBack}>
          Back
        </button>
      </div>
    ),
  })
);

vi.mock(
  '../../../src/renderer/src/components/BulkImport/ImportHistory',
  () => ({
    ImportHistory: ({ onClose }: { onClose: () => void }) => (
      <div data-testid="import-history">
        <button data-testid="close-history" onClick={onClose}>
          Close
        </button>
      </div>
    ),
  })
);

vi.mock('../../../src/renderer/src/components/molecules/PageHeader', () => ({
  PageHeader: ({
    title,
    description,
    actions,
  }: {
    title: string;
    description?: string;
    actions?: React.ReactNode;
    'data-testid'?: string;
  }) => (
    <div data-testid="page-header">
      <h1>{title}</h1>
      {description && <p>{description}</p>}
      {actions}
    </div>
  ),
}));

const toastSpies = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}));
vi.mock('../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => toastSpies,
}));

// Mock the navigate function
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

// Story 90.2: the export steps' placement follows the platform.
const platform = vi.hoisted(() => ({ mac: false }));
vi.mock('../../../src/renderer/src/utils/platform', () => ({
  isMac: () => platform.mac,
}));

// Import the component after mocks
import ImportContacts from '../../../src/renderer/src/pages/ImportContacts';

/**
 * DW-1132: validation runs `bulk-import:detect-duplicates` right after
 * `bulk-import:validate`; this answers it with no existing-contact match.
 */
const NO_EXISTING_MATCHES = {
  success: true,
  data: { session_id: 'test-session-123', total_rows: 0, rows: [] },
};

describe('ImportContacts Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    platform.mac = false;
  });

  const renderImportContacts = () => {
    return render(
      <MemoryRouter>
        <ImportContacts />
      </MemoryRouter>
    );
  };

  describe('Initial render', () => {
    it('renders the import page with upload step', () => {
      renderImportContacts();

      expect(screen.getByTestId('page-import-contacts')).toBeInTheDocument();
      expect(screen.getByTestId('csv-upload-zone')).toBeInTheDocument();
    });

    it('renders the page header with i18n keys', () => {
      renderImportContacts();

      expect(screen.getByTestId('page-header')).toBeInTheDocument();
      // i18n resolves via the real en.json translations loaded by the hooks barrel
      expect(screen.getByText('Import Contacts')).toBeInTheDocument();
    });

    it('renders progress steps', () => {
      renderImportContacts();

      expect(
        screen.getByTestId('page-import-contacts-steps-container')
      ).toBeInTheDocument();
    });

    it('renders back to contacts button', () => {
      renderImportContacts();

      const backButton = screen.getByTestId('page-import-contacts-back-button');
      expect(backButton).toBeInTheDocument();
    });

    it('navigates back to contacts on back button click', () => {
      renderImportContacts();

      fireEvent.click(screen.getByTestId('page-import-contacts-back-button'));
      expect(mockNavigate).toHaveBeenCalledWith('/contacts');
    });

    it('renders view history button', () => {
      renderImportContacts();

      expect(
        screen.getByTestId('page-import-contacts-history-button')
      ).toBeInTheDocument();
    });
  });

  describe('Export steps (Story 90.2)', () => {
    it('shows the steps first off macOS, before the progress steps and the chooser', () => {
      renderImportContacts();

      const hints = screen.getByTestId('import-export-hints');
      expect(
        within(hints).getByRole('heading', {
          name: 'Export your contacts from another app',
        })
      ).toBeInTheDocument();
      expect(within(hints).getByText('Outlook.com')).toBeInTheDocument();
      // Before the progress steps and the file chooser.
      for (const later of [
        'page-import-contacts-steps-container',
        'csv-upload-zone',
      ]) {
        expect(
          hints.compareDocumentPosition(screen.getByTestId(later)) &
            Node.DOCUMENT_POSITION_FOLLOWING
        ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      }
      expect(hints).toBeVisible();
    });

    it('keeps the steps behind a collapsed link on macOS', () => {
      platform.mac = true;
      renderImportContacts();

      const toggle = screen.getByRole('button', {
        name: 'Exporting from another app',
      });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText('Outlook.com')).not.toBeInTheDocument();

      fireEvent.click(toggle);
      expect(screen.getByText('Outlook.com')).toBeInTheDocument();
    });

    it('hides the steps once vCard files are chosen and brings them back on exit', () => {
      renderImportContacts();

      fireEvent.click(screen.getByTestId('choose-vcards-button'));
      expect(screen.getByTestId('import-export-hints')).not.toBeVisible();

      fireEvent.click(screen.getByTestId('vcard-back'));
      expect(screen.getByTestId('import-export-hints')).toBeVisible();
    });
  });

  describe('vCard branch (Story 90.1)', () => {
    it('routes chosen vCard files to the vCard flow without any CSV call', () => {
      renderImportContacts();

      fireEvent.click(screen.getByTestId('choose-vcards-button'));

      // The page's vCard report keeps "View contacts" (Story 93.5).
      expect(screen.getByTestId('vcard-import-flow')).toHaveAttribute(
        'data-view-contacts',
        'yes'
      );
      expect(screen.getByTestId('vcard-import-flow')).toHaveAttribute(
        'data-close',
        'no'
      );
      expect(screen.getByTestId('vcard-file-names')).toHaveTextContent(
        'a.vcf,b.vcf'
      );
      expect(
        screen.getByTestId('page-import-contacts-steps-container')
      ).not.toBeVisible();
      expect(window.kg.invoke).not.toHaveBeenCalled();
    });

    it('keeps the file list the flow hands back', () => {
      renderImportContacts();
      fireEvent.click(screen.getByTestId('choose-vcards-button'));

      fireEvent.click(screen.getByTestId('vcard-remove-first'));
      expect(screen.getByTestId('vcard-file-names')).toHaveTextContent('b.vcf');
    });

    it('returns to the chooser when the flow exits', () => {
      renderImportContacts();
      fireEvent.click(screen.getByTestId('choose-vcards-button'));
      fireEvent.click(screen.getByTestId('vcard-back'));
      expect(screen.queryByTestId('vcard-import-flow')).not.toBeInTheDocument();
      expect(screen.getByTestId('csv-upload-zone')).toBeVisible();
    });
  });

  describe('History view', () => {
    it('shows import history when view history is clicked', () => {
      renderImportContacts();

      fireEvent.click(
        screen.getByTestId('page-import-contacts-history-button')
      );
      expect(screen.getByTestId('import-history')).toBeInTheDocument();
    });

    it('returns to import page when history is closed', () => {
      renderImportContacts();

      // Open history
      fireEvent.click(
        screen.getByTestId('page-import-contacts-history-button')
      );
      expect(screen.getByTestId('import-history')).toBeInTheDocument();

      // Close history
      fireEvent.click(screen.getByTestId('close-history'));
      expect(screen.getByTestId('csv-upload-zone')).toBeInTheDocument();
    });
  });

  describe('Upload → Mapping transition', () => {
    it('transitions to mapping step after successful upload', async () => {
      (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        success: true,
        data: {
          session_id: 'test-session-123',
          parse_result: {
            filename: 'test.csv',
            total_rows: 2,
            preview_rows: [
              { 'First Name': 'John', 'Last Name': 'Doe' },
              { 'First Name': 'Jane', 'Last Name': 'Smith' },
            ],
          },
        },
      });

      renderImportContacts();

      fireEvent.click(screen.getByTestId('upload-file-button'));

      await waitFor(() => {
        expect(
          screen.getByTestId('column-mapping-interface')
        ).toBeInTheDocument();
      });
      // Story 90.2: the export steps belong to choosing a file only.
      expect(
        screen.queryByTestId('import-export-hints')
      ).not.toBeInTheDocument();

      expect(window.kg.invoke).toHaveBeenCalledWith(
        'bulk-import:upload-csv',
        expect.objectContaining({
          file_name: 'test.csv',
          max_preview_rows: 5,
        })
      );
    });

    it('shows error on upload failure', async () => {
      (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        success: false,
        error: 'File too large',
      });

      renderImportContacts();

      fireEvent.click(screen.getByTestId('upload-file-button'));

      await waitFor(() => {
        expect(screen.getByTestId('upload-error')).toHaveTextContent(
          'File too large'
        );
      });
    });

    it('does not show a stale CSV upload error after the vCard path', async () => {
      (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        success: false,
        error: 'File too large',
      });
      renderImportContacts();
      fireEvent.click(screen.getByTestId('upload-file-button'));
      await screen.findByTestId('upload-error');

      fireEvent.click(screen.getByTestId('choose-vcards-button'));
      fireEvent.click(screen.getByTestId('vcard-back'));

      expect(screen.getByTestId('csv-upload-zone')).toBeVisible();
      expect(screen.queryByTestId('upload-error')).not.toBeInTheDocument();
    });
  });

  describe('Mapping → Validation transition', () => {
    it('transitions to validation step after mappings configured', async () => {
      // Mock upload
      (window.kg.invoke as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce({
          success: true,
          data: {
            session_id: 'test-session-123',
            parse_result: {
              filename: 'test.csv',
              total_rows: 2,
              preview_rows: [{ 'First Name': 'John' }],
            },
          },
        })
        // Mock configure-mapping
        .mockResolvedValueOnce({
          success: true,
          data: { saved_count: 1 },
        });

      renderImportContacts();

      // Upload file
      fireEvent.click(screen.getByTestId('upload-file-button'));

      await waitFor(() => {
        expect(
          screen.getByTestId('column-mapping-interface')
        ).toBeInTheDocument();
      });

      // Confirm mappings
      fireEvent.click(screen.getByTestId('confirm-mappings'));

      await waitFor(() => {
        expect(screen.getByTestId('validation-results')).toBeInTheDocument();
      });

      expect(window.kg.invoke).toHaveBeenCalledWith(
        'bulk-import:configure-mapping',
        expect.objectContaining({
          session_id: 'test-session-123',
        })
      );
    });
  });

  describe('Validation → Options transition', () => {
    it('transitions to options step when proceed is clicked', async () => {
      // Mock upload + configure-mapping + validate
      (window.kg.invoke as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce({
          success: true,
          data: {
            session_id: 'test-session-123',
            parse_result: {
              filename: 'test.csv',
              total_rows: 2,
              preview_rows: [{ 'First Name': 'John' }],
            },
          },
        })
        .mockResolvedValueOnce({
          success: true,
          data: { saved_count: 1 },
        })
        .mockResolvedValueOnce({
          success: true,
          data: {
            session_id: 'test-session-123',
            valid_count: 2,
            error_count: 0,
            duplicate_count: 0,
            errors: [],
            validated_at: new Date().toISOString(),
          },
        })
        .mockResolvedValueOnce(NO_EXISTING_MATCHES);

      renderImportContacts();

      // Upload → Mapping → Validation
      fireEvent.click(screen.getByTestId('upload-file-button'));
      await waitFor(() => screen.getByTestId('column-mapping-interface'));
      fireEvent.click(screen.getByTestId('confirm-mappings'));
      await waitFor(() => screen.getByTestId('validation-results'));

      // Start validation
      fireEvent.click(screen.getByTestId('start-validation'));
      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith(
          'bulk-import:validate',
          expect.objectContaining({
            session_id: 'test-session-123',
            check_duplicates: true,
          })
        );
      });

      // Proceed to options
      fireEvent.click(screen.getByTestId('proceed-to-import'));
      await waitFor(() => {
        expect(screen.getByTestId('import-options-panel')).toBeInTheDocument();
      });
    });
  });

  describe('Error report download', () => {
    const validationWithErrors = {
      session_id: 'test-session-123',
      valid_count: 1,
      error_count: 1,
      duplicate_count: 0,
      errors: [
        {
          row_number: 2,
          field_name: 'email',
          error_type: 'invalid_format',
          error_message: 'Invalid email format',
        },
      ],
      validated_at: new Date().toISOString(),
    };

    /** Upload → map → validate, then click "download error report". */
    async function downloadReport(reportAnswer: unknown) {
      (window.kg.invoke as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce({
          success: true,
          data: {
            session_id: 'test-session-123',
            parse_result: {
              filename: 'test.csv',
              total_rows: 2,
              preview_rows: [{ 'First Name': 'John' }],
            },
          },
        })
        .mockResolvedValueOnce({ success: true, data: { saved_count: 1 } })
        .mockResolvedValueOnce({ success: true, data: validationWithErrors })
        .mockResolvedValueOnce(NO_EXISTING_MATCHES)
        .mockResolvedValueOnce(reportAnswer);

      renderImportContacts();
      fireEvent.click(screen.getByTestId('upload-file-button'));
      await waitFor(() => screen.getByTestId('column-mapping-interface'));
      fireEvent.click(screen.getByTestId('confirm-mappings'));
      await waitFor(() => screen.getByTestId('validation-results'));
      fireEvent.click(screen.getByTestId('start-validation'));
      await waitFor(() =>
        expect(screen.getByTestId('validation-results').dataset.hasResult).toBe(
          'yes'
        )
      );
      fireEvent.click(screen.getByTestId('download-error-report'));
      await waitFor(() =>
        expect(window.kg.invoke).toHaveBeenCalledWith(
          'bulk-import:generate-error-report',
          expect.anything()
        )
      );
    }

    it('lets main pick the file (no relative output_path) and sends the validation errors back unchanged', async () => {
      await downloadReport({ success: true, data: '/Users/me/errors.csv' });

      const call = (
        window.kg.invoke as ReturnType<typeof vi.fn>
      ).mock.calls.find(
        ([channel]) => channel === 'bulk-import:generate-error-report'
      )!;
      expect(call[1]).not.toHaveProperty('output_path');
      expect(call[1].validation_result.errors).toEqual(
        validationWithErrors.errors
      );
      await waitFor(() =>
        expect(toastSpies.success).toHaveBeenCalledWith(
          'Error report downloaded successfully!'
        )
      );
    });

    it('stays quiet when the user cancels the save dialog', async () => {
      await downloadReport({
        success: false,
        error: 'Error report cancelled by user',
        code: 'CANCELLED',
      });

      // Let the handler's promise settle before asserting nothing fired.
      await new Promise((r) => setTimeout(r, 0));
      expect(toastSpies.success).not.toHaveBeenCalled();
      expect(toastSpies.error).not.toHaveBeenCalled();
    });

    it('shows the failure instead of a success toast when the report fails', async () => {
      await downloadReport({ success: false, error: 'Disk full' });

      await waitFor(() => expect(toastSpies.error).toHaveBeenCalled());
      expect(toastSpies.error.mock.calls[0][0]).toContain('Disk full');
      expect(toastSpies.success).not.toHaveBeenCalled();
    });
  });

  describe('Options → Execution transition', () => {
    it('transitions to execution step when import is started', async () => {
      // Setup: get to options step
      (window.kg.invoke as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce({
          success: true,
          data: {
            session_id: 'test-session-123',
            parse_result: {
              filename: 'test.csv',
              total_rows: 2,
              preview_rows: [{ 'First Name': 'John' }],
            },
          },
        })
        .mockResolvedValueOnce({ success: true, data: { saved_count: 1 } })
        .mockResolvedValueOnce({
          success: true,
          data: {
            session_id: 'test-session-123',
            valid_count: 2,
            error_count: 0,
            duplicate_count: 0,
            errors: [],
            validated_at: new Date().toISOString(),
          },
        })
        .mockResolvedValueOnce(NO_EXISTING_MATCHES);

      renderImportContacts();

      // Navigate through steps
      fireEvent.click(screen.getByTestId('upload-file-button'));
      await waitFor(() => screen.getByTestId('column-mapping-interface'));
      fireEvent.click(screen.getByTestId('confirm-mappings'));
      await waitFor(() => screen.getByTestId('validation-results'));
      fireEvent.click(screen.getByTestId('start-validation'));
      // upload, configure-mapping, validate + detect-duplicates (DW-1132)
      await waitFor(() => expect(window.kg.invoke).toHaveBeenCalledTimes(4));
      fireEvent.click(screen.getByTestId('proceed-to-import'));
      await waitFor(() => screen.getByTestId('import-options-panel'));

      // Start import
      fireEvent.click(screen.getByTestId('start-import'));
      await waitFor(() => {
        expect(screen.getByTestId('import-execution')).toBeInTheDocument();
      });
    });

    it('keeps the summary after the import and starts the next file without the old validation', async () => {
      const upload = {
        success: true,
        data: {
          session_id: 'test-session-123',
          parse_result: {
            filename: 'test.csv',
            total_rows: 2,
            preview_rows: [{ 'First Name': 'John' }],
          },
        },
      };
      (window.kg.invoke as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce(upload)
        .mockResolvedValueOnce({ success: true, data: { saved_count: 1 } })
        .mockResolvedValueOnce({
          success: true,
          data: {
            session_id: 'test-session-123',
            valid_count: 2,
            error_count: 0,
            duplicate_count: 0,
            errors: [],
            validated_at: new Date().toISOString(),
          },
        })
        .mockResolvedValueOnce(NO_EXISTING_MATCHES)
        .mockResolvedValueOnce(upload)
        .mockResolvedValueOnce({ success: true, data: { saved_count: 1 } });

      renderImportContacts();

      fireEvent.click(screen.getByTestId('upload-file-button'));
      await waitFor(() => screen.getByTestId('column-mapping-interface'));
      fireEvent.click(screen.getByTestId('confirm-mappings'));
      await waitFor(() => screen.getByTestId('validation-results'));
      fireEvent.click(screen.getByTestId('start-validation'));
      await waitFor(() =>
        expect(screen.getByTestId('validation-results')).toHaveAttribute(
          'data-has-result',
          'yes'
        )
      );
      fireEvent.click(screen.getByTestId('proceed-to-import'));
      await waitFor(() => screen.getByTestId('import-options-panel'));
      fireEvent.click(screen.getByTestId('start-import'));
      await waitFor(() => screen.getByTestId('import-execution'));

      // The import finishing must not leave the step that shows its summary.
      expect(screen.getByTestId('import-execution')).toHaveAttribute(
        'data-report-actions',
        'view-contacts import-another'
      );
      fireEvent.click(screen.getByTestId('execution-complete'));
      expect(screen.getByTestId('import-execution')).toBeInTheDocument();

      // A second file starts from a clean slate.
      fireEvent.click(screen.getByTestId('execution-import-another'));
      await waitFor(() => screen.getByTestId('upload-file-button'));
      fireEvent.click(screen.getByTestId('upload-file-button'));
      await waitFor(() => screen.getByTestId('column-mapping-interface'));
      fireEvent.click(screen.getByTestId('confirm-mappings'));
      await waitFor(() => screen.getByTestId('validation-results'));
      expect(screen.getByTestId('validation-results')).toHaveAttribute(
        'data-has-result',
        'no'
      );
    });
  });

  describe('Back navigation', () => {
    it('navigates back from mapping to upload', async () => {
      (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        success: true,
        data: {
          session_id: 'test-session-123',
          parse_result: {
            filename: 'test.csv',
            total_rows: 2,
            preview_rows: [{ 'First Name': 'John' }],
          },
        },
      });

      renderImportContacts();

      fireEvent.click(screen.getByTestId('upload-file-button'));
      await waitFor(() => screen.getByTestId('column-mapping-interface'));

      fireEvent.click(screen.getByTestId('mapping-back'));
      expect(screen.getByTestId('csv-upload-zone')).toBeInTheDocument();
      // Story 90.2: back on the chooser, the export steps are back too.
      expect(screen.getByTestId('import-export-hints')).toBeVisible();
    });
  });
});
