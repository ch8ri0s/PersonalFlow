import React from 'react';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { jest } from '@jest/globals';
import ContactTable from '../ContactTable';
import { Contact } from '../../types/contacts';

// Mock Electron API
const mockElectronAPI = {
  contactService: {
    getAllContacts: jest.fn(),
    updateContact: jest.fn(),
    deleteContact: jest.fn(),
    searchContacts: jest.fn(),
  },
  tagService: {
    getAllTags: jest.fn(),
    createTag: jest.fn(),
  },
  analyticsService: {
    trackEvent: jest.fn(),
    trackTableInteraction: jest.fn(),
  },
};

// Mock the electron context
Object.defineProperty(window, 'electronAPI', {
  value: mockElectronAPI,
  writable: true,
});

// Mock React Router
jest.mock('react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
  useNavigate: () => jest.fn(),
}));

// Mock the cn utility
jest.mock('../../utils/cn', () => ({
  cn: (...classes: any[]) => classes.filter(Boolean).join(' '),
}));

// Mock the ContactTable analytics hook
const mockAnalytics = {
  trackContactSearch: jest.fn(),
  trackContactView: jest.fn(),
  trackContactFieldEdit: jest.fn(),
  trackContactAction: jest.fn(),
  trackContactFilter: jest.fn(),
  trackContactSort: jest.fn(),
  trackContactPagination: jest.fn(),
  trackContactEnhancement: jest.fn(),
};

jest.mock('../ContactTable.analytics', () => ({
  useContactTableAnalytics: () => mockAnalytics,
}));

// Sample test data
const mockContacts: Contact[] = [
  {
    id: '1',
    first_name: 'John',
    last_name: 'Doe',
    email: 'john.doe@example.com',
    phone: '+1-555-123-4567',
    company: 'Acme Corp',
    job_title: 'Software Engineer',
    notes: 'Test contact',
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
  },
  {
    id: '2',
    first_name: 'Jane',
    last_name: 'Smith',
    email: 'jane.smith@example.com',
    phone: '+1-555-987-6543',
    company: 'Tech Inc',
    job_title: 'Product Manager',
    notes: 'Another test contact',
    created_at: '2024-01-02T00:00:00Z',
    updated_at: '2024-01-02T00:00:00Z',
  },
];

const mockTags = [
  { id: '1', name: 'Important', color: '#ff0000' },
  { id: '2', name: 'Client', color: '#00ff00' },
];

