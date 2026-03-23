/**
 * Dashboard Display Validation Tests
 * Validates that all data is properly displayed on the Dashboard screen
 * Updated for Story 1.11: Uses RecentEntitiesList instead of ContactList
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Dashboard } from '../../../src/renderer/src/pages/Dashboard';
import {
  mockContactsUIList,
  mockDashboardMetrics,
} from '../../fixtures/screenTestData';

// Import the hooks to be mocked
import * as useUnifiedDataModule from '../../../src/renderer/src/hooks/domain/useUnifiedData';

// Mock useUnifiedData hook
vi.mock('../../../src/renderer/src/hooks/domain/useUnifiedData', () => ({
  useUnifiedData: vi.fn(),
}));

// Mock useRecentEntities hook
const mockUseRecentEntities = vi.fn();
vi.mock('../../../src/renderer/src/hooks/domain/useRecentEntities', () => ({
  useRecentEntities: (limit: number) => mockUseRecentEntities(limit),
}));

// Mock useTranslation
vi.mock('../../../src/renderer/src/hooks/app/useTranslation', () => ({
  useTranslation: () => ({
    tDashboard: (key: string) => {
      const translations: Record<string, string> = {
        title: 'Dashboard',
        description: 'Overview of your contacts and companies',
        totalContacts: 'Total Contacts',
        recentActivity: 'Recent Activity',
      };
      return translations[key] || key;
    },
    tNavigation: (key: string) => {
      const translations: Record<string, string> = {
        companies: 'Companies',
        contacts: 'Contacts',
      };
      return translations[key] || key;
    },
    tErrors: (key: string) => {
      const translations: Record<string, string> = {
        error: 'Error',
      };
      return translations[key] || key;
    },
  }),
}));

// Mock useAnalytics
vi.mock('../../../src/renderer/src/hooks/app/useAnalytics', () => ({
  useAnalytics: () => ({}),
}));

// Mock RecentEntitiesList component
vi.mock(
  '../../../src/renderer/src/components/Recent/RecentEntitiesList',
  () => ({
    RecentEntitiesList: ({ entities, loading, 'data-testid': testId }: any) => (
      <div data-testid={testId || 'recent-entities-list'}>
        {loading && <span>Loading...</span>}
        {entities.length === 0 && !loading && <span>No recent activity</span>}
        {entities.map((entity: any) => (
          <div
            key={`${entity.type}-${entity.id}`}
            data-testid="entity-list-item"
          >
            <span data-testid="entity-name">{entity.name}</span>
            <span data-testid="entity-type">{entity.type}</span>
          </div>
        ))}
      </div>
    ),
  })
);

describe('Dashboard - Data Display Validation', () => {
  const mockRecentEntities = mockContactsUIList.slice(0, 5).map((c) => ({
    id: c.id,
    name: `${c.firstName} ${c.lastName}`,
    type: 'Contact' as const,
    updatedAt: c.updatedAt,
  }));

  beforeEach(() => {
    vi.clearAllMocks();

    // Default mock implementations
    mockUseRecentEntities.mockReturnValue({
      entities: mockRecentEntities,
      loading: false,
      error: null,
      refetch: vi.fn(),
      totalContacts: mockDashboardMetrics.totalContacts,
      totalCompanies: mockDashboardMetrics.totalCompanies,
    });

    vi.mocked(useUnifiedDataModule.useUnifiedData).mockImplementation(
      (query: any) => {
        if (query.entityType === 'contact') {
          return {
            data: Array(mockDashboardMetrics.totalContacts).fill(
              mockContactsUIList[0]
            ),
            meta: { total: mockDashboardMetrics.totalContacts },
            loading: false,
            error: null,
            refetch: vi.fn(),
            clearCache: vi.fn(),
          };
        }
        if (query.entityType === 'company') {
          return {
            data: Array(mockDashboardMetrics.totalCompanies).fill({}),
            meta: { total: mockDashboardMetrics.totalCompanies },
            loading: false,
            error: null,
            refetch: vi.fn(),
            clearCache: vi.fn(),
          };
        }
        return {
          data: [],
          meta: { total: 0 },
          loading: false,
          error: null,
          refetch: vi.fn(),
          clearCache: vi.fn(),
        };
      }
    );
  });

  describe('Stats Cards Display', () => {
    it('should display total contacts count correctly', async () => {
      render(
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      );

      await waitFor(() => {
        const statCard = screen.getByTestId('stat-contacts');
        expect(statCard).toBeInTheDocument();
        expect(statCard).toHaveTextContent(
          mockDashboardMetrics.totalContacts.toString()
        );
        expect(statCard).toHaveTextContent('Total Contacts');
      });
    });

    it('should display total companies count correctly', async () => {
      render(
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      );

      await waitFor(() => {
        const statCard = screen.getByTestId('stat-companies');
        expect(statCard).toBeInTheDocument();
        expect(statCard).toHaveTextContent(
          mockDashboardMetrics.totalCompanies.toString()
        );
        expect(statCard).toHaveTextContent('Companies');
      });
    });

    it('should display zero when no contacts exist', async () => {
      mockUseRecentEntities.mockReturnValue({
        entities: [],
        loading: false,
        error: null,
        refetch: vi.fn(),
        totalContacts: 0,
        totalCompanies: 0,
      });
      vi.mocked(useUnifiedDataModule.useUnifiedData).mockReturnValue({
        data: [],
        loading: false,
        error: null,
        refetch: vi.fn(),
        clearCache: vi.fn(),
      });

      render(
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      );

      await waitFor(() => {
        const statCard = screen.getByTestId('stat-contacts');
        expect(statCard).toHaveTextContent('0');
      });
    });

    it('should handle undefined data gracefully', async () => {
      mockUseRecentEntities.mockReturnValue({
        entities: [],
        loading: false,
        error: null,
        refetch: vi.fn(),
        totalContacts: 0,
        totalCompanies: 0,
      });
      vi.mocked(useUnifiedDataModule.useUnifiedData).mockReturnValue({
        data: undefined,
        loading: false,
        error: null,
        refetch: vi.fn(),
        clearCache: vi.fn(),
      });

      render(
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      );

      await waitFor(() => {
        const statCard = screen.getByTestId('stat-contacts');
        expect(statCard).toHaveTextContent('0');
      });
    });
  });

  describe('Recent Entities List Display', () => {
    it('should display entity names correctly', async () => {
      render(
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      );

      await waitFor(() => {
        // Check that entity names are displayed
        mockRecentEntities.forEach((entity) => {
          expect(screen.getByText(entity.name)).toBeInTheDocument();
        });
      });
    });

    it('should display entity types correctly', async () => {
      const mixedEntities = [
        {
          id: 'c1',
          name: 'John Doe',
          type: 'Contact' as const,
          updatedAt: '2024-01-01',
        },
        {
          id: 'co1',
          name: 'Acme Corp',
          type: 'Company' as const,
          updatedAt: '2024-01-02',
        },
      ];

      mockUseRecentEntities.mockReturnValue({
        entities: mixedEntities,
        loading: false,
        error: null,
        refetch: vi.fn(),
      });

      render(
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Contact')).toBeInTheDocument();
        expect(screen.getByText('Company')).toBeInTheDocument();
      });
    });

    it('should display "No recent activity" when list is empty', async () => {
      mockUseRecentEntities.mockReturnValue({
        entities: [],
        loading: false,
        error: null,
        refetch: vi.fn(),
      });

      render(
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('No recent activity')).toBeInTheDocument();
      });
    });

    it('should call useRecentEntities with limit of 10', async () => {
      render(
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      );

      expect(mockUseRecentEntities).toHaveBeenCalledWith(10);
    });
  });

  describe('Loading States', () => {
    it('should display loading spinner when data is loading', () => {
      mockUseRecentEntities.mockReturnValue({
        entities: [],
        loading: true,
        error: null,
        refetch: vi.fn(),
      });

      render(
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      );

      // LoadingSpinner component renders with role="status"
      const spinner = document.querySelector('[role="status"]');
      expect(spinner).toBeTruthy();
    });

    it('should hide loading spinner when data is loaded', async () => {
      render(
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      );

      await waitFor(() => {
        // When data is loaded, the spinner should not be present
        expect(document.querySelector('[role="status"]')).toBeNull();
      });
    });
  });

  describe('Error States', () => {
    it('should display error message when data fetch fails', () => {
      mockUseRecentEntities.mockReturnValue({
        entities: [],
        loading: false,
        error: 'Failed to fetch dashboard data',
        refetch: vi.fn(),
      });

      render(
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      );

      expect(
        screen.getByText('Failed to fetch dashboard data')
      ).toBeInTheDocument();
    });
  });

  describe('Data Integrity', () => {
    it('should not display snake_case properties', async () => {
      render(
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      );

      await waitFor(() => {
        const html = document.body.innerHTML;

        // Verify no snake_case properties are displayed
        expect(html).not.toContain('first_name');
        expect(html).not.toContain('last_name');
        expect(html).not.toContain('job_title');
        expect(html).not.toContain('company_id');
        expect(html).not.toContain('created_at');
      });
    });

    it('should handle entities with minimal fields', async () => {
      mockUseRecentEntities.mockReturnValue({
        entities: [
          {
            id: 'minimal',
            name: 'Minimal User',
            type: 'Contact' as const,
            updatedAt: '2024-01-01',
          },
        ],
        loading: false,
        error: null,
        refetch: vi.fn(),
      });

      render(
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Minimal User')).toBeInTheDocument();
      });
    });
  });

  describe('Navigation', () => {
    it('should display clickable stat cards', async () => {
      render(
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      );

      await waitFor(() => {
        const contactsCard = screen.getByTestId('stat-contacts');
        const companiesCard = screen.getByTestId('stat-companies');

        expect(contactsCard).toBeInTheDocument();
        expect(companiesCard).toBeInTheDocument();

        // Cards should be clickable buttons
        expect(contactsCard.tagName).toBe('BUTTON');
        expect(companiesCard.tagName).toBe('BUTTON');
        expect(contactsCard).toHaveAttribute('type', 'button');
        expect(companiesCard).toHaveAttribute('type', 'button');
      });
    });
  });
});
