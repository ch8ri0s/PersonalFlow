import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import CompanyExtractionDialog from '../../../src/renderer/src/components/Company/CompanyExtractionDialog';

// Mock companyClient from IPC clients
const mockCompanyClient = vi.hoisted(() => ({
  extractCompaniesForReview: vi.fn(),
  batchCreateCompanies: vi.fn(),
}));

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  companyClient: mockCompanyClient,
}));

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
vi.mock('react-hot-toast', () => {
  const mockToast = Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(),
    custom: vi.fn(),
    dismiss: vi.fn(),
  });
  return { default: mockToast, toast: mockToast };
});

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
    // Multiple building2 icons are present (title, content, button)
    expect(screen.getAllByTestId('building2-icon').length).toBeGreaterThan(0);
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

    mockCompanyClient.extractCompaniesForReview.mockResolvedValueOnce({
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
      expect(mockCompanyClient.extractCompaniesForReview).toHaveBeenCalled();
    });

    expect(screen.getByText('Test Company')).toBeInTheDocument();
    expect(screen.getByText('test.com')).toBeInTheDocument();
    expect(screen.getByText('John Doe')).toBeInTheDocument();
  });

  it('shows error when extraction fails', async () => {
    mockCompanyClient.extractCompaniesForReview.mockResolvedValueOnce({
      success: false,
      error: 'Extraction failed',
    });

    render(<CompanyExtractionDialog {...defaultProps} />);

    const startButton = screen.getByText('Start Extraction');
    fireEvent.click(startButton);

    await waitFor(() => {
      expect(mockCompanyClient.extractCompaniesForReview).toHaveBeenCalled();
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

    mockCompanyClient.extractCompaniesForReview.mockResolvedValueOnce({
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
    mockCompanyClient.extractCompaniesForReview.mockResolvedValueOnce({
      success: true,
      data: {
        extractedCompanies: mockExtractedCompanies,
        summary: { processed: 10, extracted: 1, errors: [] },
      },
    });

    // Mock batch creation response
    mockCompanyClient.batchCreateCompanies.mockResolvedValueOnce({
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

    expect(mockCompanyClient.batchCreateCompanies).toHaveBeenCalledWith(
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
    mockCompanyClient.extractCompaniesForReview.mockResolvedValueOnce({
      success: true,
      data: {
        extractedCompanies: mockExtractedCompanies,
        summary: { processed: 10, extracted: 1, errors: [] },
      },
    });

    // Mock batch creation failure
    mockCompanyClient.batchCreateCompanies.mockResolvedValueOnce({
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
      expect(mockCompanyClient.batchCreateCompanies).toHaveBeenCalledWith(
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

    mockCompanyClient.extractCompaniesForReview.mockResolvedValueOnce({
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
    mockCompanyClient.extractCompaniesForReview.mockResolvedValueOnce({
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
    });
    mockCompanyClient.batchCreateCompanies.mockResolvedValueOnce({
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