describe('ContactTable', () => {
  const user = userEvent.setup();

  beforeEach(() => {
    jest.clearAllMocks();
    mockElectronAPI.contactService.getAllContacts.mockResolvedValue(
      mockContacts
    );
    mockElectronAPI.tagService.getAllTags.mockResolvedValue(mockTags);
  });

  describe('rendering', () => {
    test('should render contact table with data', async () => {
      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
        expect(screen.getByText('Jane Smith')).toBeInTheDocument();
      });

      expect(screen.getByText('john.doe@example.com')).toBeInTheDocument();
      expect(screen.getByText('Acme Corp')).toBeInTheDocument();
      expect(screen.getByText('Software Engineer')).toBeInTheDocument();
    });

    test('should show loading state initially', () => {
      mockElectronAPI.contactService.getAllContacts.mockImplementation(
        () =>
          new Promise((resolve) => setTimeout(() => resolve(mockContacts), 100))
      );

      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      expect(screen.getByRole('progressbar')).toBeInTheDocument();
      expect(screen.getByText(/loading contacts/i)).toBeInTheDocument();
    });

    test('should show empty state when no contacts', async () => {
      mockElectronAPI.contactService.getAllContacts.mockResolvedValue([]);

      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText(/no contacts found/i)).toBeInTheDocument();
      });

      expect(screen.getByText(/add your first contact/i)).toBeInTheDocument();
    });

    test('should show error state on fetch failure', async () => {
      mockElectronAPI.contactService.getAllContacts.mockRejectedValue(
        new Error('Failed to fetch contacts')
      );

      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText(/error loading contacts/i)).toBeInTheDocument();
      });

      expect(screen.getByText(/failed to fetch contacts/i)).toBeInTheDocument();
    });
  });

  describe('search functionality', () => {
    test('should filter contacts by search term', async () => {
      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      const searchInput = screen.getByPlaceholderText(/search contacts/i);
      await user.type(searchInput, 'john');

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
        expect(screen.queryByText('Jane Smith')).not.toBeInTheDocument();
      });
    });

    test('should search by email', async () => {
      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      const searchInput = screen.getByPlaceholderText(/search contacts/i);
      await user.type(searchInput, 'jane.smith@example.com');

      await waitFor(() => {
        expect(screen.getByText('Jane Smith')).toBeInTheDocument();
        expect(screen.queryByText('John Doe')).not.toBeInTheDocument();
      });
    });

    test('should search by company', async () => {
      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      const searchInput = screen.getByPlaceholderText(/search contacts/i);
      await user.type(searchInput, 'acme');

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
        expect(screen.queryByText('Jane Smith')).not.toBeInTheDocument();
      });
    });

    test('should clear search results', async () => {
      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      const searchInput = screen.getByPlaceholderText(/search contacts/i);
      await user.type(searchInput, 'john');

      await waitFor(() => {
        expect(screen.queryByText('Jane Smith')).not.toBeInTheDocument();
      });

      await user.clear(searchInput);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
        expect(screen.getByText('Jane Smith')).toBeInTheDocument();
      });
    });
  });

  describe('sorting functionality', () => {
    test('should sort by name ascending', async () => {
      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      const nameHeader = screen.getByText('Name');
      await user.click(nameHeader);

      await waitFor(() => {
        const rows = screen.getAllByTestId('contact-row');
        expect(within(rows[0]).getByText('Jane Smith')).toBeInTheDocument();
        expect(within(rows[1]).getByText('John Doe')).toBeInTheDocument();
      });
    });

    test('should sort by name descending on second click', async () => {
      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      const nameHeader = screen.getByText('Name');
      await user.click(nameHeader);
      await user.click(nameHeader);

      await waitFor(() => {
        const rows = screen.getAllByTestId('contact-row');
        expect(within(rows[0]).getByText('John Doe')).toBeInTheDocument();
        expect(within(rows[1]).getByText('Jane Smith')).toBeInTheDocument();
      });
    });

    test('should sort by company', async () => {
      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      const companyHeader = screen.getByText('Company');
      await user.click(companyHeader);

      await waitFor(() => {
        const rows = screen.getAllByTestId('contact-row');
        expect(within(rows[0]).getByText('Acme Corp')).toBeInTheDocument();
        expect(within(rows[1]).getByText('Tech Inc')).toBeInTheDocument();
      });
    });
  });

  describe('row actions', () => {
    test('should open contact actions menu', async () => {
      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      const actionButtons = screen.getAllByLabelText(/contact actions/i);
      await user.click(actionButtons[0]);

      expect(screen.getByText('Edit Contact')).toBeInTheDocument();
      expect(screen.getByText('Delete Contact')).toBeInTheDocument();
      expect(screen.getByText('Add Tag')).toBeInTheDocument();
    });

    test('should navigate to contact edit page', async () => {
      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      const actionButtons = screen.getAllByLabelText(/contact actions/i);
      await user.click(actionButtons[0]);

      const editButton = screen.getByText('Edit Contact');
      expect(editButton.closest('a')).toHaveAttribute(
        'href',
        '/contacts/1/edit'
      );
    });

    test('should delete contact with confirmation', async () => {
      mockElectronAPI.contactService.deleteContact.mockResolvedValue(true);

      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      const actionButtons = screen.getAllByLabelText(/contact actions/i);
      await user.click(actionButtons[0]);

      const deleteButton = screen.getByText('Delete Contact');
      await user.click(deleteButton);

      // Confirm deletion
      const confirmButton = screen.getByText('Delete');
      await user.click(confirmButton);

      await waitFor(() => {
        expect(
          mockElectronAPI.contactService.deleteContact
        ).toHaveBeenCalledWith('1');
      });
    });

    test('should cancel contact deletion', async () => {
      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      const actionButtons = screen.getAllByLabelText(/contact actions/i);
      await user.click(actionButtons[0]);

      const deleteButton = screen.getByText('Delete Contact');
      await user.click(deleteButton);

      const cancelButton = screen.getByText('Cancel');
      await user.click(cancelButton);

      expect(
        mockElectronAPI.contactService.deleteContact
      ).not.toHaveBeenCalled();
    });
  });

  describe('bulk operations', () => {
    test('should select multiple contacts', async () => {
      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      const checkboxes = screen.getAllByRole('checkbox');
      await user.click(checkboxes[1]); // First contact
      await user.click(checkboxes[2]); // Second contact

      expect(screen.getByText('2 selected')).toBeInTheDocument();
    });

    test('should select all contacts', async () => {
      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      const selectAllCheckbox = screen.getByLabelText(/select all contacts/i);
      await user.click(selectAllCheckbox);

      expect(screen.getByText('2 selected')).toBeInTheDocument();
    });

    test('should show bulk actions when contacts selected', async () => {
      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      const checkboxes = screen.getAllByRole('checkbox');
      await user.click(checkboxes[1]);

      expect(screen.getByText('Bulk Delete')).toBeInTheDocument();
      expect(screen.getByText('Add Tags')).toBeInTheDocument();
      expect(screen.getByText('Export')).toBeInTheDocument();
    });

    test('should bulk delete selected contacts', async () => {
      mockElectronAPI.contactService.deleteContact.mockResolvedValue(true);

      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      const checkboxes = screen.getAllByRole('checkbox');
      await user.click(checkboxes[1]);
      await user.click(checkboxes[2]);

      const bulkDeleteButton = screen.getByText('Bulk Delete');
      await user.click(bulkDeleteButton);

      const confirmButton = screen.getByText('Delete');
      await user.click(confirmButton);

      await waitFor(() => {
        expect(
          mockElectronAPI.contactService.deleteContact
        ).toHaveBeenCalledTimes(2);
      });
    });
  });

  describe('tagging functionality', () => {
    test('should show tag options when adding tags', async () => {
      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      const actionButtons = screen.getAllByLabelText(/contact actions/i);
      await user.click(actionButtons[0]);

      const addTagButton = screen.getByText('Add Tag');
      await user.click(addTagButton);

      expect(screen.getByText('Important')).toBeInTheDocument();
      expect(screen.getByText('Client')).toBeInTheDocument();
    });

    test('should add tag to contact', async () => {
      mockElectronAPI.contactService.updateContact.mockResolvedValue({
        success: true,
        data: { ...mockContacts[0], tags: ['1'] },
      });

      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      const actionButtons = screen.getAllByLabelText(/contact actions/i);
      await user.click(actionButtons[0]);

      const addTagButton = screen.getByText('Add Tag');
      await user.click(addTagButton);

      const importantTag = screen.getByText('Important');
      await user.click(importantTag);

      await waitFor(() => {
        expect(
          mockElectronAPI.contactService.updateContact
        ).toHaveBeenCalledWith(
          '1',
          expect.objectContaining({
            tags: expect.arrayContaining(['1']),
          })
        );
      });
    });
  });

  describe('accessibility', () => {
    test('should have proper ARIA labels', async () => {
      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      expect(screen.getByRole('table')).toHaveAccessibleName(/contacts/i);
      expect(screen.getByLabelText(/search contacts/i)).toBeInTheDocument();
      expect(screen.getAllByLabelText(/contact actions/i)).toHaveLength(2);
    });

    test('should support keyboard navigation', async () => {
      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      const searchInput = screen.getByPlaceholderText(/search contacts/i);
      searchInput.focus();

      // Tab to first action button
      await user.tab();
      expect(screen.getAllByLabelText(/contact actions/i)[0]).toHaveFocus();

      // Enter to open menu
      await user.keyboard('{Enter}');
      expect(screen.getByText('Edit Contact')).toBeInTheDocument();
    });
  });

  describe('error handling', () => {
    test('should handle update errors gracefully', async () => {
      mockElectronAPI.contactService.updateContact.mockRejectedValue(
        new Error('Update failed')
      );

      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      const actionButtons = screen.getAllByLabelText(/contact actions/i);
      await user.click(actionButtons[0]);

      const addTagButton = screen.getByText('Add Tag');
      await user.click(addTagButton);

      const importantTag = screen.getByText('Important');
      await user.click(importantTag);

      await waitFor(() => {
        expect(
          screen.getByText(/failed to update contact/i)
        ).toBeInTheDocument();
      });
    });

    test('should handle delete errors gracefully', async () => {
      mockElectronAPI.contactService.deleteContact.mockRejectedValue(
        new Error('Delete failed')
      );

      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      const actionButtons = screen.getAllByLabelText(/contact actions/i);
      await user.click(actionButtons[0]);

      const deleteButton = screen.getByText('Delete Contact');
      await user.click(deleteButton);

      const confirmButton = screen.getByText('Delete');
      await user.click(confirmButton);

      await waitFor(() => {
        expect(
          screen.getByText(/failed to delete contact/i)
        ).toBeInTheDocument();
      });
    });
  });

  describe('analytics tracking', () => {
    test('should track table interactions', async () => {
      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      const nameHeader = screen.getByText('Name');
      await user.click(nameHeader);

      expect(
        mockElectronAPI.analyticsService.trackTableInteraction
      ).toHaveBeenCalledWith('contact_table', 'sort', {
        column: 'name',
        direction: 'asc',
      });
    });

    test('should track search events', async () => {
      render(<ContactTable contacts={mockContacts} isLoading={false} />);

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument();
      });

      const searchInput = screen.getByPlaceholderText(/search contacts/i);
      await user.type(searchInput, 'test search');

      await waitFor(() => {
        expect(mockAnalytics.trackContactSearch).toHaveBeenCalledWith(
          'test search',
          expect.any(Number)
        );
      });
    });
  });
});
