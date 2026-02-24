import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import CompanyIntelligencePanel from '../../../../src/renderer/src/components/AIAssistant/panels/CompanyIntelligencePanel';

// Mock window.api
const mockApi = {
  invoke: vi.fn(),
  on: vi.fn(() => vi.fn()), // Mock event listener cleanup function
};

Object.defineProperty(window, 'api', {
  value: mockApi,
  writable: true,
});

// Mock logger
vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  },
}));

// Mock UI components
vi.mock('../../../../src/renderer/src/ui', () => ({
  Button: ({ children, onClick, disabled, className, size, variant }: any) => (
    <button
      onClick={onClick}
      disabled={disabled}
      className={className}
      data-testid="button"
      data-size={size}
      data-variant={variant}
    >
      {children}
    </button>
  ),
  Card: ({ children, className }: any) => (
    <div data-testid="card" className={className}>
      {children}
    </div>
  ),
  CardContent: ({ children, className }: any) => (
    <div data-testid="card-content" className={className}>
      {children}
    </div>
  ),
  CardHeader: ({ children, className }: any) => (
    <div data-testid="card-header" className={className}>
      {children}
    </div>
  ),
  CardTitle: ({ children, className }: any) => (
    <h3 data-testid="card-title" className={className}>
      {children}
    </h3>
  ),
  Badge: ({ children, className }: any) => (
    <span data-testid="badge" className={className}>
      {children}
    </span>
  ),
  Input: ({ value, onChange, placeholder, className }: any) => (
    <input
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      className={className}
      data-testid="input"
    />
  ),
  Select: ({ value, onValueChange, children }: any) => (
    <select
      value={value}
      onChange={(e) => onValueChange(e.target.value)}
      data-testid="select"
    >
      {children}
    </select>
  ),
  SelectContent: ({ children }: any) => <div data-testid="select-content">{children}</div>,
  SelectItem: ({ value, children }: any) => (
    <option value={value} data-testid="select-item">
      {children}
    </option>
  ),
  SelectTrigger: ({ children, className }: any) => (
    <div data-testid="select-trigger" className={className}>
      {children}
    </div>
  ),
  SelectValue: ({ placeholder }: any) => (
    <span data-testid="select-value">{placeholder}</span>
  ),
  // Dialog components - the missing components causing the test failures
  Dialog: ({ children, open, onOpenChange }: any) =>
    open ? (
      <div data-testid="dialog" onClick={() => onOpenChange?.(false)}>
        {children}
      </div>
    ) : null,
  DialogContent: ({ children, className }: any) => (
    <div data-testid="dialog-content" className={className}>
      {children}
    </div>
  ),
  DialogHeader: ({ children, className }: any) => (
    <div data-testid="dialog-header" className={className}>
      {children}
    </div>
  ),
  DialogTitle: ({ children, className }: any) => (
    <h2 data-testid="dialog-title" className={className}>
      {children}
    </h2>
  ),
  DialogDescription: ({ children, className }: any) => (
    <p data-testid="dialog-description" className={className}>
      {children}
    </p>
  ),
  DialogFooter: ({ children, className }: any) => (
    <div data-testid="dialog-footer" className={className}>
      {children}
    </div>
  ),
  DialogTrigger: ({ children, asChild }: any) =>
    asChild ? children : <button data-testid="dialog-trigger">{children}</button>,
  DialogClose: ({ children, asChild }: any) =>
    asChild ? children : <button data-testid="dialog-close">{children}</button>,
  Progress: ({ value, className }: any) => (
    <div data-testid="progress" className={className} data-value={value}>
      <div style={{ width: `${value}%` }} />
    </div>
  ),
}));

// Mock BulkEnrichmentDialog
vi.mock('../../../../src/renderer/src/components/Company/BulkEnrichmentDialog', () => ({
  default: ({ isOpen, onClose, onEnrichmentComplete }: any) =>
    isOpen ? (
      <div data-testid="bulk-enrichment-dialog">
        <button onClick={onClose} data-testid="close-dialog">
          Close
        </button>
        <button onClick={onEnrichmentComplete} data-testid="complete-enrichment">
          Complete Enrichment
        </button>
      </div>
    ) : null,
}));

