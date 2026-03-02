/**
 * AuditLogView Component Tests
 * Story 6-6: View Audit Log
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const mockExportLog = vi.fn().mockResolvedValue('csv,data');
const mockSetFilters = vi.fn();
const mockSetPage = vi.fn();

let mockEntries: any[];
let mockTotal: number;
let mockPage: number;
let mockTotalPages: number;
let mockIsLoading: boolean;
let mockError: string | null;
let mockFilters: any;

vi.mock('../../../../src/renderer/src/hooks/privacy/useAuditLog', () => ({
  useAuditLog: () => ({
    entries: mockEntries,
    total: mockTotal,
    page: mockPage,
    totalPages: mockTotalPages,
    isLoading: mockIsLoading,
    error: mockError,
    filters: mockFilters,
    setFilters: mockSetFilters,
    setPage: mockSetPage,
    exportLog: mockExportLog,
  }),
}));

vi.mock('../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    tSettings: (key: string) => key,
  }),
}));

vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock('react-hot-toast', () => {
  const mockToast = Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    custom: vi.fn(),
    dismiss: vi.fn(),
  });
  return { default: mockToast, toast: mockToast };
});

vi.mock('lucide-react', () => ({
  ClipboardList: (props: any) => (
    <span data-testid="icon-clipboard" {...props} />
  ),
}));

vi.mock(
  '../../../../src/renderer/src/components/settings/privacy/AuditLogRow',
  () => ({
    default: ({ entry }: any) => (
      <div data-testid={`audit-row-${entry.id}`}>{entry.eventType}</div>
    ),
  })
);

vi.mock(
  '../../../../src/renderer/src/components/settings/privacy/AuditLogFilterBar',
  () => ({
    default: ({ onExport, isExporting, totalEntries }: any) => (
      <div data-testid="audit-log-filter-bar">
        <span data-testid="total-entries">{totalEntries}</span>
        <button
          data-testid="export-csv-btn"
          onClick={() => onExport('csv')}
          disabled={isExporting}
        >
          Export CSV
        </button>
      </div>
    ),
  })
);

vi.mock('../../../../src/renderer/src/ui', () => ({
  Card: ({ children, ...props }: any) => (
    <div data-testid={props['data-testid']} {...props}>
      {children}
    </div>
  ),
  CardContent: ({ children }: any) => <div>{children}</div>,
  CardDescription: ({ children }: any) => <div>{children}</div>,
  CardHeader: ({ children }: any) => <div>{children}</div>,
  CardTitle: ({ children }: any) => <div>{children}</div>,
  Button: ({ children, onClick, disabled, ...props }: any) => (
    <button
      data-testid={props['data-testid']}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  ),
  Alert: ({ children, ...props }: any) => (
    <div data-testid={props['data-testid']} {...props}>
      {children}
    </div>
  ),
  AlertDescription: ({ children }: any) => <div>{children}</div>,
}));

import { AuditLogView } from '../../../../src/renderer/src/components/settings/privacy/AuditLogView';

describe('AuditLogView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEntries = [];
    mockTotal = 0;
    mockPage = 0;
    mockTotalPages = 1;
    mockIsLoading = false;
    mockError = null;
    mockFilters = {};
  });

  it('should render the audit log panel', () => {
    render(<AuditLogView />);
    expect(screen.getByTestId('audit-log-panel')).toBeInTheDocument();
  });

  it('should show loading state', () => {
    mockIsLoading = true;
    render(<AuditLogView />);
    expect(screen.getByTestId('audit-log-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('audit-log-entries')).not.toBeInTheDocument();
  });

  it('should show error state', () => {
    mockError = 'Failed to load audit log';
    render(<AuditLogView />);
    expect(screen.getByTestId('audit-log-error')).toBeInTheDocument();
  });

  it('should show empty state when no entries', () => {
    render(<AuditLogView />);
    expect(screen.getByTestId('audit-log-empty')).toBeInTheDocument();
  });

  it('should show filtered empty message when filters active', () => {
    mockFilters = { eventType: 'import' };
    render(<AuditLogView />);
    expect(screen.getByText('auditLog.emptyFiltered')).toBeInTheDocument();
  });

  it('should render audit log entries', () => {
    mockEntries = [
      { id: '1', eventType: 'import', timestamp: '2026-02-15T10:00:00.000Z' },
      { id: '2', eventType: 'export', timestamp: '2026-02-15T11:00:00.000Z' },
    ];
    mockTotal = 2;
    render(<AuditLogView />);
    expect(screen.getByTestId('audit-log-entries')).toBeInTheDocument();
    expect(screen.getByTestId('audit-row-1')).toBeInTheDocument();
    expect(screen.getByTestId('audit-row-2')).toBeInTheDocument();
  });

  it('should show pagination when multiple pages', () => {
    mockEntries = [
      { id: '1', eventType: 'import', timestamp: '2026-02-15T10:00:00.000Z' },
    ];
    mockTotal = 100;
    mockTotalPages = 2;
    render(<AuditLogView />);
    expect(screen.getByTestId('audit-log-pagination')).toBeInTheDocument();
    expect(screen.getByTestId('audit-log-prev')).toBeDisabled();
    expect(screen.getByTestId('audit-log-next')).not.toBeDisabled();
  });

  it('should navigate to next page', () => {
    mockEntries = [
      { id: '1', eventType: 'import', timestamp: '2026-02-15T10:00:00.000Z' },
    ];
    mockTotalPages = 3;
    mockPage = 1;
    render(<AuditLogView />);
    fireEvent.click(screen.getByTestId('audit-log-next'));
    expect(mockSetPage).toHaveBeenCalledWith(2);
  });

  it('should navigate to previous page', () => {
    mockEntries = [
      { id: '1', eventType: 'import', timestamp: '2026-02-15T10:00:00.000Z' },
    ];
    mockTotalPages = 3;
    mockPage = 1;
    render(<AuditLogView />);
    fireEvent.click(screen.getByTestId('audit-log-prev'));
    expect(mockSetPage).toHaveBeenCalledWith(0);
  });

  it('should trigger export via filter bar', async () => {
    render(<AuditLogView />);
    fireEvent.click(screen.getByTestId('export-csv-btn'));
    await waitFor(() => {
      expect(mockExportLog).toHaveBeenCalledWith('csv');
    });
  });

  it('should show filter bar with total entries', () => {
    mockTotal = 42;
    render(<AuditLogView />);
    expect(screen.getByTestId('total-entries')).toHaveTextContent('42');
  });
});
