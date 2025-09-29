import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import CompanyExtractionDialog from '../../../src/renderer/src/components/Company/CompanyExtractionDialog';

// Mock the KG API calls
const mockKgApi = {
  entity: {
    create: vi.fn(),
    getByType: vi.fn(),
  },
  workflow: {
    extractCompanies: vi.fn(),
  },
  intelligence: {
    extractEntities: vi.fn(),
  },
};

// Mock window.kg
Object.defineProperty(window, 'kg', {
  value: mockKgApi,
  writable: true,
});

// Pure KG-first: NO window.api compatibility layer

// Mock lucide-react icons
vi.mock('lucide-react', () => ({
  Building2: ({ className }: { className?: string }) => (
    <div data-testid="building2-icon" className={className} />
  ),
  Globe: ({ className }: { className?: string }) => (
    <div data-testid="globe-icon" className={className} />
  ),
  Mail: ({ className }: { className?: string }) => (
    <div data-testid="mail-icon" className={className} />
  ),
  CheckCircle2: ({ className }: { className?: string }) => (
    <div data-testid="check-circle-icon" className={className} />
  ),
  XCircle: ({ className }: { className?: string }) => (
    <div data-testid="x-circle-icon" className={className} />
  ),
  Loader2: ({ className }: { className?: string }) => (
    <div data-testid="loader-icon" className={className} />
  ),
  AlertCircle: ({ className }: { className?: string }) => (
    <div data-testid="alert-circle-icon" className={className} />
  ),
  ArrowRight: ({ className }: { className?: string }) => (
    <div data-testid="arrow-right-icon" className={className} />
  ),
  User: ({ className }: { className?: string }) => (
    <div data-testid="user-icon" className={className} />
  ),
  Plus: ({ className }: { className?: string }) => (
    <div data-testid="plus-icon" className={className} />
  ),
  X: ({ className }: { className?: string }) => (
    <div data-testid="x-icon" className={className} />
  ),
  Check: ({ className }: { className?: string }) => (
    <div data-testid="check-icon" className={className} />
  ),
}));

// Mock react-hot-toast
vi.mock('react-hot-toast', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(),
  },
}));

