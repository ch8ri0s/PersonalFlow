/**
 * ExportDialog Component Tests
 * Story 6-7: Export Contact Graph
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const mockExportContacts = vi.fn();
const mockReset = vi.fn();
const mockSetFormat = vi.fn();
const mockSetSelectedFields = vi.fn();

let mockFormat: string;
let mockAvailableFields: any[];
let mockSelectedFields: string[];
let mockIsLoading: boolean;
let mockProgress: any;
let mockError: string | null;
let mockResult: any;

vi.mock('../../../../src/renderer/src/hooks/export/useExport', () => ({
  useExport: () => ({
    format: mockFormat,
    setFormat: mockSetFormat,
    availableFields: mockAvailableFields,
    selectedFields: mockSelectedFields,
    setSelectedFields: mockSetSelectedFields,
    isLoading: mockIsLoading,
    progress: mockProgress,
    error: mockError,
    result: mockResult,
    exportContacts: mockExportContacts,
    reset: mockReset,
  }),
}));

vi.mock('../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: any) => opts?.defaultValue || key,
  }),
}));

vi.mock('../../../../src/renderer/src/utils/cn', () => ({
  cn: (...args: any[]) => args.filter(Boolean).join(' '),
}));

vi.mock('lucide-react', () => ({
  Download: (props: any) => <span data-testid="icon-download" {...props} />,
  FileSpreadsheet: (props: any) => (
    <span data-testid="icon-spreadsheet" {...props} />
  ),
  FileText: (props: any) => <span data-testid="icon-filetext" {...props} />,
  Loader2: (props: any) => <span data-testid="icon-loader" {...props} />,
  CheckCircle2: (props: any) => <span data-testid="icon-check" {...props} />,
  AlertCircle: (props: any) => <span data-testid="icon-alert" {...props} />,
}));

vi.mock('../../../../src/renderer/src/ui', () => ({
  Dialog: ({ children, open }: any) =>
    open ? <div data-testid="dialog-root">{children}</div> : null,
  DialogContent: ({ children, ...props }: any) => (
    <div data-testid={props['data-testid']} {...props}>
      {children}
    </div>
  ),
  DialogDescription: ({ children }: any) => <div>{children}</div>,
  DialogFooter: ({ children }: any) => <div>{children}</div>,
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <div>{children}</div>,
  Button: ({ children, onClick, disabled, ...props }: any) => (
    <button
      data-testid={props['data-testid']}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  ),
  RadioGroup: ({ children, ...props }: any) => (
    <div data-testid={props['data-testid']} {...props}>
      {children}
    </div>
  ),
  RadioGroupItem: ({ value }: any) => (
    <input type="radio" value={value} readOnly />
  ),
  Label: ({ children, ...props }: any) => <label {...props}>{children}</label>,
  Checkbox: ({ checked, onCheckedChange, id }: any) => (
    <input
      type="checkbox"
      id={id}
      checked={checked || false}
      onChange={() => onCheckedChange?.(!checked)}
    />
  ),
  Progress: ({ value }: any) => (
    <div data-testid="progress-bar" data-value={value} />
  ),
}));

import { ExportDialog } from '../../../../src/renderer/src/components/export/ExportDialog';

describe('ExportDialog', () => {
  const defaultProps = {
    open: true,
    onOpenChange: vi.fn(),
    contactIds: ['c1', 'c2', 'c3'],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockFormat = 'vcard';
    mockAvailableFields = [
      { key: 'first_name', label: 'First Name', category: 'basic' },
      { key: 'last_name', label: 'Last Name', category: 'basic' },
      { key: 'email', label: 'Email', category: 'contact' },
    ];
    mockSelectedFields = ['first_name', 'last_name', 'email'];
    mockIsLoading = false;
    mockProgress = null;
    mockError = null;
    mockResult = null;
  });

  it('should not render when closed', () => {
    render(<ExportDialog {...defaultProps} open={false} />);
    expect(screen.queryByTestId('export-dialog')).not.toBeInTheDocument();
  });

  it('should render dialog when open', () => {
    render(<ExportDialog {...defaultProps} />);
    expect(screen.getByTestId('export-dialog')).toBeInTheDocument();
  });

  it('should reset state when dialog opens', () => {
    render(<ExportDialog {...defaultProps} />);
    expect(mockReset).toHaveBeenCalled();
  });

  it('should show format selector', () => {
    render(<ExportDialog {...defaultProps} />);
    expect(screen.getByTestId('export-format-selector')).toBeInTheDocument();
  });

  it('should show export and cancel buttons', () => {
    render(<ExportDialog {...defaultProps} />);
    expect(screen.getByTestId('export-confirm')).toBeInTheDocument();
    expect(screen.getByTestId('export-cancel')).toBeInTheDocument();
  });

  it('should trigger export on confirm', async () => {
    render(<ExportDialog {...defaultProps} />);
    fireEvent.click(screen.getByTestId('export-confirm'));
    // Story 10.2: handleExport is async — resolveIds() runs before exportContacts.
    await waitFor(() =>
      expect(mockExportContacts).toHaveBeenCalledWith(['c1', 'c2', 'c3'])
    );
  });

  it('should close dialog on cancel', () => {
    render(<ExportDialog {...defaultProps} />);
    fireEvent.click(screen.getByTestId('export-cancel'));
    expect(defaultProps.onOpenChange).toHaveBeenCalledWith(false);
  });

  it('should show progress view when loading', () => {
    mockIsLoading = true;
    mockProgress = { current: 1, total: 3, percentage: 33, phase: 'exporting' };
    render(<ExportDialog {...defaultProps} />);
    expect(screen.getByTestId('export-progress')).toBeInTheDocument();
    expect(screen.getByTestId('progress-bar')).toBeInTheDocument();
  });

  it('should show success view when export completes', () => {
    mockResult = { count: 3, path: '/tmp/export.vcf' };
    render(<ExportDialog {...defaultProps} />);
    expect(screen.getByTestId('export-success')).toBeInTheDocument();
    expect(screen.getByText('Export Complete')).toBeInTheDocument();
    expect(screen.getByTestId('export-done')).toBeInTheDocument();
  });

  it('should close dialog from success view', () => {
    mockResult = { count: 3, path: '/tmp/export.vcf' };
    render(<ExportDialog {...defaultProps} />);
    fireEvent.click(screen.getByTestId('export-done'));
    expect(defaultProps.onOpenChange).toHaveBeenCalledWith(false);
  });

  it('should show error view on failure', () => {
    mockError = 'Export failed: disk full';
    render(<ExportDialog {...defaultProps} />);
    expect(screen.getByTestId('export-error')).toBeInTheDocument();
    expect(screen.getByText('Export Failed')).toBeInTheDocument();
    expect(screen.getByText('Export failed: disk full')).toBeInTheDocument();
  });

  it('should show CSV field selector when format is csv', () => {
    mockFormat = 'csv';
    render(<ExportDialog {...defaultProps} />);
    expect(screen.getByTestId('csv-field-selector')).toBeInTheDocument();
  });

  it('should not show CSV field selector for vcard', () => {
    mockFormat = 'vcard';
    render(<ExportDialog {...defaultProps} />);
    expect(screen.queryByTestId('csv-field-selector')).not.toBeInTheDocument();
  });

  it('should disable export button when csv format and no fields selected', () => {
    mockFormat = 'csv';
    mockSelectedFields = [];
    render(<ExportDialog {...defaultProps} />);
    expect(screen.getByTestId('export-confirm')).toBeDisabled();
  });

  it('should show total contact count when exporting all (empty contactIds)', () => {
    render(
      <ExportDialog {...defaultProps} contactIds={[]} totalContacts={42} />
    );
    expect(
      screen.getByText('Export 42 contact(s) to a file.')
    ).toBeInTheDocument();
    expect(screen.getByTestId('export-confirm')).toHaveTextContent(
      'Export 42 contact(s)'
    );
  });

  it('should show selected count when contactIds has items', () => {
    render(<ExportDialog {...defaultProps} contactIds={['c1']} />);
    expect(
      screen.getByText('Export 1 contact(s) to a file.')
    ).toBeInTheDocument();
    expect(screen.getByTestId('export-confirm')).toHaveTextContent(
      'Export 1 contact(s)'
    );
  });

  // Story 10.2: exporting with zero contacts is blocked at the UI level.
  // Previously this test asserted the export was called with [] — that
  // behavior was intentionally removed to prevent empty exports.
  it('should block export and disable button when no contacts are selected', async () => {
    render(
      <ExportDialog {...defaultProps} contactIds={[]} totalContacts={0} />
    );
    const confirm = screen.getByTestId('export-confirm');
    // Button is disabled because scopeCount === 0.
    expect(confirm).toBeDisabled();
    fireEvent.click(confirm);
    // Confirm the export handler was not called even if click slips through.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockExportContacts).not.toHaveBeenCalled();
  });

  it('should pass specific contactIds to exportContacts when selected', async () => {
    render(<ExportDialog {...defaultProps} contactIds={['c1']} />);
    fireEvent.click(screen.getByTestId('export-confirm'));
    await waitFor(() =>
      expect(mockExportContacts).toHaveBeenCalledWith(['c1'])
    );
  });

  // ==================== Story 10.2: Scope Selector ====================

  describe('scope selector (Story 10.2)', () => {
    it('should render scope selector when at least one scope is available', () => {
      render(
        <ExportDialog
          open
          onOpenChange={vi.fn()}
          selectedContactIds={['c1', 'c2']}
          allContactsCount={100}
          resolveContactIds={async () => ['c1', 'c2']}
        />
      );
      expect(screen.getByTestId('export-scope-selector')).toBeInTheDocument();
    });

    it('should show all three scopes when all data sources are provided', () => {
      render(
        <ExportDialog
          open
          onOpenChange={vi.fn()}
          selectedContactIds={['c1', 'c2']}
          allContactsCount={100}
          filteredContactsCount={25}
          resolveContactIds={async () => ['c1', 'c2']}
        />
      );
      expect(screen.getByTestId('export-scope-all')).toBeInTheDocument();
      expect(screen.getByTestId('export-scope-filtered')).toBeInTheDocument();
      expect(screen.getByTestId('export-scope-selected')).toBeInTheDocument();
    });

    it('should hide "Current Filter" scope when no filter is active', () => {
      render(
        <ExportDialog
          open
          onOpenChange={vi.fn()}
          selectedContactIds={['c1']}
          allContactsCount={100}
          // filteredContactsCount intentionally omitted
          resolveContactIds={async () => ['c1']}
        />
      );
      expect(
        screen.queryByTestId('export-scope-filtered')
      ).not.toBeInTheDocument();
    });

    it('should display per-scope contact counts', () => {
      render(
        <ExportDialog
          open
          onOpenChange={vi.fn()}
          selectedContactIds={['c1', 'c2', 'c3']}
          allContactsCount={100}
          filteredContactsCount={25}
          resolveContactIds={async () => []}
        />
      );
      expect(screen.getByTestId('export-scope-all-count')).toHaveTextContent(
        '100'
      );
      expect(
        screen.getByTestId('export-scope-filtered-count')
      ).toHaveTextContent('25');
      expect(
        screen.getByTestId('export-scope-selected-count')
      ).toHaveTextContent('3');
    });

    it('should default to "selected" scope when a selection exists', async () => {
      const resolver = vi.fn().mockResolvedValue(['c1', 'c2']);
      render(
        <ExportDialog
          open
          onOpenChange={vi.fn()}
          selectedContactIds={['c1', 'c2']}
          allContactsCount={100}
          resolveContactIds={resolver}
        />
      );
      fireEvent.click(screen.getByTestId('export-confirm'));
      await waitFor(() => expect(resolver).toHaveBeenCalledWith('selected'));
      await waitFor(() =>
        expect(mockExportContacts).toHaveBeenCalledWith(['c1', 'c2'])
      );
    });

    it('should default to "all" scope when no selection and no filter', async () => {
      const resolver = vi.fn().mockResolvedValue(['a1', 'a2', 'a3', 'a4']);
      render(
        <ExportDialog
          open
          onOpenChange={vi.fn()}
          selectedContactIds={[]}
          allContactsCount={4}
          resolveContactIds={resolver}
        />
      );
      fireEvent.click(screen.getByTestId('export-confirm'));
      await waitFor(() => expect(resolver).toHaveBeenCalledWith('all'));
      await waitFor(() =>
        expect(mockExportContacts).toHaveBeenCalledWith([
          'a1',
          'a2',
          'a3',
          'a4',
        ])
      );
    });

    it('should block export when scope count exceeds 10,000 limit', async () => {
      render(
        <ExportDialog
          open
          onOpenChange={vi.fn()}
          selectedContactIds={[]}
          allContactsCount={10001}
          resolveContactIds={async () => []}
        />
      );
      const confirm = screen.getByTestId('export-confirm');
      expect(confirm).toBeDisabled();
      fireEvent.click(confirm);
      await new Promise((r) => setTimeout(r, 0));
      expect(mockExportContacts).not.toHaveBeenCalled();
    });

    it('should surface resolver error to the user without calling exportContacts', async () => {
      const resolver = vi.fn().mockRejectedValue(new Error('network down'));
      render(
        <ExportDialog
          open
          onOpenChange={vi.fn()}
          selectedContactIds={[]}
          allContactsCount={5}
          resolveContactIds={resolver}
        />
      );
      fireEvent.click(screen.getByTestId('export-confirm'));
      await waitFor(() => expect(resolver).toHaveBeenCalled());
      // exportContacts should not be invoked when the resolver throws
      expect(mockExportContacts).not.toHaveBeenCalled();
      // The error message should be surfaced in the scope-error region
      await waitFor(() =>
        expect(screen.getByTestId('export-scope-error')).toHaveTextContent(
          'network down'
        )
      );
    });

    it('should initialize format to csv when initialFormat="csv" is provided', () => {
      render(
        <ExportDialog
          open
          onOpenChange={vi.fn()}
          selectedContactIds={['c1']}
          initialFormat="csv"
          resolveContactIds={async () => ['c1']}
        />
      );
      expect(mockSetFormat).toHaveBeenCalledWith('csv');
    });
  });
});