// Mock SmartMergeDialog
vi.mock('../../../../src/renderer/src/components/Company/SmartMergeDialog', () => ({
  default: ({ isOpen, onClose, onMergeComplete }: any) =>
    isOpen ? (
      <div data-testid="smart-merge-dialog">
        <button onClick={onClose} data-testid="close-merge-dialog">
          Close
        </button>
        <button onClick={onMergeComplete} data-testid="complete-merge">
          Complete Merge
        </button>
      </div>
    ) : null,
}));

// Mock CompanyExtractionDialog
vi.mock('../../../../src/renderer/src/components/Company/CompanyExtractionDialog', () => ({
  default: ({ isOpen, onClose, onExtractionComplete }: any) =>
    isOpen ? (
      <div data-testid="company-extraction-dialog">
        <button onClick={onClose} data-testid="close-extraction-dialog">
          Close
        </button>
        <button onClick={onExtractionComplete} data-testid="complete-extraction">
          Complete Extraction
        </button>
      </div>
    ) : null,
}));

// Hoisted mock functions for proper vitest mocking
const {
  mockUpdateCompanies,
  mockAnalyzeSpecificCompany,
  mockTriggerDeduplicationScan,
  mockExtractCompaniesFromContacts,
  mockLoadCompanies,
  mockLoadDuplicates,
  defaultHookReturn,
  mockUseCompanyIntelligence,
} = vi.hoisted(() => {
  const mockUpdateCompanies = vi.fn();
  const mockAnalyzeSpecificCompany = vi.fn();
  const mockTriggerDeduplicationScan = vi.fn();
  const mockExtractCompaniesFromContacts = vi.fn();
  const mockLoadCompanies = vi.fn();
  const mockLoadDuplicates = vi.fn();

  const defaultHookReturn = {
    companies: [
      {
        id: 'company-1',
        name: 'Test Company 1',
        domain: 'test1.com',
        industry: 'Technology',
        ceo: 'John Doe',
        revenue: '$10M',
        country: 'USA',
      },
      {
        id: 'company-2',
        name: 'Test Company 2',
        domain: 'test2.com',
        industry: 'Healthcare',
        ceo: 'Jane Smith',
        revenue: '$5M',
        country: 'Canada',
      },
    ],
    analyses: [],
    duplicates: [],
    isLoading: false,
    isAnalyzing: false,
    analysisProgress: 0,
    updateCompanies: mockUpdateCompanies,
    analyzeSpecificCompany: mockAnalyzeSpecificCompany,
    triggerDeduplicationScan: mockTriggerDeduplicationScan,
    extractCompaniesFromContacts: mockExtractCompaniesFromContacts,
    loadCompanies: mockLoadCompanies,
    loadDuplicates: mockLoadDuplicates,
  };

  const mockUseCompanyIntelligence = vi.fn(() => defaultHookReturn);

  return {
    mockUpdateCompanies,
    mockAnalyzeSpecificCompany,
    mockTriggerDeduplicationScan,
    mockExtractCompaniesFromContacts,
    mockLoadCompanies,
    mockLoadDuplicates,
    defaultHookReturn,
    mockUseCompanyIntelligence,
  };
});

vi.mock('../../../../src/renderer/src/hooks/domain/useCompanyIntelligence', () => ({
  useCompanyIntelligence: mockUseCompanyIntelligence,
}));

// Mock Company components
vi.mock('../../../../src/renderer/src/components/Company/CompanyIntelligencePanelHeader', () => ({
  default: ({ onClose, isAnalyzing, analysisProgress }: any) => (
    <div data-testid="company-intelligence-panel-header">
      <h2>Company Intelligence</h2>
      <p>AI-powered company analysis and insights</p>
      {onClose && (
        <button onClick={onClose} data-testid="close-panel">
          Close
        </button>
      )}
      {isAnalyzing && (
        <div data-testid="analysis-status">
          <span>Processing Company Intelligence</span>
          <span>{analysisProgress}%</span>
        </div>
      )}
    </div>
  ),
}));

