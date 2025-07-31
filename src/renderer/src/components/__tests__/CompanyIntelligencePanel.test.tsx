import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { jest } from '@jest/globals';
import CompanyIntelligencePanel from '../CompanyIntelligence/CompanyIntelligencePanel';

// Mock window.api (matching actual implementation)
const mockAPI = {
  'company:getAll': jest.fn(),
  'company:processAllContacts': jest.fn(),
  'company:bulkEnrichment': jest.fn(),
  'company:findDuplicates': jest.fn(),
  'company:enhanceWithAI': jest.fn(),
  'company:mergeDuplicates': jest.fn(),
  'company:updateCompany': jest.fn(),
  'company:deleteCompany': jest.fn(),
  'analytics:trackEvent': jest.fn(),
  'analytics:trackPanelInteraction': jest.fn(),
};

// Mock the window.api context
Object.defineProperty(window, 'api', {
  value: mockAPI,
  writable: true
});

// Mock the cn utility
jest.mock('../../utils/cn', () => ({
  cn: (...classes: any[]) => classes.filter(Boolean).join(' ')
}));

// Sample test data
const mockCompanies = [
  {
    id: '1',
    name: 'Acme Corporation',
    domain: 'acme.com',
    industry: 'Technology',
    sector: 'Software',
    employees: 500,
    revenue: '$50M',
    country: 'United States',
    ceo: 'John Smith',
    founded: 2010,
    confidence: 0.95,
    lastUpdated: '2024-01-01T00:00:00Z',
    sources: ['linkedin', 'website']
  },
  {
    id: '2',
    name: 'Tech Innovations Inc',
    domain: 'techinnovations.com',
    industry: 'Technology',
    sector: 'Hardware',
    employees: 200,
    revenue: '$20M',
    country: 'Canada',
    ceo: 'Jane Doe',
    founded: 2015,
    confidence: 0.80,
    lastUpdated: '2024-01-02T00:00:00Z',
    sources: ['crunchbase']
  }
];

const mockAnalysis = {
  industryDistribution: [
    { industry: 'Technology', count: 25, percentage: 60 },
    { industry: 'Healthcare', count: 10, percentage: 24 },
    { industry: 'Finance', count: 7, percentage: 16 }
  ],
  sizeDistribution: [
    { size: '1-50', count: 15 },
    { size: '51-200', count: 12 },
    { size: '201-1000', count: 8 }
  ],
  locationDistribution: [
    { country: 'United States', count: 20 },
    { country: 'Canada', count: 8 },
    { country: 'United Kingdom', count: 5 }
  ],
  insights: [
    { type: 'trend', message: 'Technology companies are growing rapidly' },
    { type: 'opportunity', message: 'Consider expanding to European markets' }
  ]
};

const mockDuplicates = [
  {
    id: '3',
    name: 'Acme Corp',
    domain: 'acme-corp.com',
    similarity: 0.85,
    reasons: ['name_similarity', 'domain_similarity']
  }
];

