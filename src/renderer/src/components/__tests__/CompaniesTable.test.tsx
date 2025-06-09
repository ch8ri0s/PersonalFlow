import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import CompaniesTable from '../CompaniesTable';
import '@testing-library/jest-dom';

// Mock the EnhancedCompanyDetailView component
jest.mock('../EnhancedCompanyDetailView', () => {
  return function MockCompanyDetailView({ company, onBack }: any) {
    return (
      <div data-testid="company-detail-view">
        <h1>{company.name} Detail View</h1>
        <button onClick={onBack}>Back</button>
      </div>
    );
  };
});

describe('CompaniesTable', () => {
  const mockCompanies = [
    {
      id: '1',
      name: 'Test Company',
      domain: 'test.com',
      industry: 'Technology',
      sector: 'Software',
      website: 'https://test.com',
      location: 'San Francisco',
      contact_count: 5,
      created_at: '2023-01-01T00:00:00Z',
      updated_at: '2023-01-01T00:00:00Z'
    },
    {
      id: '2', 
      name: 'Another Company',
      domain: 'another.com',
      industry: 'Finance',
      contact_count: 3,
      created_at: '2023-01-02T00:00:00Z',
      updated_at: '2023-01-02T00:00:00Z'
    }
  ];

  const renderWithRouter = (component: React.ReactNode) => {
    return render(<MemoryRouter>{component}</MemoryRouter>);
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Table Display', () => {
    it('renders loading state correctly', () => {
      renderWithRouter(
        <CompaniesTable 
          companies={[]} 
          isLoading={true} 
        />
      );
      
      expect(screen.getByText(/loading/i)).toBeInTheDocument();
    });

    it('renders empty state correctly', () => {
      renderWithRouter(
        <CompaniesTable 
          companies={[]} 
          isLoading={false} 
        />
      );
      
      expect(screen.getByText(/no companies found/i)).toBeInTheDocument();
    });

    it('renders companies table correctly', () => {
      renderWithRouter(
        <CompaniesTable 
          companies={mockCompanies} 
          isLoading={false} 
        />
      );
      
      expect(screen.getByText('Test Company')).toBeInTheDocument();
      expect(screen.getByText('Another Company')).toBeInTheDocument();
      expect(screen.getByText('Technology')).toBeInTheDocument();
      expect(screen.getByText('Finance')).toBeInTheDocument();
    });
  });
});
