/**
 * Dashboard Display Validation Tests
 * Validates that all data is properly displayed on the Dashboard screen
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Dashboard } from '../../../src/renderer/src/pages/Dashboard';
import {
  mockContactsUIList,
  mockDashboardMetrics,
  mockIPCContactsListResponse,
} from '../../fixtures/screenTestData';

// Import the hook to be mocked
import * as useUnifiedDataModule from '../../../src/renderer/src/hooks/domain/useUnifiedData';

// Mock useUnifiedData hook
vi.mock('../../../src/renderer/src/hooks/domain/useUnifiedData', () => ({
  useUnifiedData: vi.fn(),
  useUnifiedMutation: vi.fn(() => ({
    mutate: vi.fn(),
    loading: false,
    error: null,
  })),
  useContacts: vi.fn(),
  useCompanies: vi.fn(),
  useContact: vi.fn(),
  useCompany: vi.fn(),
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
    tMessages: (key: string) => {
      const translations: Record<string, string> = {
        noContactsFound: 'No contacts found',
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

// Mock ContactList component
vi.mock('../../../src/renderer/src/components/ContactList', () => ({
  default: ({ contacts }: any) => (
    <div data-testid="contact-list">
      {contacts.map((contact: any) => (
        <div key={contact.id} data-testid="contact-list-item">
          <span data-testid="contact-name">
            {contact.firstName} {contact.lastName}
          </span>
          <span data-testid="contact-email">{contact.email}</span>
          <span data-testid="contact-company">{contact.company}</span>
        </div>
      ))}
    </div>
  ),
}));

describe('Dashboard - Data Display Validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Stats Cards Display', () => {
    it('should display total contacts count correctly', async () => {
      // Mock recent contacts
      vi.mocked(useUnifiedDataModule.useUnifiedData).mockImplementation((query: any) => {
        if (query.limit === 5) {
          return {
            data: mockContactsUIList.slice(0, 5),
            loading: false,
            error: null,
            refetch: vi.fn(),
            clearCache: vi.fn(),
          };
        }
        // All contacts for count
        return {
          data: Array(mockDashboardMetrics.totalContacts).fill(
            mockContactsUIList[0]
          ),
          loading: false,
          error: null,
          refetch: vi.fn(),
          clearCache: vi.fn(),
        };
      });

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
      vi.mocked(useUnifiedDataModule.useUnifiedData).mockImplementation((query: any) => {
        if (query.entityType === 'company') {
          return {
            data: Array(mockDashboardMetrics.totalCompanies).fill({}),
            loading: false,
            error: null,
            refetch: vi.fn(),
            clearCache: vi.fn(),
          };
        }
        return {
          data: [],
          loading: false,
          error: null,
          refetch: vi.fn(),
          clearCache: vi.fn(),
        };
      });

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

  describe('Recent Contacts List Display', () => {
    it('should display contact names correctly (firstName + lastName)', async () => {
      vi.mocked(useUnifiedDataModule.useUnifiedData).mockImplementation((query: any) => {
        if (query.limit === 5) {
          return {
            data: mockContactsUIList.slice(0, 3),
            loading: false,
            error: null,
          refetch: vi.fn(),
          clearCache: vi.fn(),
          };
        }
        return {
          data: mockContactsUIList,
          loading: false,
          error: null,
        refetch: vi.fn(),
        clearCache: vi.fn(),
        };
      });

      render(
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      );

      await waitFor(() => {
        // Check that all contact names are displayed
        mockContactsUIList.slice(0, 3).forEach((contact) => {
          const nameElement = screen.getByText(
            `${contact.firstName} ${contact.lastName}`
          );
          expect(nameElement).toBeInTheDocument();
        });
      });
    });

    it('should display contact emails correctly', async () => {
      vi.mocked(useUnifiedDataModule.useUnifiedData).mockImplementation((query: any) => {
        if (query.limit === 5) {
          return {
            data: mockContactsUIList.slice(0, 3),
            loading: false,
            error: null,
          refetch: vi.fn(),
          clearCache: vi.fn(),
          };
        }
        return {
          data: mockContactsUIList,
          loading: false,
          error: null,
        refetch: vi.fn(),
        clearCache: vi.fn(),
        };
      });

      render(
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      );

      await waitFor(() => {
        // Check emails are displayed
        mockContactsUIList.slice(0, 3).forEach((contact) => {
          if (contact.email) {
            expect(screen.getByText(contact.email)).toBeInTheDocument();
          }
        });
      });
    });

    it('should display contact companies correctly', async () => {
      vi.mocked(useUnifiedDataModule.useUnifiedData).mockImplementation((query: any) => {
        if (query.limit === 5) {
          return {
            data: mockContactsUIList.filter((c) => c.company),
            loading: false,
            error: null,
          refetch: vi.fn(),
          clearCache: vi.fn(),
          };
        }
        return {
          data: mockContactsUIList,
          loading: false,
          error: null,
        refetch: vi.fn(),
        clearCache: vi.fn(),
        };
      });

      render(
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      );

      await waitFor(() => {
        mockContactsUIList.forEach((contact) => {
          if (contact.company) {
            expect(screen.getByText(contact.company)).toBeInTheDocument();
          }
        });
      });
    });

    it('should display "No contacts found" when list is empty', async () => {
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
        expect(screen.getByText('No contacts found')).toBeInTheDocument();
      });
    });

    it('should limit recent contacts to 5 items', async () => {
      const manyContacts = Array(10)
        .fill(null)
        .map((_, i) => ({
          ...mockContactsUIList[0],
          id: `contact-${i}`,
          firstName: `Test${i}`,
        }));

      vi.mocked(useUnifiedDataModule.useUnifiedData).mockImplementation((query: any) => {
        if (query.limit === 5) {
          return {
            data: manyContacts.slice(0, 5),
            loading: false,
            error: null,
          refetch: vi.fn(),
          clearCache: vi.fn(),
          };
        }
        return {
          data: manyContacts,
          loading: false,
          error: null,
        refetch: vi.fn(),
        clearCache: vi.fn(),
        };
      });

      render(
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      );

      await waitFor(() => {
        const contactItems = screen.getAllByTestId('contact-list-item');
        expect(contactItems).toHaveLength(5);
      });
    });
  });

  describe('Loading States', () => {
    it('should display loading spinner when data is loading', () => {
      vi.mocked(useUnifiedDataModule.useUnifiedData).mockReturnValue({
        data: null,
        loading: true,
        error: null,
        refetch: vi.fn(),
        clearCache: vi.fn(),
      });

      render(
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      );

      // LoadingSpinner component renders an animated div with class animate-spin
      const spinner = document.querySelector('.animate-spin');
      expect(spinner).toBeTruthy();
    });

    it('should hide loading spinner when data is loaded', async () => {
      vi.mocked(useUnifiedDataModule.useUnifiedData).mockReturnValue({
        data: mockContactsUIList,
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
        // When data is loaded, the spinner should not be present
        expect(document.querySelector('.animate-spin')).toBeNull();
      });
    });
  });

  describe('Error States', () => {
    it('should display error message when data fetch fails', () => {
      vi.mocked(useUnifiedDataModule.useUnifiedData).mockReturnValue({
        data: null,
        loading: false,
        error: 'Failed to fetch dashboard data',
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
      vi.mocked(useUnifiedDataModule.useUnifiedData).mockImplementation((query: any) => {
        if (query.limit === 5) {
          return {
            data: mockContactsUIList.slice(0, 3),
            loading: false,
            error: null,
          refetch: vi.fn(),
          clearCache: vi.fn(),
          };
        }
        return {
          data: mockContactsUIList,
          loading: false,
          error: null,
        refetch: vi.fn(),
        clearCache: vi.fn(),
        };
      });

      const { container } = render(
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      );

      await waitFor(() => {
        const html = container.innerHTML;

        // Verify no snake_case properties are displayed
        expect(html).not.toContain('first_name');
        expect(html).not.toContain('last_name');
        expect(html).not.toContain('job_title');
        expect(html).not.toContain('company_id');
        expect(html).not.toContain('created_at');
      });
    });

    it('should handle contacts with missing optional fields', async () => {
      const contactWithoutOptional = {
        id: 'minimal-contact',
        firstName: 'Minimal',
        lastName: 'User',
        createdAt: '2024-01-01T00:00:00Z',
        updatedAt: '2024-01-01T00:00:00Z',
        tags: [],
        emails: [],
        phones: [],
        meetingIds: [],
        addresses: [],
      };

      vi.mocked(useUnifiedDataModule.useUnifiedData).mockImplementation((query: any) => {
        if (query.limit === 5) {
          return {
            data: [contactWithoutOptional],
            loading: false,
            error: null,
          refetch: vi.fn(),
          clearCache: vi.fn(),
          };
        }
        return {
          data: [contactWithoutOptional],
          loading: false,
          error: null,
        refetch: vi.fn(),
        clearCache: vi.fn(),
        };
      });

      render(
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Minimal User')).toBeInTheDocument();
        // Should not crash or display undefined/null
      });
    });
  });

  describe('Navigation', () => {
    it('should display clickable stat cards', async () => {
      vi.mocked(useUnifiedDataModule.useUnifiedData).mockReturnValue({
        data: mockContactsUIList,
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
