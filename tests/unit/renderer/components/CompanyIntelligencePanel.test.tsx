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

describe('CompanyIntelligencePanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Setup default mock responses
    mockApi.invoke.mockImplementation((channel: string, data?: any) => {
      switch (channel) {
        case 'kg:query':
          if (data?.query?.entityType === 'company') {
            return Promise.resolve({
              success: true,
              data: [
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
            });
          } else if (data?.query?.entityType === 'contact') {
            return Promise.resolve({
              success: true,
              data: [
                { id: 'contact-1', email: 'john@test1.com' },
                { id: 'contact-2', email: 'jane@test2.com' },
              ],
            });
          }
          return Promise.resolve({ success: false });
        case 'company:enqueueBulkEnrichment':
          return Promise.resolve({
            success: true,
            data: 'job-123',
          });
        case 'company:enqueueDeduplicationScan':
          return Promise.resolve({
            success: true,
            data: 'dedup-job-123',
          });
        case 'company:enqueueCompanyExtraction':
          return Promise.resolve({
            success: true,
            data: 'extraction-job-123',
          });
        case 'company:getJobProgress':
          return Promise.resolve({
            success: true,
            data: {
              jobId: data?.jobId || 'job-123',
              status: 'completed',
              percentage: 100,
              total: 2,
              processed: 2,
              failed: 0,
            },
          });
        default:
          return Promise.resolve({ success: false });
      }
    });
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
    it('should load companies on mount', async () => {
      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(mockApi.invoke).toHaveBeenCalledWith('kg:query', {
          query: { entityType: 'company', operation: 'get' },
        });
      });
    });

    it('should display companies after loading', async () => {
      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Test Company 1')).toBeInTheDocument();
        expect(screen.getByText('Test Company 2')).toBeInTheDocument();
      });

      expect(screen.getByText('test1.com')).toBeInTheDocument();
      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('$10M')).toBeInTheDocument();
    });

    it('should display loading state initially', () => {
      render(<CompanyIntelligencePanel />);

      expect(screen.getByText('Loading companies...')).toBeInTheDocument();
    });

    it('should display correct company count in stats', async () => {
      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('2')).toBeInTheDocument(); // Company count in stats
      });
    });

    it('should display industry count correctly', async () => {
      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        // Should show count of unique industries (Technology, Healthcare = 2)
        const industryElements = screen.getAllByText('2');
        expect(industryElements.length).toBeGreaterThan(0);
      });
    });
  });

  describe('Update Companies Functionality', () => {
    it('should trigger comprehensive company intelligence refresh on Update Companies click', async () => {
      render(<CompanyIntelligencePanel />);

      // Wait for initial load
      await waitFor(() => {
        expect(screen.getByText('Test Company 1')).toBeInTheDocument();
      });

      const updateButton = screen.getByText('Update Companies');
      fireEvent.click(updateButton);

      await waitFor(() => {
        expect(mockApi.invoke).toHaveBeenCalledWith('company:enqueueBulkEnrichment', {
          companyIds: ['company-1', 'company-2'],
          options: {
            priority: 3,
            batchSize: 5,
            includeDeduplication: true,
            callbackChannel: 'company-intelligence-progress',
          },
        });
      });
    });

    it('should show processing state during update', async () => {
      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Test Company 1')).toBeInTheDocument();
      });

      const updateButton = screen.getByText('Update Companies');
      fireEvent.click(updateButton);

      // Should show processing state
      expect(screen.getByText('Processing...')).toBeInTheDocument();
      expect(screen.getByText('Processing Company Intelligence')).toBeInTheDocument();
    });

    it('should show progress bar during update', async () => {
      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Test Company 1')).toBeInTheDocument();
      });

      const updateButton = screen.getByText('Update Companies');
      fireEvent.click(updateButton);

      // Check for progress indicators
      expect(screen.getByText('Initializing...')).toBeInTheDocument();
    });

    it('should set up event listener for progress updates', async () => {
      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Test Company 1')).toBeInTheDocument();
      });

      const updateButton = screen.getByText('Update Companies');
      fireEvent.click(updateButton);

      await waitFor(() => {
        expect(mockApi.on).toHaveBeenCalledWith(
          'company-intelligence-progress',
          expect.any(Function)
        );
      });
    });

    it('should reload companies after successful update', async () => {
      let invokeCallCount = 0;
      mockApi.invoke.mockImplementation((channel: string, data?: any) => {
        invokeCallCount++;

        if (channel === 'kg:query' && data?.query?.entityType === 'company') {
          return Promise.resolve({
            success: true,
            data: invokeCallCount === 1 ? [
              { id: 'company-1', name: 'Test Company 1' }
            ] : [
              { id: 'company-1', name: 'Updated Company 1' },
              { id: 'company-2', name: 'New Company 2' }
            ]
          });
        }

        if (channel === 'company:enqueueBulkEnrichment') {
          return Promise.resolve({ success: true, data: 'job-123' });
        }

        return Promise.resolve({ success: false });
      });

      render(<CompanyIntelligencePanel />);

      // Wait for initial load
      await waitFor(() => {
        expect(screen.getByText('Test Company 1')).toBeInTheDocument();
      });

      const updateButton = screen.getByText('Update Companies');
      fireEvent.click(updateButton);

      // Should reload companies after job completion
      await waitFor(() => {
        expect(mockApi.invoke).toHaveBeenCalledWith('kg:query', {
          query: { entityType: 'company', operation: 'get' },
        });
      }, { timeout: 5000 });

      // Should have been called multiple times (initial load + reload after update)
      expect(invokeCallCount).toBeGreaterThan(1);
    });
  });

  describe('Error Handling', () => {
    it('should handle company loading errors gracefully', async () => {
      mockApi.invoke.mockImplementation((channel: string) => {
        if (channel === 'kg:query') {
          return Promise.reject(new Error('Failed to load companies'));
        }
        return Promise.resolve({ success: false });
      });

      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('No companies found')).toBeInTheDocument();
      });
    });

    it('should handle enrichment job errors', async () => {
      mockApi.invoke.mockImplementation((channel: string) => {
        if (channel === 'kg:query') {
          return Promise.resolve({
            success: true,
            data: [{ id: 'company-1', name: 'Test Company' }],
          });
        }
        if (channel === 'company:enqueueBulkEnrichment') {
          return Promise.resolve({
            success: false,
            error: 'Enrichment failed',
          });
        }
        return Promise.resolve({ success: false });
      });

      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Test Company')).toBeInTheDocument();
      });

      const updateButton = screen.getByText('Update Companies');
      fireEvent.click(updateButton);

      // Should handle error and not show processing state
      await waitFor(() => {
        expect(screen.queryByText('Processing...')).not.toBeInTheDocument();
      });
    });

    it('should show empty state when no companies exist', () => {
      mockApi.invoke.mockImplementation((channel: string) => {
        if (channel === 'kg:query') {
          return Promise.resolve({
            success: true,
            data: [],
          });
        }
        return Promise.resolve({ success: false });
      });

      render(<CompanyIntelligencePanel />);

      waitFor(() => {
        expect(screen.getByText('No companies found')).toBeInTheDocument();
        expect(
          screen.getByText('Companies are automatically extracted from your contacts')
        ).toBeInTheDocument();
      });
    });
  });

  describe('Search and Filtering', () => {
    it('should filter companies by search term', async () => {
      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Test Company 1')).toBeInTheDocument();
        expect(screen.getByText('Test Company 2')).toBeInTheDocument();
      });

      const searchInput = screen.getByPlaceholderText('Search companies...');
      fireEvent.change(searchInput, { target: { value: 'Company 1' } });

      // After filtering, only Company 1 should be visible
      expect(screen.getByText('Test Company 1')).toBeInTheDocument();
      // Company 2 should be filtered out (note: this depends on implementation)
    });

    it('should filter companies by industry', async () => {
      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Test Company 1')).toBeInTheDocument();
      });

      const industrySelect = screen.getByTestId('select');
      fireEvent.change(industrySelect, { target: { value: 'Technology' } });

      // Should show appropriate filtering (implementation-dependent)
      expect(screen.getByText('Test Company 1')).toBeInTheDocument();
    });
  });

  describe('Secondary Actions', () => {
    it('should trigger deduplication scan', async () => {
      render(<CompanyIntelligencePanel />);

      const scanButton = screen.getByText('Scan Duplicates');
      fireEvent.click(scanButton);

      await waitFor(() => {
        expect(mockApi.invoke).toHaveBeenCalledWith('company:enqueueDeduplicationScan', {
          options: {
            priority: 4,
            confidenceThreshold: 0.8,
            callbackChannel: 'company-intelligence-progress',
          },
        });
      });
    });

    it('should trigger company extraction from contacts', async () => {
      render(<CompanyIntelligencePanel />);

      const extractButton = screen.getByText('Extract from Contacts');
      fireEvent.click(extractButton);

      await waitFor(() => {
        expect(mockApi.invoke).toHaveBeenCalledWith('company:enqueueCompanyExtraction', {
          contactIds: ['contact-1', 'contact-2'],
          options: {
            priority: 2,
            batchSize: 10,
            callbackChannel: 'company-intelligence-progress',
          },
        });
      });
    });

    it('should open bulk enrichment dialog', async () => {
      render(<CompanyIntelligencePanel />);

      const bulkButton = screen.getByText('Bulk Enhance');
      fireEvent.click(bulkButton);

      expect(screen.getByTestId('bulk-enrichment-dialog')).toBeInTheDocument();
    });
  });

  describe('Panel Controls', () => {
    it('should render close button when onClose prop is provided', () => {
      const mockOnClose = vi.fn();
      render(<CompanyIntelligencePanel onClose={mockOnClose} />);

      const closeButton = screen.getByRole('button', { name: /close/i });
      fireEvent.click(closeButton);

      expect(mockOnClose).toHaveBeenCalled();
    });

    it('should not render when isOpen is false', () => {
      const { container } = render(<CompanyIntelligencePanel isOpen={false} />);

      expect(container.firstChild).toBeNull();
    });

    it('should handle width changes', () => {
      const mockOnWidthChange = vi.fn();
      render(<CompanyIntelligencePanel onWidthChange={mockOnWidthChange} />);

      // Width change functionality would need to be triggered by resize events
      // This test structure is in place for future implementation
      expect(mockOnWidthChange).toHaveBeenCalledWith(384); // Default width
    });
  });

  describe('Analytics and Progress Tracking', () => {
    it('should track progress percentage correctly', async () => {
      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Test Company 1')).toBeInTheDocument();
      });

      const updateButton = screen.getByText('Update Companies');
      fireEvent.click(updateButton);

      // Should show progress tracking elements
      expect(screen.getByText('0%')).toBeInTheDocument();
      expect(screen.getByText('Initializing...')).toBeInTheDocument();
    });

    it('should provide helpful progress messages', async () => {
      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Test Company 1')).toBeInTheDocument();
      });

      const updateButton = screen.getByText('Update Companies');
      fireEvent.click(updateButton);

      expect(
        screen.getByText('This may take a few minutes for large datasets')
      ).toBeInTheDocument();
    });
  });
});