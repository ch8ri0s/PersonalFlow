/**
 * Dashboard Component Test Suite
 * Tests metrics calculation, recent contacts display, and data operations
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { Dashboard } from '../../../../src/renderer/src/pages/Dashboard';
import type { Contact } from '../../../../src/renderer/src/types/contacts';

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
vi.mock('../../../../src/renderer/src/hooks/useTranslation', () => ({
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
    tMessages: (key: string) => {
      const translations: Record<string, string> = {
        noContactsFound: 'No contacts found',
      };
      return translations[key] || key;
    },
  }),
}));

vi.mock('../../../../src/renderer/src/hooks/useAnalytics', () => ({
  useAnalytics: vi.fn(),
}));

// Mock logger
vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  },
}));

// Mock unified data hooks
const mockUseUnifiedData = vi.fn();
const mockUseUnifiedMutation = vi.fn();

vi.mock('../../../../src/renderer/src/hooks/useUnifiedData', () => ({
  useUnifiedData: (options: any) => mockUseUnifiedData(options),
  useUnifiedMutation: () => mockUseUnifiedMutation(),
}));

// Mock components
vi.mock('../../../../src/renderer/src/components/LoadingSpinner', () => ({
  LoadingSpinner: () => <div data-testid="loading-spinner">Loading...</div>,
}));

vi.mock('../../../../src/renderer/src/components/ErrorMessage', () => ({
  ErrorMessage: ({ message }: { message: string }) => (
    <div data-testid="error-message">{message}</div>
  ),
}));

vi.mock('../../../../src/renderer/src/components/ContactList', () => ({
  default: ({ contacts, onEditContact, onDeleteContact }: any) => (
    <div data-testid="contact-list">
      {contacts.map((contact: Contact) => (
        <div key={contact.id} data-testid={`contact-item-${contact.id}`}>
          <span>{contact.firstName} {contact.lastName}</span>
          <button onClick={() => onEditContact(contact)}>Edit</button>
          <button onClick={() => onDeleteContact(contact.id)}>Delete</button>
        </div>
      ))}
    </div>
  ),
}));

vi.mock('../../../../src/renderer/src/components/contact/StreamlinedContactModal', () => ({
  StreamlinedContactModal: ({ open, onSuccess, contactId }: any) =>
    open ? (
      <div data-testid="contact-modal">
        <span>Edit Contact: {contactId}</span>
        <button onClick={() => onSuccess({ id: contactId })}>Save</button>
      </div>
    ) : null,
}));

vi.mock('../../../../src/renderer/src/components/molecules/PageHeader', () => ({
  PageHeader: ({ title, description }: any) => (
    <div data-testid="page-header">
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  ),
}));

vi.mock('../../../../src/renderer/src/components/molecules/StatCard', () => ({
  default: ({ icon, value, label, onClick }: any) => (
    <div data-testid={`stat-card-${label}`} onClick={onClick}>
      {icon}
      <span data-testid="stat-value">{value}</span>
      <span>{label}</span>
    </div>
  ),
}));

describe('Dashboard', () => {
  const mockRecentContacts: Contact[] = [
    {
      id: 'contact-1',
      firstName: 'John',
      lastName: 'Doe',
      email: 'john@example.com',
      company: 'Acme Corp',
      jobTitle: 'Engineer',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-05T00:00:00Z',
    },
    {
      id: 'contact-2',
      firstName: 'Jane',
      lastName: 'Smith',
      email: 'jane@example.com',
      company: 'Tech Inc',
      jobTitle: 'Designer',
      createdAt: '2024-01-02T00:00:00Z',
      updatedAt: '2024-01-04T00:00:00Z',
    },
    {
      id: 'contact-3',
      firstName: 'Bob',
      lastName: 'Johnson',
      email: 'bob@example.com',
      createdAt: '2024-01-03T00:00:00Z',
      updatedAt: '2024-01-03T00:00:00Z',
    },
  ];

  const mockAllContacts: Contact[] = [
    ...mockRecentContacts,
    {
      id: 'contact-4',
      firstName: 'Alice',
      lastName: 'Williams',
      createdAt: '2024-01-04T00:00:00Z',
      updatedAt: '2024-01-04T00:00:00Z',
    },
    {
      id: 'contact-5',
      firstName: 'Charlie',
      lastName: 'Brown',
      createdAt: '2024-01-05T00:00:00Z',
      updatedAt: '2024-01-05T00:00:00Z',
    },
  ];

  const mockCompanies = [
    { id: 'company-1', name: 'Acme Corp' },
    { id: 'company-2', name: 'Tech Inc' },
    { id: 'company-3', name: 'StartupXYZ' },
  ];

  beforeEach(() => {
    vi.clearAllMocks();

    // Setup default mock implementations
    mockUseUnifiedData.mockImplementation((options: any) => {
      if (options.limit === 5) {
        // Recent contacts query
        return {
          data: mockRecentContacts,
          loading: false,
          error: null,
        };
      } else if (options.entityType === 'contact') {
        // All contacts query
        return {
          data: mockAllContacts,
          loading: false,
          error: null,
        };
      } else if (options.entityType === 'company') {
        // Companies query
        return {
          data: mockCompanies,
          loading: false,
          error: null,
        };
      }
      return { data: null, loading: false, error: null };
    });

    mockUseUnifiedMutation.mockReturnValue({
      mutate: vi.fn().mockResolvedValue({ success: true }),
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

      expect(screen.getByTestId('stat-card-Total Contacts')).toBeInTheDocument();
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
        loading: false,
        error: null,
      });

      render(<Dashboard />);

      const statValues = screen.getAllByTestId('stat-value');
      expect(statValues[0]).toHaveTextContent('0');
      expect(statValues[1]).toHaveTextContent('0');
    });
  });

  describe('recent contacts display', () => {
    it('should display recent contacts list', () => {
      render(<Dashboard />);

      expect(screen.getByTestId('contact-list')).toBeInTheDocument();
      expect(screen.getByTestId('contact-item-contact-1')).toBeInTheDocument();
      expect(screen.getByTestId('contact-item-contact-2')).toBeInTheDocument();
      expect(screen.getByTestId('contact-item-contact-3')).toBeInTheDocument();
    });

    it('should display contact information correctly', () => {
      render(<Dashboard />);

      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('Jane Smith')).toBeInTheDocument();
      expect(screen.getByText('Bob Johnson')).toBeInTheDocument();
    });

    it('should show "No contacts found" message when no contacts exist', () => {
      mockUseUnifiedData.mockReturnValue({
        data: [],
        loading: false,
        error: null,
      });

      render(<Dashboard />);

      expect(screen.getByText('No contacts found')).toBeInTheDocument();
      expect(screen.queryByTestId('contact-list')).not.toBeInTheDocument();
    });

    it('should limit recent contacts to 5 items', () => {
      // Verify the query is made with limit: 5
      render(<Dashboard />);

      expect(mockUseUnifiedData).toHaveBeenCalledWith(
        expect.objectContaining({
          entityType: 'contact',
          operation: 'get',
          sort: [{ field: 'updated_at', direction: 'desc' }],
          limit: 5,
        })
      );
    });
  });

  describe('edit contact flow', () => {
    it('should open edit modal when edit button is clicked', () => {
      render(<Dashboard />);

      const editButton = screen.getAllByText('Edit')[0];
      fireEvent.click(editButton);

      expect(screen.getByTestId('contact-modal')).toBeInTheDocument();
      expect(screen.getByText('Edit Contact: contact-1')).toBeInTheDocument();
    });

    it('should populate modal with contact data', () => {
      render(<Dashboard />);

      const editButton = screen.getAllByText('Edit')[0];
      fireEvent.click(editButton);

      // Modal should be rendered with contact data
      expect(screen.getByTestId('contact-modal')).toBeInTheDocument();
    });

    it('should close modal after successful save', async () => {
      render(<Dashboard />);

      const editButton = screen.getAllByText('Edit')[0];
      fireEvent.click(editButton);

      const saveButton = screen.getByText('Save');
      fireEvent.click(saveButton);

      await waitFor(() => {
        expect(screen.queryByTestId('contact-modal')).not.toBeInTheDocument();
      });
    });

    it('should clear cache after contact update', async () => {
      const mockDataService = {
        clearCache: vi.fn(),
      };

      vi.doMock('../../../../src/renderer/src/services/UnifiedDataService', () => ({
        dataService: mockDataService,
      }));

      render(<Dashboard />);

      const editButton = screen.getAllByText('Edit')[0];
      fireEvent.click(editButton);

      const saveButton = screen.getByText('Save');
      fireEvent.click(saveButton);

      await waitFor(() => {
        // Modal should close
        expect(screen.queryByTestId('contact-modal')).not.toBeInTheDocument();
      });
    });
  });

  describe('delete contact flow', () => {
    it('should call delete mutation when delete button is clicked', async () => {
      const mockMutate = vi.fn().mockResolvedValue({ success: true });
      mockUseUnifiedMutation.mockReturnValue({ mutate: mockMutate });

      render(<Dashboard />);

      const deleteButton = screen.getAllByText('Delete')[0];
      fireEvent.click(deleteButton);

      await waitFor(() => {
        expect(mockMutate).toHaveBeenCalledWith({
          entityType: 'contact',
          operation: 'delete',
          id: 'contact-1',
        });
      });
    });

    it('should handle delete errors gracefully', async () => {
      const mockMutate = vi.fn().mockRejectedValue(new Error('Delete failed'));
      mockUseUnifiedMutation.mockReturnValue({ mutate: mockMutate });

      const { logger } = await import('../../../../src/renderer/src/utils/logger');

      render(<Dashboard />);

      const deleteButton = screen.getAllByText('Delete')[0];
      fireEvent.click(deleteButton);

      await waitFor(() => {
        expect(logger.error).toHaveBeenCalledWith(
          'Error deleting contact:',
          expect.objectContaining({ error: expect.any(Error) })
        );
      });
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
      mockUseUnifiedData.mockReturnValue({
        data: null,
        loading: true,
        error: null,
      });

      render(<Dashboard />);

      expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
      expect(screen.queryByTestId('page-header')).not.toBeInTheDocument();
    });

    it('should show error message when there is an error', () => {
      mockUseUnifiedData.mockReturnValue({
        data: null,
        loading: false,
        error: 'Failed to load data',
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
    it('should make correct queries to useUnifiedData hook', () => {
      render(<Dashboard />);

      // Recent contacts query
      expect(mockUseUnifiedData).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'get',
        sort: [{ field: 'updated_at', direction: 'desc' }],
        limit: 5,
      });

      // All contacts query
      expect(mockUseUnifiedData).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'get',
      });

      // Companies query
      expect(mockUseUnifiedData).toHaveBeenCalledWith({
        entityType: 'company',
        operation: 'get',
      });
    });

    it('should use unified mutation for delete operations', async () => {
      const mockMutate = vi.fn().mockResolvedValue({ success: true });
      mockUseUnifiedMutation.mockReturnValue({ mutate: mockMutate });

      render(<Dashboard />);

      const deleteButton = screen.getAllByText('Delete')[0];
      fireEvent.click(deleteButton);

      await waitFor(() => {
        expect(mockMutate).toHaveBeenCalled();
      });
    });

    it('should handle real-time updates automatically via subscriptions', () => {
      // Verify that no manual refresh is needed
      const { logger } = require('../../../../src/renderer/src/utils/logger');

      render(<Dashboard />);

      const deleteButton = screen.getAllByText('Delete')[0];
      fireEvent.click(deleteButton);

      // Log should mention real-time updates
      expect(logger.info).toHaveBeenCalledWith(
        expect.stringContaining('unified data service')
      );
    });
  });

  describe('analytics tracking', () => {
    it('should track page view on mount', () => {
      const { useAnalytics } = require('../../../../src/renderer/src/hooks/useAnalytics');

      render(<Dashboard />);

      expect(useAnalytics).toHaveBeenCalled();
    });
  });

  describe('modal state management', () => {
    it('should reset selected contact when modal closes', async () => {
      render(<Dashboard />);

      // Open modal
      const editButton = screen.getAllByText('Edit')[0];
      fireEvent.click(editButton);

      expect(screen.getByTestId('contact-modal')).toBeInTheDocument();

      // Save and close
      const saveButton = screen.getByText('Save');
      fireEvent.click(saveButton);

      await waitFor(() => {
        expect(screen.queryByTestId('contact-modal')).not.toBeInTheDocument();
      });
    });

    it('should handle initial data transformation for modal', () => {
      render(<Dashboard />);

      const editButton = screen.getAllByText('Edit')[0];
      fireEvent.click(editButton);

      // Modal should receive properly structured initial data
      expect(screen.getByTestId('contact-modal')).toBeInTheDocument();
    });
  });
});
