/**
 * Dashboard Component Test Suite
 * Tests metrics calculation, recent entities display, and navigation
 * Updated for Story 1.11: Uses RecentEntitiesList instead of ContactList
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { Dashboard } from '../../../src/renderer/src/pages/Dashboard';

// Mock react-router-dom
const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  Link: ({ to, children, ...props }: any) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => mockNavigate,
}));

// Mock hooks
vi.mock('../../../src/renderer/src/hooks/app/useTranslation', () => ({
  useTranslation: () => ({
    tDashboard: (key: string) => {
      const translations: Record<string, string> = {
        title: 'Dashboard',
        description: 'Overview of your CRM',
        totalContacts: 'Total Contacts',
        recentActivity: 'Recent Activity',
      };
      return translations[key] || key;
    },
    tNavigation: (key: string) => {
      const translations: Record<string, string> = {
        contacts: 'View All Contacts',
        companies: 'Companies',
      };
      return translations[key] || key;
    },
  }),
}));

vi.mock('../../../src/renderer/src/hooks/app/useAnalytics', () => ({
  useAnalytics: vi.fn(),
}));

// Mock unified data hooks
const mockUseUnifiedData = vi.fn();

vi.mock('../../../src/renderer/src/hooks/domain/useUnifiedData', () => ({
  useUnifiedData: (options: any) => mockUseUnifiedData(options),
}));

// Mock useRecentEntities hook
const mockUseRecentEntities = vi.fn();

vi.mock('../../../src/renderer/src/hooks/domain/useRecentEntities', () => ({
  useRecentEntities: (limit: number) => mockUseRecentEntities(limit),
}));

// Mock components
vi.mock('../../../src/renderer/src/components/LoadingSpinner', () => ({
  LoadingSpinner: () => <div data-testid="loading-spinner">Loading...</div>,
}));

vi.mock('../../../src/renderer/src/components/ErrorMessage', () => ({
  ErrorMessage: ({ message }: { message: string }) => (
    <div data-testid="error-message">{message}</div>
  ),
}));

vi.mock(
  '../../../src/renderer/src/components/Recent/RecentEntitiesList',
  () => ({
    RecentEntitiesList: ({ entities, loading, 'data-testid': testId }: any) => (
      <div data-testid={testId || 'recent-entities-list'}>
        {loading && <span>Loading entities...</span>}
        {entities.map((entity: any) => (
          <div
            key={`${entity.type}-${entity.id}`}
            data-testid={`entity-item-${entity.id}`}
          >
            <span>{entity.name}</span>
            <span>{entity.type}</span>
          </div>
        ))}
      </div>
    ),
  })
);

vi.mock('../../../src/renderer/src/components/molecules/PageHeader', () => ({
  PageHeader: ({ title, description }: any) => (
    <div data-testid="page-header">
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  ),
}));

vi.mock('../../../src/renderer/src/components/molecules/StatCard', () => ({
  default: ({ icon, value, label, onClick }: any) => (
    <div data-testid={`stat-card-${label}`} onClick={onClick}>
      {icon}
      <span data-testid="stat-value">{value}</span>
      <span>{label}</span>
    </div>
  ),
}));

describe('Dashboard', () => {
  const mockRecentEntities = [
    {
      id: 'contact-1',
      name: 'John Doe',
      type: 'Contact',
      updatedAt: '2024-01-05T00:00:00Z',
    },
    {
      id: 'company-1',
      name: 'Acme Corp',
      type: 'Company',
      updatedAt: '2024-01-04T00:00:00Z',
    },
    {
      id: 'contact-2',
      name: 'Jane Smith',
      type: 'Contact',
      updatedAt: '2024-01-03T00:00:00Z',
    },
  ];

  const mockAllContacts = [
    { id: 'contact-1', firstName: 'John', lastName: 'Doe' },
    { id: 'contact-2', firstName: 'Jane', lastName: 'Smith' },
    { id: 'contact-3', firstName: 'Bob', lastName: 'Johnson' },
    { id: 'contact-4', firstName: 'Alice', lastName: 'Williams' },
    { id: 'contact-5', firstName: 'Charlie', lastName: 'Brown' },
  ];

  const mockCompanies = [
    { id: 'company-1', name: 'Acme Corp' },
    { id: 'company-2', name: 'Tech Inc' },
    { id: 'company-3', name: 'StartupXYZ' },
  ];

  beforeEach(() => {
    vi.clearAllMocks();

    // Setup default mock implementations
    mockUseRecentEntities.mockReturnValue({
      entities: mockRecentEntities,
      loading: false,
      error: null,
      refetch: vi.fn(),
    });

    mockUseUnifiedData.mockImplementation((options: any) => {
      if (options.entityType === 'contact') {
        return {
          data: mockAllContacts,
          meta: { total: mockAllContacts.length },
          loading: false,
          error: null,
        };
      } else if (options.entityType === 'company') {
        return {
          data: mockCompanies,
          meta: { total: mockCompanies.length },
          loading: false,
          error: null,
        };
      }
      return { data: null, meta: null, loading: false, error: null };
    });
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('rendering and layout', () => {
    it('should render page header with title and description', () => {
      render(<Dashboard />);

      expect(screen.getByTestId('page-header')).toBeInTheDocument();
      expect(screen.getByText('Dashboard')).toBeInTheDocument();
      expect(screen.getByText('Overview of your CRM')).toBeInTheDocument();
    });

    it('should render stat cards for contacts and companies', () => {
      render(<Dashboard />);

      expect(
        screen.getByTestId('stat-card-Total Contacts')
      ).toBeInTheDocument();
      expect(screen.getByTestId('stat-card-Companies')).toBeInTheDocument();
    });

    it('should render recent activity section', () => {
      render(<Dashboard />);

      expect(screen.getByText('Recent Activity')).toBeInTheDocument();
      expect(screen.getByText('View All Contacts')).toBeInTheDocument();
    });
  });

  describe('metrics calculation', () => {
    it('should calculate total contacts correctly from UnifiedData', () => {
      render(<Dashboard />);

      const statValues = screen.getAllByTestId('stat-value');
      // First stat is total contacts (5), second is companies (3)
      expect(statValues[0]).toHaveTextContent('5');
    });

    it('should calculate total companies correctly from UnifiedData', () => {
      render(<Dashboard />);

      const statValues = screen.getAllByTestId('stat-value');
      expect(statValues[1]).toHaveTextContent('3');
    });

    it('should show zero when no data is available', () => {
      mockUseUnifiedData.mockReturnValue({
        data: null,
        meta: null,
        loading: false,
        error: null,
      });

      render(<Dashboard />);

      const statValues = screen.getAllByTestId('stat-value');
      expect(statValues[0]).toHaveTextContent('0');
      expect(statValues[1]).toHaveTextContent('0');
    });

    it('should handle empty arrays', () => {
      mockUseUnifiedData.mockReturnValue({
        data: [],
        meta: { total: 0 },
        loading: false,
        error: null,
      });

      render(<Dashboard />);

      const statValues = screen.getAllByTestId('stat-value');
      expect(statValues[0]).toHaveTextContent('0');
      expect(statValues[1]).toHaveTextContent('0');
    });
  });

  describe('recent entities display', () => {
    it('should display recent entities list', () => {
      render(<Dashboard />);

      expect(
        screen.getByTestId('dashboard-recent-entities')
      ).toBeInTheDocument();
    });

    it('should display entity information correctly', () => {
      render(<Dashboard />);

      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('Acme Corp')).toBeInTheDocument();
      expect(screen.getByText('Jane Smith')).toBeInTheDocument();
    });

    it('should display both contacts and companies', () => {
      render(<Dashboard />);

      // Check entity types are rendered
      const contactTypes = screen.getAllByText('Contact');
      const companyTypes = screen.getAllByText('Company');

      expect(contactTypes).toHaveLength(2); // John Doe and Jane Smith
      expect(companyTypes).toHaveLength(1); // Acme Corp
    });

    it('should call useRecentEntities with limit of 10', () => {
      render(<Dashboard />);

      expect(mockUseRecentEntities).toHaveBeenCalledWith(10);
    });
  });

  describe('navigation', () => {
    it('should navigate to contacts page when contacts stat card is clicked', () => {
      render(<Dashboard />);

      const contactsCard = screen.getByTestId('stat-card-Total Contacts');
      fireEvent.click(contactsCard);

      expect(mockNavigate).toHaveBeenCalledWith('/contacts');
    });

    it('should navigate to companies page when companies stat card is clicked', () => {
      render(<Dashboard />);

      const companiesCard = screen.getByTestId('stat-card-Companies');
      fireEvent.click(companiesCard);

      expect(mockNavigate).toHaveBeenCalledWith('/companies');
    });

    it('should have link to view all contacts', () => {
      render(<Dashboard />);

      const viewAllLink = screen.getByText('View All Contacts');
      expect(viewAllLink).toHaveAttribute('href', '/contacts');
    });
  });

  describe('loading and error states', () => {
    it('should show loading spinner when data is loading', () => {
      mockUseRecentEntities.mockReturnValue({
        entities: [],
        loading: true,
        error: null,
        refetch: vi.fn(),
      });

      render(<Dashboard />);

      expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
      expect(screen.queryByTestId('page-header')).not.toBeInTheDocument();
    });

    it('should show error message when there is an error', () => {
      mockUseRecentEntities.mockReturnValue({
        entities: [],
        loading: false,
        error: 'Failed to load data',
        refetch: vi.fn(),
      });

      render(<Dashboard />);

      expect(screen.getByTestId('error-message')).toBeInTheDocument();
      expect(screen.getByText('Failed to load data')).toBeInTheDocument();
      expect(screen.queryByTestId('page-header')).not.toBeInTheDocument();
    });

    it('should not show loading or error when data loads successfully', () => {
      render(<Dashboard />);

      expect(screen.queryByTestId('loading-spinner')).not.toBeInTheDocument();
      expect(screen.queryByTestId('error-message')).not.toBeInTheDocument();
      expect(screen.getByTestId('page-header')).toBeInTheDocument();
    });
  });

  describe('UnifiedData integration', () => {
    it('should make correct queries to useUnifiedData hook for metrics', () => {
      render(<Dashboard />);

      // All contacts query for metrics
      expect(mockUseUnifiedData).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'get',
        limit: 1,
        offset: 0,
      });

      // Companies query for metrics
      expect(mockUseUnifiedData).toHaveBeenCalledWith({
        entityType: 'company',
        operation: 'get',
        limit: 1,
        offset: 0,
      });
    });

    it('should use useRecentEntities hook for recent activity', () => {
      render(<Dashboard />);

      expect(mockUseRecentEntities).toHaveBeenCalledWith(10);
    });
  });

  describe('empty state', () => {
    it('should display empty recent entities list gracefully', () => {
      mockUseRecentEntities.mockReturnValue({
        entities: [],
        loading: false,
        error: null,
        refetch: vi.fn(),
      });

      render(<Dashboard />);

      // The component should still render without crashing
      expect(
        screen.getByTestId('dashboard-recent-entities')
      ).toBeInTheDocument();
    });
  });
});