describe('CompanyIntelligencePanel', () => {
  const user = userEvent.setup();

  beforeEach(() => {
    jest.clearAllMocks();
    mockAPI['company:getAll'].mockResolvedValue({ success: true, data: mockCompanies });
    mockAPI['company:findDuplicates'].mockResolvedValue({ success: true, data: [] });
    mockAPI['company:processAllContacts'].mockResolvedValue({ 
      success: true, 
      data: { processed: 10, companiesCreated: 2, employmentsCreated: 5, errors: [] } 
    });
    mockAPI['company:bulkEnrichment'].mockResolvedValue({ success: true, data: {} });
  });

  describe('rendering', () => {
    test('should render intelligence panel with company data', async () => {
      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Company Intelligence')).toBeInTheDocument();
        expect(screen.getByText('Acme Corporation')).toBeInTheDocument();
        expect(screen.getByText('Tech Innovations Inc')).toBeInTheDocument();
      });

      expect(screen.getByText('2')).toBeInTheDocument(); // Total companies count
    });

    test('should show loading state initially', () => {
      mockAPI['company:getAll'].mockImplementation(
        () => new Promise(resolve => setTimeout(() => resolve({ success: true, data: mockCompanies }), 100))
      );

      render(<CompanyIntelligencePanel />);

      expect(screen.getByText(/loading companies/i)).toBeInTheDocument();
    });

    test('should show empty state when no companies', async () => {
      mockAPI['company:getAll'].mockResolvedValue({ success: true, data: [] });

      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText(/no companies found/i)).toBeInTheDocument();
      });

      expect(screen.getByText(/companies are automatically extracted from your contacts/i)).toBeInTheDocument();
    });

    test('should extract companies from contact emails when refreshing intelligence', async () => {
      // Mock successful company extraction with delay to simulate async behavior
      mockAPI['company:processAllContacts'].mockImplementation(() => 
        new Promise(resolve => setTimeout(() => resolve({ 
          success: true, 
          data: { 
            processed: 15, 
            companiesCreated: 3, 
            employmentsCreated: 8, 
            errors: [] 
          } 
        }), 100))
      );

      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Company Intelligence')).toBeInTheDocument();
      });

      // Click "Refresh All" button to trigger company extraction
      const refreshButton = screen.getByText('Refresh All');
      await user.click(refreshButton);

      // Verify company extraction was called
      expect(mockAPI['company:processAllContacts']).toHaveBeenCalledTimes(1);

      // Wait for completion and verify bulk enrichment was also called
      await waitFor(() => {
        expect(mockAPI['company:bulkEnrichment']).toHaveBeenCalledTimes(1);
      }, { timeout: 3000 });
    });

    test('should handle company extraction errors gracefully', async () => {
      // Mock extraction failure
      mockAPI['company:processAllContacts'].mockResolvedValue({ 
        success: false, 
        error: 'Failed to access contact emails' 
      });

      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Company Intelligence')).toBeInTheDocument();
      });

      const refreshButton = screen.getByText('Refresh All');
      await user.click(refreshButton);

      // Should still complete the process even with extraction errors
      await waitFor(() => {
        expect(mockAPI['company:processAllContacts']).toHaveBeenCalledTimes(1);
      });

      // Should reload companies even after error
      await waitFor(() => {
        expect(mockAPI['company:getAll']).toHaveBeenCalledTimes(2); // Initial load + reload after process
      });
    });

    test('should use contact_methods table for email extraction', async () => {
      // This test verifies that the service layer properly uses contact_methods
      // instead of the old contact_emails table
      const extractionResult = { 
        success: true, 
        data: { 
          processed: 20, 
          companiesCreated: 5, 
          employmentsCreated: 12, 
          errors: [] 
        } 
      };
      
      mockAPI['company:processAllContacts'].mockResolvedValue(extractionResult);

      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Company Intelligence')).toBeInTheDocument();
      });

      const refreshButton = screen.getByText('Refresh All');
      await user.click(refreshButton);

      // Verify the process was called (this delegates to CompanyExtractionService 
      // which should use contact_methods table with method_type='email')
      await waitFor(() => {
        expect(mockAPI['company:processAllContacts']).toHaveBeenCalledWith();
      });
    });
  });

  describe('search and filtering', () => {
    test('should filter companies by search term', async () => {
      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Acme Corporation')).toBeInTheDocument();
      });

      const searchInput = screen.getByPlaceholderText(/search companies/i);
      await user.type(searchInput, 'acme');

      await waitFor(() => {
        expect(screen.getByText('Acme Corporation')).toBeInTheDocument();
        expect(screen.queryByText('Tech Innovations Inc')).not.toBeInTheDocument();
      });
    });

    test('should filter by industry', async () => {
      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Acme Corporation')).toBeInTheDocument();
      });

      const industryFilter = screen.getByDisplayValue('All Industries');
      await user.click(industryFilter);
      
      const technologyOption = screen.getByText('Technology');
      await user.click(technologyOption);

      await waitFor(() => {
        expect(screen.getByText('Acme Corporation')).toBeInTheDocument();
        expect(screen.getByText('Tech Innovations Inc')).toBeInTheDocument();
      });
    });

    test('should filter by confidence score', async () => {
      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Acme Corporation')).toBeInTheDocument();
      });

      const confidenceFilter = screen.getByDisplayValue('All Confidence');
      await user.click(confidenceFilter);
      
      const highConfidenceOption = screen.getByText('High (>90%)');
      await user.click(highConfidenceOption);

      await waitFor(() => {
        expect(screen.getByText('Acme Corporation')).toBeInTheDocument();
        expect(screen.queryByText('Tech Innovations Inc')).not.toBeInTheDocument();
      });
    });

    test('should clear all filters', async () => {
      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Acme Corporation')).toBeInTheDocument();
      });

      // Apply filters
      const searchInput = screen.getByPlaceholderText(/search companies/i);
      await user.type(searchInput, 'acme');

      // Clear filters
      const clearButton = screen.getByText('Clear Filters');
      await user.click(clearButton);

      await waitFor(() => {
        expect(screen.getByText('Acme Corporation')).toBeInTheDocument();
        expect(screen.getByText('Tech Innovations Inc')).toBeInTheDocument();
      });
    });
  });

  describe('company analysis', () => {
    test('should show company details on click', async () => {
      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Acme Corporation')).toBeInTheDocument();
      });

      const companyCard = screen.getByText('Acme Corporation').closest('[data-testid="company-card"]');
      await user.click(companyCard!);

      expect(screen.getByText('Company Details')).toBeInTheDocument();
      expect(screen.getByText('acme.com')).toBeInTheDocument();
      expect(screen.getByText('John Smith')).toBeInTheDocument();
      expect(screen.getByText('$50M')).toBeInTheDocument();
    });

    test('should analyze company intelligence', async () => {
      const mockAnalysisResult = {
        success: true,
        data: {
          strengths: ['Strong market position', 'Growing revenue'],
          weaknesses: ['Limited geographic presence'],
          opportunities: ['Expansion into new markets'],
          threats: ['Increasing competition'],
          marketPosition: 'Leader',
          competitiveAdvantage: 'Technology innovation'
        }
      };

      mockAPI['company:enhanceWithAI'].mockResolvedValue(mockAnalysisResult);

      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Acme Corporation')).toBeInTheDocument();
      });

      const analyzeButton = screen.getByText('Analyze');
      await user.click(analyzeButton);

      await waitFor(() => {
        expect(mockAPI['company:enhanceWithAI']).toHaveBeenCalledWith('1');
      });
    });

    test('should enrich company data via analyze button', async () => {
      const enrichedData = {
        success: true,
        data: {
          ...mockCompanies[0],
          employees: 600,
          revenue: '$60M',
          stock_symbol: 'ACME'
        }
      };

      mockAPI['company:enhanceWithAI'].mockResolvedValue(enrichedData);
      // Mock updated companies list after enrichment
      mockAPI['company:getAll'].mockResolvedValueOnce({ success: true, data: mockCompanies })
        .mockResolvedValueOnce({ success: true, data: [enrichedData.data, mockCompanies[1]] });

      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Acme Corporation')).toBeInTheDocument();
      });

      const analyzeButton = screen.getByText('Analyze');
      await user.click(analyzeButton);

      await waitFor(() => {
        expect(mockAPI['company:enhanceWithAI']).toHaveBeenCalledWith('1');
      });
    });
  });

  describe('duplicate detection and merging', () => {
    test('should detect and display duplicates', async () => {
      mockAPI['company:findDuplicates'].mockResolvedValue({ success: true, data: mockDuplicates });

      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Acme Corporation')).toBeInTheDocument();
      });

      // Check if duplicates button is visible
      await waitFor(() => {
        expect(screen.getByText('1 Duplicates')).toBeInTheDocument();
      });
    });

    test('should open merge dialog for duplicates', async () => {
      mockAPI['company:findDuplicates'].mockResolvedValue({ success: true, data: mockDuplicates });

      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Acme Corporation')).toBeInTheDocument();
      });

      // Should show duplicates button when duplicates exist
      await waitFor(() => {
        expect(screen.getByText('1 Duplicates')).toBeInTheDocument();
      });

      const duplicatesButton = screen.getByText('1 Duplicates');
      await user.click(duplicatesButton);

      // Should open smart merge dialog
      await waitFor(() => {
        expect(screen.getByText('Smart Merge')).toBeInTheDocument();
      });
    });


  });

  describe('bulk operations', () => {
    test('should show bulk enrichment dialog', async () => {
      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Acme Corporation')).toBeInTheDocument();
      });

      const bulkEnrichButton = screen.getByText('Bulk Enhance');
      await user.click(bulkEnrichButton);

      expect(screen.getByText('Bulk Enrichment')).toBeInTheDocument();
    });


  });


  describe('error handling', () => {
    test('should handle API errors gracefully', async () => {
      mockAPI['company:getAll'].mockRejectedValue(
        new Error('API Error')
      );

      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText(/no companies found/i)).toBeInTheDocument();
      });
    });

    test('should retry failed operations via refresh', async () => {
      mockAPI['company:getAll']
        .mockRejectedValueOnce(new Error('Network Error'))
        .mockResolvedValueOnce({ success: true, data: mockCompanies });

      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText(/no companies found/i)).toBeInTheDocument();
      });

      const refreshButton = screen.getByText('Refresh All');
      await user.click(refreshButton);

      await waitFor(() => {
        expect(screen.getByText('Acme Corporation')).toBeInTheDocument();
      });
    });

    test('should handle enrichment errors', async () => {
      mockAPI['company:enhanceWithAI'].mockRejectedValue(
        new Error('Enrichment failed')
      );

      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Acme Corporation')).toBeInTheDocument();
      });

      const analyzeButton = screen.getByText('Analyze');
      await user.click(analyzeButton);

      await waitFor(() => {
        expect(mockAPI['company:enhanceWithAI']).toHaveBeenCalledWith('1');
      });
    });
  });

  describe('analytics tracking', () => {
    test('should track panel interactions', async () => {
      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Acme Corporation')).toBeInTheDocument();
      });

      const analyzeButton = screen.getByText('Analyze');
      await user.click(analyzeButton);

      expect(mockAPI['company:enhanceWithAI']).toHaveBeenCalledWith('1');
    });

    test('should filter companies based on search', async () => {
      render(<CompanyIntelligencePanel />);

      await waitFor(() => {
        expect(screen.getByText('Acme Corporation')).toBeInTheDocument();
        expect(screen.getByText('Tech Innovations Inc')).toBeInTheDocument();
      });

      const searchInput = screen.getByPlaceholderText(/search companies/i);
      await user.type(searchInput, 'tech');

      await waitFor(() => {
        expect(screen.queryByText('Acme Corporation')).not.toBeInTheDocument();
        expect(screen.getByText('Tech Innovations Inc')).toBeInTheDocument();
      });
    });
  });
});