// Mock logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('CompanyExtractionDialog', () => {
  const mockOnClose = vi.fn();
  const mockOnExtractionComplete = vi.fn();

  const defaultProps = {
    isOpen: true,
    onClose: mockOnClose,
    onExtractionComplete: mockOnExtractionComplete,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    window.kg.invoke.mockClear();
    mockKgApi.entity.create.mockClear();
    mockKgApi.entity.getByType.mockClear();
    mockKgApi.workflow.extractCompanies.mockClear();
    mockKgApi.intelligence.extractEntities.mockClear();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders the initial extraction step', () => {
    render(<CompanyExtractionDialog {...defaultProps} />);

    expect(screen.getByText('Auto-Extract Companies')).toBeInTheDocument();
    expect(
      screen.getByText('Extract Companies from Contacts')
    ).toBeInTheDocument();
    expect(screen.getByText('Start Extraction')).toBeInTheDocument();
    expect(screen.getByTestId('building2-icon')).toBeInTheDocument();
  });

  it('does not render when isOpen is false', () => {
    render(<CompanyExtractionDialog {...defaultProps} isOpen={false} />);

    expect(
      screen.queryByText('Auto-Extract Companies')
    ).not.toBeInTheDocument();
  });

  it('calls the extraction API when Start Extraction is clicked', async () => {
    const mockExtractedCompanies = [
      {
        id: 'comp-1',
        name: 'Test Company',
        domain: 'test.com',
        website: 'https://test.com',
        confidence_score: 0.85,
        source: 'test@test.com',
        sourceContact: {
          id: 'contact-1',
          name: 'John Doe',
          email: 'test@test.com',
        },
        isNew: true,
      },
    ];

    const mockSummary = {
      processed: 10,
      extracted: 1,
      errors: [],
    };

    mockKgApi.workflow.extractCompanies.mockResolvedValueOnce({
      success: true,
      data: {
        extractedCompanies: mockExtractedCompanies,
        summary: mockSummary,
      },
    });

    render(<CompanyExtractionDialog {...defaultProps} />);

    const startButton = screen.getByText('Start Extraction');
    fireEvent.click(startButton);

    // Test that the API is called correctly
    await waitFor(() => {
      expect(window.kg.invoke).toHaveBeenCalledWith('company:extractCompaniesForReview');
    });

    // Test that the underlying KG workflow is called through the redirect
    await waitFor(() => {
      expect(mockKgApi.workflow.extractCompanies).toHaveBeenCalled();
    });

    expect(screen.getByText('Test Company')).toBeInTheDocument();
    expect(screen.getByText('test.com')).toBeInTheDocument();
    expect(screen.getByText('John Doe')).toBeInTheDocument();
  });

  it('shows error when extraction fails', async () => {
    window.kg.invoke.mockResolvedValueOnce({
      success: false,
      error: 'Extraction failed',
    });

    render(<CompanyExtractionDialog {...defaultProps} />);

    const startButton = screen.getByText('Start Extraction');
    fireEvent.click(startButton);

    await waitFor(() => {
      expect(window.kg.invoke).toHaveBeenCalledWith(
        'company:extractCompaniesForReview'
      );
    });

    // Should stay on extraction step
    expect(screen.getByText('Start Extraction')).toBeInTheDocument();
  });

  it('allows selecting and deselecting companies', async () => {
    const mockExtractedCompanies = [
      {
        id: 'comp-1',
        name: 'Test Company 1',
        domain: 'test1.com',
        website: 'https://test1.com',
        confidence_score: 0.85,
        source: 'test1@test1.com',
        sourceContact: {
          id: 'contact-1',
          name: 'John Doe',
          email: 'test1@test1.com',
        },
        isNew: true,
      },
      {
        id: 'comp-2',
        name: 'Test Company 2',
        domain: 'test2.com',
        website: 'https://test2.com',
        confidence_score: 0.75,
        source: 'test2@test2.com',
        sourceContact: {
          id: 'contact-2',
          name: 'Jane Smith',
          email: 'test2@test2.com',
        },
        isNew: true,
      },
    ];

    window.kg.invoke.mockResolvedValueOnce({
      success: true,
      data: {
        extractedCompanies: mockExtractedCompanies,
        summary: { processed: 10, extracted: 2, errors: [] },
      },
    });

    render(<CompanyExtractionDialog {...defaultProps} />);

    // Start extraction
    fireEvent.click(screen.getByText('Start Extraction'));

    await waitFor(() => {
      expect(
        screen.getByText('Review Extracted Companies')
      ).toBeInTheDocument();
    });

    // Initially all should be selected
    expect(screen.getByText('Create 2 Companies')).toBeInTheDocument();

    // Deselect all
    fireEvent.click(screen.getByText('Deselect All'));
    expect(screen.getByText('Create 0 Companies')).toBeInTheDocument();

    // Select all
    fireEvent.click(screen.getByText('Select All'));
    expect(screen.getByText('Create 2 Companies')).toBeInTheDocument();
  });

  it('creates selected companies when Create button is clicked', async () => {
    const mockExtractedCompanies = [
      {
        id: 'comp-1',
        name: 'Test Company',
        domain: 'test.com',
        website: 'https://test.com',
        confidence_score: 0.85,
        source: 'test@test.com',
        sourceContact: {
          id: 'contact-1',
          name: 'John Doe',
          email: 'test@test.com',
        },
        isNew: true,
      },
    ];

    // Mock extraction response
    window.kg.invoke.mockResolvedValueOnce({
      success: true,
      data: {
        extractedCompanies: mockExtractedCompanies,
        summary: { processed: 10, extracted: 1, errors: [] },
      },
    });

    // Mock batch creation response
    window.kg.invoke.mockResolvedValueOnce({
      success: true,
      data: {
        created: 1,
        errors: [],
        createdCompanies: [{ id: 'created-1', name: 'Test Company' }],
      },
    });

    render(<CompanyExtractionDialog {...defaultProps} />);

    // Start extraction
    fireEvent.click(screen.getByText('Start Extraction'));

    await waitFor(() => {
      expect(
        screen.getByText('Review Extracted Companies')
      ).toBeInTheDocument();
    });

    // Create companies
    fireEvent.click(screen.getByText('Create 1 Companies'));

    expect(window.kg.invoke).toHaveBeenCalledWith(
      'company:batchCreateCompanies',
      mockExtractedCompanies
    );

    await waitFor(() => {
      expect(
        screen.getByText('Companies Created Successfully')
      ).toBeInTheDocument();
    });

    expect(mockOnExtractionComplete).toHaveBeenCalled();
  });

  it('handles batch creation errors gracefully', async () => {
    const mockExtractedCompanies = [
      {
        id: 'comp-1',
        name: 'Test Company',
        domain: 'test.com',
        website: 'https://test.com',
        confidence_score: 0.85,
        source: 'test@test.com',
        sourceContact: {
          id: 'contact-1',
          name: 'John Doe',
          email: 'test@test.com',
        },
        isNew: true,
      },
    ];

    // Mock extraction response
    window.kg.invoke.mockResolvedValueOnce({
      success: true,
      data: {
        extractedCompanies: mockExtractedCompanies,
        summary: { processed: 10, extracted: 1, errors: [] },
      },
    });

    // Mock batch creation failure
    window.kg.invoke.mockResolvedValueOnce({
      success: false,
      error: 'Creation failed',
    });

    render(<CompanyExtractionDialog {...defaultProps} />);

    // Start extraction
    fireEvent.click(screen.getByText('Start Extraction'));

    await waitFor(() => {
      expect(
        screen.getByText('Review Extracted Companies')
      ).toBeInTheDocument();
    });

    // Create companies
    fireEvent.click(screen.getByText('Create 1 Companies'));

    await waitFor(() => {
      expect(window.kg.invoke).toHaveBeenCalledWith(
        'company:batchCreateCompanies',
        mockExtractedCompanies
      );
    });

    // Should stay on review step
    expect(screen.getByText('Review Extracted Companies')).toBeInTheDocument();
  });

  it('shows appropriate confidence badges', async () => {
    const mockExtractedCompanies = [
      {
        id: 'comp-1',
        name: 'High Confidence Company',
        domain: 'high.com',
        confidence_score: 0.95,
        source: 'test@high.com',
        sourceContact: {
          id: 'contact-1',
          name: 'John Doe',
          email: 'test@high.com',
        },
        isNew: true,
      },
      {
        id: 'comp-2',
        name: 'Medium Confidence Company',
        domain: 'medium.com',
        confidence_score: 0.65,
        source: 'test@medium.com',
        sourceContact: {
          id: 'contact-2',
          name: 'Jane Smith',
          email: 'test@medium.com',
        },
        isNew: true,
      },
      {
        id: 'comp-3',
        name: 'Low Confidence Company',
        domain: 'low.com',
        confidence_score: 0.35,
        source: 'test@low.com',
        sourceContact: {
          id: 'contact-3',
          name: 'Bob Wilson',
          email: 'test@low.com',
        },
        isNew: true,
      },
    ];

    window.kg.invoke.mockResolvedValueOnce({
      success: true,
      data: {
        extractedCompanies: mockExtractedCompanies,
        summary: { processed: 10, extracted: 3, errors: [] },
      },
    });

    render(<CompanyExtractionDialog {...defaultProps} />);

    // Start extraction
    fireEvent.click(screen.getByText('Start Extraction'));

    await waitFor(() => {
      expect(
        screen.getByText('Review Extracted Companies')
      ).toBeInTheDocument();
    });

    expect(screen.getByText('High')).toBeInTheDocument();
    expect(screen.getByText('Medium')).toBeInTheDocument();
    expect(screen.getByText('Low')).toBeInTheDocument();
  });

  it('resets state when dialog is reopened', async () => {
    const { rerender } = render(
      <CompanyExtractionDialog {...defaultProps} isOpen={false} />
    );

    // Open dialog
    rerender(<CompanyExtractionDialog {...defaultProps} isOpen={true} />);

    expect(
      screen.getByText('Extract Companies from Contacts')
    ).toBeInTheDocument();
    expect(screen.getByText('Start Extraction')).toBeInTheDocument();
  });

  it('calls onClose when Cancel is clicked', () => {
    render(<CompanyExtractionDialog {...defaultProps} />);

    fireEvent.click(screen.getByText('Cancel'));
    expect(mockOnClose).toHaveBeenCalled();
  });

  it('calls onClose when Done is clicked on complete step', async () => {
    // Mock successful flow
    window.kg.invoke
      .mockResolvedValueOnce({
        success: true,
        data: {
          extractedCompanies: [
            {
              id: 'comp-1',
              name: 'Test Company',
              domain: 'test.com',
              source: 'test@test.com',
              sourceContact: {
                id: 'contact-1',
                name: 'John Doe',
                email: 'test@test.com',
              },
              isNew: true,
            },
          ],
          summary: { processed: 1, extracted: 1, errors: [] },
        },
      })
      .mockResolvedValueOnce({
        success: true,
        data: {
          created: 1,
          errors: [],
          createdCompanies: [{ id: 'created-1', name: 'Test Company' }],
        },
      });

    render(<CompanyExtractionDialog {...defaultProps} />);

    // Start extraction
    fireEvent.click(screen.getByText('Start Extraction'));

    await waitFor(() => {
      expect(
        screen.getByText('Review Extracted Companies')
      ).toBeInTheDocument();
    });

    // Create companies
    fireEvent.click(screen.getByText('Create 1 Companies'));

    await waitFor(() => {
      expect(
        screen.getByText('Companies Created Successfully')
      ).toBeInTheDocument();
    });

    // Click Done
    fireEvent.click(screen.getByText('Done'));
    expect(mockOnClose).toHaveBeenCalled();
  });
});