vi.mock('../../../../src/renderer/src/components/Company/CompanyActionButtons', () => ({
  default: ({
    isAnalyzing,
    onUpdateCompanies,
    onBulkEnrichment,
    onScanDuplicates,
    onExtractFromContacts,
    onAutoExtract
  }: any) => (
    <div data-testid="company-action-buttons">
      <button
        onClick={onUpdateCompanies}
        disabled={isAnalyzing}
        data-testid="update-companies"
      >
        {isAnalyzing ? 'Processing...' : 'Update Companies'}
      </button>
      <button onClick={onBulkEnrichment} data-testid="bulk-enhance">
        Bulk Enhance
      </button>
      <button onClick={onScanDuplicates} data-testid="scan-duplicates">
        Scan Duplicates
      </button>
      <button onClick={onExtractFromContacts} data-testid="extract-from-contacts">
        Extract from Contacts
      </button>
      {onAutoExtract && (
        <button onClick={onAutoExtract} data-testid="auto-extract">
          Auto Extract
        </button>
      )}
    </div>
  ),
}));

vi.mock('../../../../src/renderer/src/components/Company/CompanyFilters', () => ({
  default: ({
    searchTerm,
    selectedIndustry,
    industries,
    onSearchChange,
    onIndustryChange
  }: any) => (
    <div data-testid="company-filters">
      <input
        value={searchTerm}
        onChange={(e) => onSearchChange(e.target.value)}
        placeholder="Search companies..."
        data-testid="search-input"
      />
      <select
        value={selectedIndustry}
        onChange={(e) => onIndustryChange(e.target.value)}
        data-testid="industry-filter"
      >
        <option value="all">All Industries</option>
        {industries.map((industry: string) => (
          <option key={industry} value={industry}>
            {industry}
          </option>
        ))}
      </select>
    </div>
  ),
}));

vi.mock('../../../../src/renderer/src/components/Company/CompanyStatsCard', () => ({
  default: ({ totalCompanies, analyzedCount, industriesCount }: any) => (
    <div data-testid="company-stats-card">
      <div data-testid="total-companies">{totalCompanies}</div>
      <div data-testid="analyzed-count">{analyzedCount}</div>
      <div data-testid="industries-count">{industriesCount}</div>
    </div>
  ),
}));

vi.mock('../../../../src/renderer/src/components/Company/CompanyList', () => ({
  default: ({ companies, isLoading, onAnalyzeCompany }: any) => (
    <div data-testid="company-list">
      {isLoading ? (
        <div>Loading companies...</div>
      ) : companies.length === 0 ? (
        <div>
          <div>No companies found</div>
          <div>Companies are automatically extracted from your contacts</div>
        </div>
      ) : (
        companies.map((company: any) => (
          <div key={company.id} data-testid="company-item">
            <div>{company.name}</div>
            <div>{company.domain}</div>
            <div>{company.ceo}</div>
            <div>{company.revenue}</div>
            <button
              onClick={() => onAnalyzeCompany(company)}
              data-testid="analyze-company"
            >
              Analyze
            </button>
          </div>
        ))
      )}
    </div>
  ),
}));

