/**
 * ExportDialog Component Tests
 * Story 6-7: Export Contact Graph
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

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

  it('should trigger export on confirm', () => {
    render(<ExportDialog {...defaultProps} />);
    fireEvent.click(screen.getByTestId('export-confirm'));
    expect(mockExportContacts).toHaveBeenCalledWith(['c1', 'c2', 'c3']);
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

  it('should pass empty array to exportContacts when no contacts selected', () => {
    render(<ExportDialog {...defaultProps} contactIds={[]} />);
    fireEvent.click(screen.getByTestId('export-confirm'));
    expect(mockExportContacts).toHaveBeenCalledWith([]);
  });

  it('should pass specific contactIds to exportContacts when selected', () => {
    render(<ExportDialog {...defaultProps} contactIds={['c1']} />);
    fireEvent.click(screen.getByTestId('export-confirm'));
    expect(mockExportContacts).toHaveBeenCalledWith(['c1']);
  });
});
