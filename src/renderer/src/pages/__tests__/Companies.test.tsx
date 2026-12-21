// SPDX-License-Identifier: EUPL-1.2
/**
 * Companies Page Component Test Suite
 * Tests the Companies page with data management, create modal, and page tracking
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import Companies from '../Companies';
import type { Company } from '../../types';

// Mock useCompaniesLogic hook
const mockRefetch = vi.fn();
const mockUseCompaniesLogic = vi.fn();

// Default orphan-related fields required by Companies.tsx (prevents destructuring crashes)
const defaultOrphanFields = {
  totalCompanies: 0,
  pagination: { pageIndex: 0, pageSize: 20 },
  setPagination: vi.fn(),
  isProcessingAI: false,
  orphanScan: null,
  isScanning: false,
  isDeletingOrphans: false,
  scanForOrphans: vi.fn().mockResolvedValue(undefined),
  deleteOrphans: vi.fn().mockResolvedValue(0),
  clearOrphanScan: vi.fn(),
  handleAIRefresh: vi.fn().mockResolvedValue(undefined),
  deleteCompany: vi.fn().mockResolvedValue(undefined),
  clearCache: vi.fn(),
};

vi.mock('../../pages/companies/useCompaniesLogic', () => ({
  useCompaniesLogic: () => mockUseCompaniesLogic(),
}));

// Mock hooks - use hoisted to ensure proper initialization order
const { mockTCompanies, mockTCommon, mockTAccessibility } = vi.hoisted(() => ({
  mockTCompanies: vi.fn(),
  mockTCommon: vi.fn(),
  mockTAccessibility: vi.fn(),
}));

vi.mock('../../hooks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../hooks')>();
  return {
    ...actual,
    useTranslation: () => ({
      tCompanies: mockTCompanies,
      tCommon: mockTCommon,
      tAccessibility: mockTAccessibility,
    }),
  };
});

// Mock logger
vi.mock('../../utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock VirtualizedCompaniesTable component
vi.mock('../../components/CompaniesTable', () => ({
  VirtualizedCompaniesTable: ({
    companies,
    isLoading,
    error,
    onRetry,
    onDeleteCompany,
    onDeleted,
    ...props
  }: any) => (
    <div data-testid="virtualized-companies-table" {...props}>
      <div data-testid="companies-table-loading">{String(isLoading)}</div>
      <div data-testid="companies-table-error">{error || 'null'}</div>
      <div data-testid="companies-count">{companies?.length || 0}</div>
      <button
        onClick={async () => {
          await onDeleteCompany('company-1');
          await onDeleted(1);
        }}
        data-testid="companies-table-delete-run"
      >
        Delete run
      </button>
      {onRetry && (
        <button onClick={onRetry} data-testid="companies-table-retry">
          Retry
        </button>
      )}
      {companies?.map((company: Company) => (
        <div key={company.id} data-testid={`company-${company.id}`}>
          {company.name}
        </div>
      ))}
    </div>
  ),
}));

// Mock PageHeader component
vi.mock('../../components/molecules/PageHeader', () => ({
  PageHeader: ({ title, description, actions, ...props }: any) => (
    <div data-testid="page-header" {...props}>
      <h1 data-testid="page-header-title">{title}</h1>
      {description && (
        <p data-testid="page-header-description">{description}</p>
      )}
      <div data-testid="page-header-actions">{actions}</div>
    </div>
  ),
}));

// Mock TableCard component
vi.mock('../../components/organisms/TableCard', () => ({
  TableCard: ({ title, children, ...props }: any) => (
    <div data-testid="table-card" {...props}>
      {title && <div data-testid="table-card-title">{title}</div>}
      <div data-testid="table-card-content">{children}</div>
    </div>
  ),
}));

// Mock lucide-react icons
vi.mock('lucide-react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('lucide-react')>();
  return {
    ...actual,
    Plus: ({ className }: any) => (
      <span data-testid="plus-icon" className={className}>
        Plus
      </span>
    ),
  };
});

// Mock UI components (Button + AlertDialog family used by Companies.tsx)
vi.mock('../../ui', () => ({
  Button: ({ onClick, disabled, children, className, ...props }: any) => (
    <button
      onClick={onClick}
      disabled={disabled}
      className={className}
      {...props}
    >
      {children}
    </button>
  ),
  ScrollArea: ({ children }: any) => <div>{children}</div>,
  AlertDialog: ({ open, onOpenChange, children }: any) =>
    open ? <div data-testid="alert-dialog">{children}</div> : null,
  AlertDialogContent: ({ children, ...props }: any) => (
    <div data-testid="alert-dialog-content" {...props}>
      {children}
    </div>
  ),
  AlertDialogHeader: ({ children }: any) => (
    <div data-testid="alert-dialog-header">{children}</div>
  ),
  AlertDialogTitle: ({ children, ...props }: any) => (
    <div data-testid="alert-dialog-title" {...props}>
      {children}
    </div>
  ),
  AlertDialogDescription: ({ children, ...props }: any) => (
    <div data-testid="alert-dialog-description" {...props}>
      {children}
    </div>
  ),
  AlertDialogFooter: ({ children }: any) => (
    <div data-testid="alert-dialog-footer">{children}</div>
  ),
  AlertDialogAction: ({ onClick, disabled, children, ...props }: any) => (
    <button onClick={onClick} disabled={disabled} {...props}>
      {children}
    </button>
  ),
  AlertDialogCancel: ({ onClick, disabled, children, ...props }: any) => (
    <button onClick={onClick} disabled={disabled} {...props}>
      {children}
    </button>
  ),
}));

// Mock CompanyModal component
vi.mock('../../components/CompanyModal', () => ({
  CompanyModal: ({ open, onOpenChange, onSuccess }: any) =>
    open ? (
      <div data-testid="company-modal">
        <button
          data-testid="company-modal-close"
          onClick={() => onOpenChange(false)}
        >
          Close
        </button>
        <button
          data-testid="company-modal-submit"
          onClick={() => {
            onSuccess?.();
            onOpenChange(false);
          }}
        >
          Create
        </button>
      </div>
    ) : null,
}));

describe('Companies Page', () => {
  // Mock data
  const mockCompanies: Company[] = [
    {
      id: 'company-1',
      name: 'Acme Corp',
      domain: 'acme.com',
      industry: 'Technology',
      sector: 'Software',
      website: 'https://acme.com',
      location: 'San Francisco, CA',
      contactCount: 5,
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-05T00:00:00Z',
    },
    {
      id: 'company-2',
      name: 'Tech Inc',
      domain: 'tech-inc.com',
      industry: 'Technology',
      sector: 'Hardware',
      website: 'https://tech-inc.com',
      location: 'New York, NY',
      contactCount: 3,
      createdAt: '2024-01-02T00:00:00Z',
      updatedAt: '2024-01-04T00:00:00Z',
    },
    {
      id: 'company-3',
      name: 'StartupXYZ',
      domain: 'startupxyz.com',
      industry: 'Finance',
      sector: 'FinTech',
      contactCount: 7,
      createdAt: '2024-01-03T00:00:00Z',
      updatedAt: '2024-01-03T00:00:00Z',
    },
  ];

  // Default translation map
  const defaultTranslations: Record<string, string> = {
    tableTitle: 'Companies',
  };

  // Common translations map
  const defaultCommonTranslations: Record<string, string> = {
    create: 'Create',
    cancel: 'Cancel',
    save: 'Save',
    delete: 'Delete',
  };

  beforeEach(() => {
    vi.clearAllMocks();

    // Setup default translation mock
    mockTCompanies.mockImplementation(
      (key: string) => defaultTranslations[key] || key
    );

    // Setup common translation mock
    mockTCommon.mockImplementation(
      (key: string) => defaultCommonTranslations[key] || key
    );

    // Setup accessibility translation mock
    mockTAccessibility.mockImplementation((key: string) => {
      const translations: Record<string, string> = {
        companiesTable: 'Companies table',
      };
      return translations[key] || key;
    });

    // Setup default useCompaniesLogic mock (must include all fields from UseCompaniesLogicReturn)
    mockUseCompaniesLogic.mockReturnValue({
      companies: mockCompanies,
      loading: false,
      error: null,
      refetch: mockRefetch,
      totalCompanies: mockCompanies.length,
      pagination: { pageIndex: 0, pageSize: 20 },
      setPagination: vi.fn(),
      isProcessingAI: false,
      orphanScan: null,
      isScanning: false,
      isDeletingOrphans: false,
      scanForOrphans: vi.fn().mockResolvedValue(undefined),
      deleteOrphans: vi.fn().mockResolvedValue(0),
      clearOrphanScan: vi.fn(),
      handleAIRefresh: vi.fn().mockResolvedValue(undefined),
    });
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('rendering and structure', () => {
    it('should render page with correct data-testid', () => {
      render(<Companies />);

      expect(screen.getByTestId('page-companies')).toBeInTheDocument();
    });

    it('should render PageHeader with correct structure', () => {
      render(<Companies />);

      expect(screen.getByTestId('page-companies-header')).toBeInTheDocument();
      expect(screen.getByTestId('page-header-title')).toBeInTheDocument();
      expect(screen.getByTestId('page-header-actions')).toBeInTheDocument();
    });

    it('should render TableCard with correct structure', () => {
      render(<Companies />);

      expect(
        screen.getByTestId('page-companies-table-card')
      ).toBeInTheDocument();
      expect(screen.getByTestId('table-card-content')).toBeInTheDocument();
    });

    it('should render VirtualizedCompaniesTable component', () => {
      render(<Companies />);

      expect(screen.getByTestId('page-companies-table')).toBeInTheDocument();
    });

    it('should render Create button', () => {
      render(<Companies />);

      const button = screen.getByTestId('page-companies-create-button');
      expect(button).toBeInTheDocument();
      expect(button).toHaveTextContent('Create');
    });

    it('should apply correct container styling', () => {
      render(<Companies />);

      const container = screen.getByTestId('page-companies');
      expect(container).toHaveClass('px-6', 'py-5', 'max-w-7xl', 'mx-auto');
    });

    it('should set correct aria-label on TableCard', () => {
      render(<Companies />);

      const tableCard = screen.getByTestId('page-companies-table-card');
      expect(tableCard).toHaveAttribute('aria-label', 'Companies table');
    });

    it('should set correct contentId on TableCard', () => {
      render(<Companies />);

      const tableCard = screen.getByTestId('page-companies-table-card');
      expect(tableCard).toHaveAttribute('contentId', 'companies-table');
    });

    it('should set correct elevation on TableCard', () => {
      render(<Companies />);

      const tableCard = screen.getByTestId('page-companies-table-card');
      expect(tableCard).toHaveAttribute('elevation', 'sm');
    });
  });

  describe('translation keys', () => {
    it('should use correct translation key for title with count', () => {
      render(<Companies />);

      expect(mockTCompanies).toHaveBeenCalledWith('tableTitle');
      expect(screen.getByTestId('page-header-title')).toHaveTextContent(
        'Companies · 3'
      );
    });

    it('should use correct translation key for create button', () => {
      render(<Companies />);

      expect(mockTCommon).toHaveBeenCalledWith('create');
      expect(
        screen.getByTestId('page-companies-create-button')
      ).toHaveTextContent('Create');
    });

    it('should show 0 count when companies is null', () => {
      mockUseCompaniesLogic.mockReturnValue({
        ...defaultOrphanFields,
        companies: null as any,
        loading: false,
        error: null,
        refetch: mockRefetch,
        totalCompanies: 0,
      });

      render(<Companies />);

      expect(screen.getByTestId('page-header-title')).toHaveTextContent(
        'Companies · 0'
      );
    });
  });

  describe('useCompaniesLogic integration', () => {
    it('should pass companies data to VirtualizedCompaniesTable', () => {
      render(<Companies />);

      expect(screen.getByTestId('companies-count')).toHaveTextContent('3');
      expect(screen.getByTestId('company-company-1')).toHaveTextContent(
        'Acme Corp'
      );
      expect(screen.getByTestId('company-company-2')).toHaveTextContent(
        'Tech Inc'
      );
      expect(screen.getByTestId('company-company-3')).toHaveTextContent(
        'StartupXYZ'
      );
    });

    it('should pass loading state to VirtualizedCompaniesTable', () => {
      mockUseCompaniesLogic.mockReturnValue({
        ...defaultOrphanFields,
        companies: [],
        loading: true,
        error: null,
        refetch: mockRefetch,
      });

      render(<Companies />);

      expect(screen.getByTestId('companies-table-loading')).toHaveTextContent(
        'true'
      );
    });

    it('should pass error state to VirtualizedCompaniesTable', () => {
      const errorMessage = 'Failed to load companies';
      mockUseCompaniesLogic.mockReturnValue({
        ...defaultOrphanFields,
        companies: [],
        loading: false,
        error: errorMessage,
        refetch: mockRefetch,
      });

      render(<Companies />);

      expect(screen.getByTestId('companies-table-error')).toHaveTextContent(
        errorMessage
      );
    });

    it('should pass refetch handler to VirtualizedCompaniesTable as onRetry', () => {
      render(<Companies />);

      const retryButton = screen.getByTestId('companies-table-retry');
      expect(retryButton).toBeInTheDocument();
    });

    it('should wire row/bulk delete: onDeleteCompany deletes, onDeleted clears cache then refetches', async () => {
      const deleteCompany = vi.fn().mockResolvedValue(undefined);
      const clearCache = vi.fn();
      mockRefetch.mockResolvedValue(undefined);
      mockUseCompaniesLogic.mockReturnValue({
        ...mockUseCompaniesLogic(),
        deleteCompany,
        clearCache,
      });
      render(<Companies />);

      fireEvent.click(screen.getByTestId('companies-table-delete-run'));
      await waitFor(() => expect(mockRefetch).toHaveBeenCalled());

      expect(deleteCompany).toHaveBeenCalledWith('company-1');
      expect(clearCache).toHaveBeenCalledTimes(1);
      expect(mockRefetch).toHaveBeenCalledTimes(1);
      // The cache must be dropped BEFORE the refetch, or it serves stale rows.
      expect(clearCache.mock.invocationCallOrder[0]).toBeLessThan(
        mockRefetch.mock.invocationCallOrder[0]
      );
    });

    describe('page clamp after a delete', () => {
      const setPagination = vi.fn();
      const run = async (
        totalCompanies: number,
        pageIndex: number,
        pageSize = 20
      ) => {
        mockRefetch.mockResolvedValue(undefined);
        mockUseCompaniesLogic.mockReturnValue({
          ...mockUseCompaniesLogic(),
          totalCompanies,
          pagination: { pageIndex, pageSize },
          setPagination,
          deleteCompany: vi.fn().mockResolvedValue(undefined),
          clearCache: vi.fn(),
        });
        render(<Companies />);
        fireEvent.click(screen.getByTestId('companies-table-delete-run'));
        await waitFor(() => expect(mockRefetch).toHaveBeenCalled());
      };

      beforeEach(() => setPagination.mockClear());

      it('steps back when the delete empties the last page (21 rows, page 2, delete 1)', async () => {
        await run(21, 1);
        expect(setPagination).toHaveBeenCalledWith({
          pageIndex: 0,
          pageSize: 20,
        });
      });

      it('stays on the page while it still has rows', async () => {
        await run(25, 1);
        expect(setPagination).not.toHaveBeenCalled();
      });

      it('never goes below the first page when everything is deleted', async () => {
        await run(1, 0);
        expect(setPagination).not.toHaveBeenCalled();
      });
    });

    it('should handle empty companies array', () => {
      mockUseCompaniesLogic.mockReturnValue({
        ...defaultOrphanFields,
        companies: [],
        loading: false,
        error: null,
        refetch: mockRefetch,
      });

      render(<Companies />);

      expect(screen.getByTestId('companies-count')).toHaveTextContent('0');
    });
  });

  describe('create button', () => {
    it('should show Plus icon', () => {
      render(<Companies />);

      expect(screen.getByTestId('plus-icon')).toBeInTheDocument();
    });

    it('should apply correct icon styling', () => {
      render(<Companies />);

      const icon = screen.getByTestId('plus-icon');
      expect(icon).toHaveClass('h-4', 'w-4', 'mr-2');
    });

    it('should open CompanyModal when clicked', async () => {
      render(<Companies />);

      expect(screen.queryByTestId('company-modal')).not.toBeInTheDocument();

      const button = screen.getByTestId('page-companies-create-button');

      fireEvent.click(button);

      expect(screen.getByTestId('company-modal')).toBeInTheDocument();
    });

    it('should close CompanyModal via close button', async () => {
      render(<Companies />);

      // Open modal
      fireEvent.click(screen.getByTestId('page-companies-create-button'));
      expect(screen.getByTestId('company-modal')).toBeInTheDocument();

      // Close modal
      fireEvent.click(screen.getByTestId('company-modal-close'));
      expect(screen.queryByTestId('company-modal')).not.toBeInTheDocument();
    });

    it('should call refetch on successful company creation', async () => {
      render(<Companies />);

      // Open modal and submit
      fireEvent.click(screen.getByTestId('page-companies-create-button'));
      fireEvent.click(screen.getByTestId('company-modal-submit'));

      await waitFor(() => {
        expect(mockRefetch).toHaveBeenCalledTimes(1);
      });
    });

    it('should apply correct button styling', () => {
      render(<Companies />);

      const button = screen.getByTestId('page-companies-create-button');
      expect(button).toHaveClass('h-9', 'px-4');
    });
  });

  describe('accessibility', () => {
    it('should have proper semantic structure', () => {
      render(<Companies />);

      expect(screen.getByTestId('page-companies')).toBeInTheDocument();
      expect(screen.getByTestId('page-companies-header')).toBeInTheDocument();
      expect(
        screen.getByTestId('page-companies-table-card')
      ).toBeInTheDocument();
    });

    it('should provide aria-label for table region', () => {
      render(<Companies />);

      const tableCard = screen.getByTestId('page-companies-table-card');
      expect(tableCard).toHaveAttribute('aria-label', 'Companies table');
    });

    it('should have descriptive button text', () => {
      render(<Companies />);

      const button = screen.getByTestId('page-companies-create-button');
      expect(button).toHaveTextContent('Create');
    });
  });

  describe('error handling', () => {
    it('should render when useCompaniesLogic returns error', () => {
      mockUseCompaniesLogic.mockReturnValue({
        ...defaultOrphanFields,
        companies: [],
        loading: false,
        error: 'Network error',
        refetch: mockRefetch,
      });

      render(<Companies />);

      expect(screen.getByTestId('page-companies')).toBeInTheDocument();
      expect(screen.getByTestId('companies-table-error')).toHaveTextContent(
        'Network error'
      );
    });

    it('should pass error to VirtualizedCompaniesTable', () => {
      const errorMessage = 'Database connection failed';
      mockUseCompaniesLogic.mockReturnValue({
        ...defaultOrphanFields,
        companies: [],
        loading: false,
        error: errorMessage,
        refetch: mockRefetch,
      });

      render(<Companies />);

      expect(screen.getByTestId('companies-table-error')).toHaveTextContent(
        errorMessage
      );
    });

    it('should allow retry via onRetry prop', async () => {
      mockRefetch.mockClear();
      mockUseCompaniesLogic.mockReturnValue({
        ...defaultOrphanFields,
        companies: [],
        loading: false,
        error: 'Failed to load',
        refetch: mockRefetch,
      });

      render(<Companies />);

      const retryButton = screen.getByTestId('companies-table-retry');

      fireEvent.click(retryButton);

      await waitFor(() => {
        expect(mockRefetch).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('loading state', () => {
    it('should pass loading state to table component', () => {
      mockUseCompaniesLogic.mockReturnValue({
        ...defaultOrphanFields,
        companies: [],
        loading: true,
        error: null,
        refetch: mockRefetch,
      });

      render(<Companies />);

      expect(screen.getByTestId('companies-table-loading')).toHaveTextContent(
        'true'
      );
    });

    it('should show not loading when data is ready', () => {
      render(<Companies />);

      expect(screen.getByTestId('companies-table-loading')).toHaveTextContent(
        'false'
      );
    });
  });

  describe('component integration', () => {
    it('should integrate PageHeader, TableCard, and VirtualizedCompaniesTable', () => {
      render(<Companies />);

      expect(screen.getByTestId('page-companies-header')).toBeInTheDocument();
      expect(
        screen.getByTestId('page-companies-table-card')
      ).toBeInTheDocument();
      expect(screen.getByTestId('page-companies-table')).toBeInTheDocument();
    });

    it('should pass action button to PageHeader', () => {
      render(<Companies />);

      const headerActions = screen.getByTestId('page-header-actions');
      const createButton = screen.getByTestId('page-companies-create-button');

      expect(headerActions).toContainElement(createButton);
    });

    it('should wrap VirtualizedCompaniesTable in TableCard', () => {
      render(<Companies />);

      const tableCardContent = screen.getByTestId('table-card-content');
      const companiesTable = screen.getByTestId('page-companies-table');

      expect(tableCardContent).toContainElement(companiesTable);
    });
  });

  describe('hook dependencies', () => {
    it('should call useCompaniesLogic hook', () => {
      render(<Companies />);

      expect(mockUseCompaniesLogic).toHaveBeenCalled();
    });

    it('should call useTranslation hook', () => {
      render(<Companies />);

      expect(mockTCompanies).toHaveBeenCalled();
    });
  });

  describe('data flow', () => {
    it('should pass all props from useCompaniesLogic to table component', () => {
      render(<Companies />);

      // Companies
      expect(screen.getByTestId('companies-count')).toHaveTextContent('3');

      // Loading
      expect(screen.getByTestId('companies-table-loading')).toHaveTextContent(
        'false'
      );

      // Error
      expect(screen.getByTestId('companies-table-error')).toHaveTextContent(
        'null'
      );
    });

    it('should update when useCompaniesLogic data changes', () => {
      const { rerender } = render(<Companies />);

      expect(screen.getByTestId('companies-count')).toHaveTextContent('3');

      // Update mock to return different data
      mockUseCompaniesLogic.mockReturnValue({
        ...defaultOrphanFields,
        companies: [mockCompanies[0]],
        loading: false,
        error: null,
        refetch: mockRefetch,
      });

      rerender(<Companies />);

      expect(screen.getByTestId('companies-count')).toHaveTextContent('1');
    });
  });

  describe('edge cases', () => {
    it('should handle null companies gracefully', () => {
      mockUseCompaniesLogic.mockReturnValue({
        ...defaultOrphanFields,
        companies: null as any,
        loading: false,
        error: null,
        refetch: mockRefetch,
      });

      render(<Companies />);

      expect(screen.getByTestId('page-companies')).toBeInTheDocument();
    });

    it('should handle missing translation keys', () => {
      mockTCompanies.mockImplementation((key: string) => `missing.${key}`);

      render(<Companies />);

      expect(screen.getByTestId('page-header-title')).toHaveTextContent(
        'missing.tableTitle'
      );
    });

    it('should handle concurrent loading state', () => {
      mockUseCompaniesLogic.mockReturnValue({
        ...defaultOrphanFields,
        companies: [],
        loading: true,
        error: null,
        refetch: mockRefetch,
      });

      render(<Companies />);

      expect(screen.getByTestId('companies-table-loading')).toHaveTextContent(
        'true'
      );
    });
  });
});