describe('CompanyIntelligencePanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset the mock to use default return value
    mockUseCompanyIntelligence.mockReturnValue(defaultHookReturn);
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('Component Rendering', () => {
    it('should render the Company Intelligence panel with correct title', () => {
      render(<CompanyIntelligencePanel />);

      expect(screen.getByText('Company Intelligence')).toBeInTheDocument();
      expect(
        screen.getByText('AI-powered company analysis and insights')
      ).toBeInTheDocument();
    });

    it('should render Update Companies button instead of Refresh All', () => {
      render(<CompanyIntelligencePanel />);

      expect(screen.getByText('Update Companies')).toBeInTheDocument();
      expect(screen.queryByText('Refresh All')).not.toBeInTheDocument();
    });

    it('should render other action buttons', () => {
      render(<CompanyIntelligencePanel />);

      expect(screen.getByText('Bulk Enhance')).toBeInTheDocument();
      expect(screen.getByText('Scan Duplicates')).toBeInTheDocument();
      expect(screen.getByText('Extract from Contacts')).toBeInTheDocument();
    });

    it('should render search input and industry filter', () => {
      render(<CompanyIntelligencePanel />);

      expect(screen.getByPlaceholderText('Search companies...')).toBeInTheDocument();
      expect(screen.getByText('All Industries')).toBeInTheDocument();
    });
  });

  describe('Company Loading and Display', () => {
    it('should display companies from hook', () => {
      render(<CompanyIntelligencePanel />);

      expect(screen.getByText('Test Company 1')).toBeInTheDocument();
      expect(screen.getByText('Test Company 2')).toBeInTheDocument();
      expect(screen.getByText('test1.com')).toBeInTheDocument();
      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('$10M')).toBeInTheDocument();
    });

    it('should display correct company count in stats', () => {
      render(<CompanyIntelligencePanel />);

      expect(screen.getByTestId('total-companies')).toHaveTextContent('2');
    });

    it('should display industry count correctly', () => {
      render(<CompanyIntelligencePanel />);

      // Should show count of unique industries (Technology, Healthcare = 2)
      expect(screen.getByTestId('industries-count')).toHaveTextContent('2');
    });
  });

  describe('Update Companies Functionality', () => {
    it('should trigger company update when button is clicked', () => {
      render(<CompanyIntelligencePanel />);

      const updateButton = screen.getByTestId('update-companies');
      fireEvent.click(updateButton);

      expect(mockUpdateCompanies).toHaveBeenCalled();
    });

    it('should show processing state when analyzing', () => {
      // Override the hook mock to show analyzing state
      mockUseCompanyIntelligence.mockReturnValueOnce({
        ...defaultHookReturn,
        companies: [],
        isAnalyzing: true,
        analysisProgress: 50,
      });

      render(<CompanyIntelligencePanel />);

      expect(screen.getByText('Processing...')).toBeInTheDocument();
      expect(screen.getByText('Processing Company Intelligence')).toBeInTheDocument();
      expect(screen.getByText('50%')).toBeInTheDocument();
    });
  });

  describe('Error Handling', () => {
    it('should show empty state when no companies exist', () => {
      // Override the hook mock to return no companies
      mockUseCompanyIntelligence.mockReturnValueOnce({
        ...defaultHookReturn,
        companies: [],
      });

      render(<CompanyIntelligencePanel />);

      expect(screen.getByText('No companies found')).toBeInTheDocument();
      expect(
        screen.getByText('Companies are automatically extracted from your contacts')
      ).toBeInTheDocument();
    });
  });

  describe('Search and Filtering', () => {
    it('should render search and filter controls', () => {
      render(<CompanyIntelligencePanel />);

      expect(screen.getByTestId('search-input')).toBeInTheDocument();
      expect(screen.getByTestId('industry-filter')).toBeInTheDocument();
    });
  });

  describe('Secondary Actions', () => {
    it('should render action buttons', () => {
      render(<CompanyIntelligencePanel />);

      expect(screen.getByTestId('bulk-enhance')).toBeInTheDocument();
      expect(screen.getByTestId('scan-duplicates')).toBeInTheDocument();
      expect(screen.getByTestId('extract-from-contacts')).toBeInTheDocument();
    });

    it('should open bulk enrichment dialog', () => {
      render(<CompanyIntelligencePanel />);

      const bulkButton = screen.getByTestId('bulk-enhance');
      fireEvent.click(bulkButton);

      expect(screen.getByTestId('bulk-enrichment-dialog')).toBeInTheDocument();
    });
  });

  describe('Panel Controls', () => {
    it('should render close button when onClose prop is provided', () => {
      const mockOnClose = vi.fn();
      render(<CompanyIntelligencePanel onClose={mockOnClose} />);

      const closeButton = screen.getByTestId('close-panel');
      fireEvent.click(closeButton);

      expect(mockOnClose).toHaveBeenCalled();
    });

    it('should not render when isOpen is false', () => {
      const { container } = render(<CompanyIntelligencePanel isOpen={false} />);

      expect(container.firstChild).toBeNull();
    });

    it('should accept onWidthChange prop', () => {
      const mockOnWidthChange = vi.fn();
      render(<CompanyIntelligencePanel onWidthChange={mockOnWidthChange} />);

      // The component should render without error when onWidthChange is provided
      expect(screen.getByText('Company Intelligence')).toBeInTheDocument();
    });
  });
});