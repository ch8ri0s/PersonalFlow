/**
 * Dashboard Component Test Suite
 * Tests metrics calculation, recent entities display, and navigation
 * Updated for Story 1.11: Uses RecentEntitiesList instead of ContactList
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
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
        unverifiedContacts: 'Unverified 6+ Months',
        profileGaps: 'Contacts with Profile Gaps',
        profileGapsUnavailable: 'Profile gap count unavailable',
        recentActivity: 'Recent Activity',
        viewAllContacts: 'View All Contacts',
      };
      return translations[key] || key;
    },
    tNavigation: (key: string) => {
      const translations: Record<string, string> = {
        contacts: 'Contacts',
        companies: 'Companies',
      };
      return translations[key] || key;
    },
  }),
}));

vi.mock('../../../src/renderer/src/hooks/app/useAnalytics', () => ({
  useAnalytics: vi.fn(),
}));

// Mock useRecentEntities hook
const mockUseRecentEntities = vi.fn();

vi.mock('../../../src/renderer/src/hooks/domain/useRecentEntities', () => ({
  useRecentEntities: (limit: number) => mockUseRecentEntities(limit),
}));

// Story 55.3: mock the stale-count hook feeding the "Unverified 6+ months" tile
const mockUseStaleContactsCount = vi.fn();

vi.mock('../../../src/renderer/src/hooks/domain/useStaleContactsCount', () => ({
  useStaleContactsCount: () => mockUseStaleContactsCount(),
}));

// Story 49.5: the "Contacts with profile gaps" tile
const mockUseGapReviewCount = vi.fn();

vi.mock('../../../src/renderer/src/hooks/domain/useGapReviewCount', () => ({
  useGapReviewCount: () => mockUseGapReviewCount(),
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
      totalContacts: mockAllContacts.length,
      totalCompanies: mockCompanies.length,
    });

    mockUseStaleContactsCount.mockReturnValue({
      count: 7,
      loading: false,
      error: null,
    });

    mockUseGapReviewCount.mockReturnValue({
      count: 12,
      loading: false,
      error: null,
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
      mockUseRecentEntities.mockReturnValue({
        entities: [],
        loading: false,
        error: null,
        refetch: vi.fn(),
        totalContacts: 0,
        totalCompanies: 0,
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

  describe('staleness tile (Story 55.3)', () => {
    it('renders the "Unverified 6+ months" tile with the live stale count', () => {
      render(<Dashboard />);

      const tile = screen.getByTestId('stat-card-Unverified 6+ Months');
      expect(tile).toBeInTheDocument();
      const statValues = screen.getAllByTestId('stat-value');
      // Order: contacts (5), companies (3), unverified (7)
      expect(statValues[2]).toHaveTextContent('7');
    });

    it('navigates to the pre-filtered contact list when clicked', () => {
      render(<Dashboard />);

      fireEvent.click(screen.getByTestId('stat-card-Unverified 6+ Months'));
      expect(mockNavigate).toHaveBeenCalledWith('/contacts?stale=1');
    });

    it('shows zero when no contacts are stale', () => {
      mockUseStaleContactsCount.mockReturnValue({
        count: 0,
        loading: false,
        error: null,
      });

      render(<Dashboard />);
      const statValues = screen.getAllByTestId('stat-value');
      expect(statValues[2]).toHaveTextContent('0');
    });
  });

  describe('profile gaps tile (Story 49.5)', () => {
    it('shows the What to Fix count under its own label, apart from verification staleness', () => {
      render(<Dashboard />);

      const tile = screen.getByTestId('stat-card-Contacts with Profile Gaps');
      expect(tile).toHaveTextContent('12');
      expect(
        screen.getByTestId('stat-card-Unverified 6+ Months')
      ).toHaveTextContent('7');
    });

    it('deep-links to the What to Fix tab of the Re-check Queue', () => {
      render(<Dashboard />);

      fireEvent.click(
        screen.getByTestId('stat-card-Contacts with Profile Gaps')
      );
      expect(mockNavigate).toHaveBeenCalledWith(
        '/recheck-queue?tab=what-to-fix'
      );
    });

    it('shows a neutral dash, never 0, when the count is unavailable', () => {
      mockUseGapReviewCount.mockReturnValue({
        count: null,
        loading: false,
        error: 'boom',
      });

      render(<Dashboard />);

      const tile = screen.getByTestId('stat-card-Contacts with Profile Gaps');
      expect(tile).toHaveTextContent('—');
      expect(
        within(tile).getByLabelText('Profile gap count unavailable')
      ).toBeInTheDocument();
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
        totalContacts: 0,
        totalCompanies: 0,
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
        totalContacts: 0,
        totalCompanies: 0,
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

  describe('data hook integration', () => {
    it('should get metrics and recent entities from useRecentEntities', () => {
      render(<Dashboard />);

      expect(mockUseRecentEntities).toHaveBeenCalledWith(10);

      // Verify totals are displayed from useRecentEntities
      const statValues = screen.getAllByTestId('stat-value');
      expect(statValues[0]).toHaveTextContent('5');
      expect(statValues[1]).toHaveTextContent('3');
    });
  });

  describe('empty state', () => {
    it('should display empty recent entities list gracefully', () => {
      mockUseRecentEntities.mockReturnValue({
        entities: [],
        loading: false,
        error: null,
        refetch: vi.fn(),
        totalContacts: 0,
        totalCompanies: 0,
      });

      render(<Dashboard />);

      // The component should still render without crashing
      expect(
        screen.getByTestId('dashboard-recent-entities')
      ).toBeInTheDocument();
    });
  });
});
