import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import Contacts from '../../../src/renderer/src/pages/Contacts';

// Mock window.api
const mockApi = {
  invoke: jest.fn(),
};

beforeAll(() => {
  (window as any).api = mockApi;
});

// Mock analytics service
const mockTrackFeatureUsage = jest.fn();
jest.mock('../../../src/renderer/src/services/analytics', () => ({
  trackFeatureUsage: mockTrackFeatureUsage,
  trackError: jest.fn(),
  trackPageView: jest.fn(),
}));

// Mock logger
const mockLogger = {
  info: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  warn: jest.fn(),
};
jest.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: mockLogger,
}));

// Mock ContactTable component to focus on delete handler testing
const mockOnDeleteContact = jest.fn();
jest.mock('../../../src/renderer/src/components/ContactTable', () => {
  return function MockContactTable({ contacts, onDeleteContact, ...props }: any) {
    // Expose the onDeleteContact handler for testing
    (window as any).testOnDeleteContact = onDeleteContact;
    
    return (
      <div data-testid="contact-table">
        <div data-testid="contact-count">{contacts.length}</div>
        {contacts.map((contact: any) => (
          <div key={contact.id} data-testid={`contact-${contact.id}`}>
            {contact.first_name} {contact.last_name}
            <button 
              onClick={() => onDeleteContact(contact.id)}
              data-testid={`delete-${contact.id}`}
            >
              Delete
            </button>
          </div>
        ))}
      </div>
    );
  };
});

// Mock other components to isolate Contacts page
jest.mock('../../../src/renderer/src/components/SearchBar', () => {
  return function MockSearchBar() {
    return <div data-testid="search-bar" />;
  };
});

jest.mock('../../../src/renderer/src/components/FilterPanel', () => {
  return function MockFilterPanel() {
    return <div data-testid="filter-panel" />;
  };
});

jest.mock('../../../src/renderer/src/components/UnifiedAddContactModal', () => {
  return function MockUnifiedAddContactModal() {
    return <div data-testid="add-contact-modal" />;
  };
});

describe('Contacts Page Delete Handler', () => {
  const mockContacts = [
    {
      id: 'contact-1',
      user_id: 'test-user',
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@example.com',
      phone: '+1234567890',
      company: 'Acme Corp',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      tags: []
    },
    {
      id: 'contact-2',
      user_id: 'test-user',
      first_name: 'Jane',
      last_name: 'Smith',
      email: 'jane@example.com',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      tags: []
    }
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    
    // Default mock implementation for API calls
    mockApi.invoke.mockImplementation((event: string, ...args: any[]) => {
      switch (event) {
        case 'contact:getAll':
          return Promise.resolve(mockContacts);
        case 'contact:delete':
          return Promise.resolve({ success: true });
        case 'settings:get':
          return Promise.resolve({});
        default:
          return Promise.resolve(null);
      }
    });
  });

  const renderWithRouter = (component: React.ReactNode) => {
    return render(
      <MemoryRouter>
        {component}
      </MemoryRouter>
    );
  };

  describe('Delete Handler Implementation', () => {
    it('should successfully delete a contact and update state', async () => {
      renderWithRouter(<Contacts />);
      
      // Wait for contacts to load
      await waitFor(() => {
        expect(screen.getByTestId('contact-count')).toHaveTextContent('2');
      });

      // Get the delete handler from the mocked component
      const onDeleteContact = (window as any).testOnDeleteContact;
      expect(onDeleteContact).toBeDefined();

      // Execute delete
      await onDeleteContact('contact-1');

      expect(mockApi.invoke).toHaveBeenCalledWith('contact:delete', 'contact-1');
    });

    it('should call API with correct contact ID', async () => {
      renderWithRouter(<Contacts />);
      
      await waitFor(() => {
        expect(screen.getByTestId('contact-count')).toHaveTextContent('2');
      });

      const onDeleteContact = (window as any).testOnDeleteContact;
      await onDeleteContact('contact-2');

      expect(mockApi.invoke).toHaveBeenCalledWith('contact:delete', 'contact-2');
    });

    it('should remove contact from state on successful deletion', async () => {
      renderWithRouter(<Contacts />);
      
      await waitFor(() => {
        expect(screen.getByTestId('contact-count')).toHaveTextContent('2');
        expect(screen.getByTestId('contact-contact-1')).toBeInTheDocument();
      });

      // Mock successful deletion
      mockApi.invoke.mockImplementation((event: string, contactId: string) => {
        if (event === 'contact:delete' && contactId === 'contact-1') {
          return Promise.resolve({ success: true });
        }
        if (event === 'contact:getAll') {
          return Promise.resolve(mockContacts.filter(c => c.id !== contactId));
        }
        return Promise.resolve({});
      });

      const onDeleteContact = (window as any).testOnDeleteContact;
      await onDeleteContact('contact-1');

      // Contact should be removed from UI
      await waitFor(() => {
        expect(screen.queryByTestId('contact-contact-1')).not.toBeInTheDocument();
      });
    });

    it('should track analytics on successful deletion', async () => {
      renderWithRouter(<Contacts />);
      
      await waitFor(() => {
        expect(screen.getByTestId('contact-count')).toHaveTextContent('2');
      });

      const onDeleteContact = (window as any).testOnDeleteContact;
      await onDeleteContact('contact-1');

      await waitFor(() => {
        expect(mockTrackFeatureUsage).toHaveBeenCalledWith('contact_delete', {
          contactId: 'contact-1'
        });
      });
    });
  });

  describe('Delete Handler Error Scenarios', () => {
    it('should handle API failure with success: false', async () => {
      mockApi.invoke.mockImplementation((event: string) => {
        if (event === 'contact:delete') {
          return Promise.resolve({ success: false, error: 'Database error' });
        }
        if (event === 'contact:getAll') {
          return Promise.resolve(mockContacts);
        }
        return Promise.resolve({});
      });

      renderWithRouter(<Contacts />);
      
      await waitFor(() => {
        expect(screen.getByTestId('contact-count')).toHaveTextContent('2');
      });

      const onDeleteContact = (window as any).testOnDeleteContact;
      
      await expect(onDeleteContact('contact-1')).rejects.toThrow('Database error');
      
      // Contact should still be in the list
      expect(screen.getByTestId('contact-contact-1')).toBeInTheDocument();
    });

    it('should handle API rejection/exception', async () => {
      const deleteError = new Error('Network error');
      mockApi.invoke.mockImplementation((event: string) => {
        if (event === 'contact:delete') {
          return Promise.reject(deleteError);
        }
        if (event === 'contact:getAll') {
          return Promise.resolve(mockContacts);
        }
        return Promise.resolve({});
      });

      renderWithRouter(<Contacts />);
      
      await waitFor(() => {
        expect(screen.getByTestId('contact-count')).toHaveTextContent('2');
      });

      const onDeleteContact = (window as any).testOnDeleteContact;
      
      await expect(onDeleteContact('contact-1')).rejects.toThrow('Network error');
    });

    it('should handle unknown error format gracefully', async () => {
      mockApi.invoke.mockImplementation((event: string) => {
        if (event === 'contact:delete') {
          return Promise.resolve({ success: false }); // No error message
        }
        if (event === 'contact:getAll') {
          return Promise.resolve(mockContacts);
        }
        return Promise.resolve({});
      });

      renderWithRouter(<Contacts />);
      
      await waitFor(() => {
        expect(screen.getByTestId('contact-count')).toHaveTextContent('2');
      });

      const onDeleteContact = (window as any).testOnDeleteContact;
      
      await expect(onDeleteContact('contact-1')).rejects.toThrow('Unknown error');
    });

    it('should not track analytics on deletion failure', async () => {
      mockApi.invoke.mockImplementation((event: string) => {
        if (event === 'contact:delete') {
          return Promise.resolve({ success: false, error: 'Failed' });
        }
        if (event === 'contact:getAll') {
          return Promise.resolve(mockContacts);
        }
        return Promise.resolve({});
      });

      renderWithRouter(<Contacts />);
      
      await waitFor(() => {
        expect(screen.getByTestId('contact-count')).toHaveTextContent('2');
      });

      const onDeleteContact = (window as any).testOnDeleteContact;
      
      try {
        await onDeleteContact('contact-1');
      } catch (error) {
        // Expected to throw
      }

      expect(mockTrackFeatureUsage).not.toHaveBeenCalled();
    });
  });

  describe('Delete Handler State Management', () => {
    it('should maintain other contacts in state after deletion', async () => {
      renderWithRouter(<Contacts />);
      
      await waitFor(() => {
        expect(screen.getByTestId('contact-count')).toHaveTextContent('2');
        expect(screen.getByTestId('contact-contact-1')).toBeInTheDocument();
        expect(screen.getByTestId('contact-contact-2')).toBeInTheDocument();
      });

      const onDeleteContact = (window as any).testOnDeleteContact;
      await onDeleteContact('contact-1');

      // Should still have contact-2
      await waitFor(() => {
        expect(screen.getByTestId('contact-contact-2')).toBeInTheDocument();
      });
    });

    it('should handle deleting multiple contacts sequentially', async () => {
      renderWithRouter(<Contacts />);
      
      await waitFor(() => {
        expect(screen.getByTestId('contact-count')).toHaveTextContent('2');
      });

      const onDeleteContact = (window as any).testOnDeleteContact;
      
      // Delete first contact
      await onDeleteContact('contact-1');
      
      // Delete second contact
      await onDeleteContact('contact-2');

      expect(mockApi.invoke).toHaveBeenCalledWith('contact:delete', 'contact-1');
      expect(mockApi.invoke).toHaveBeenCalledWith('contact:delete', 'contact-2');
      expect(mockTrackFeatureUsage).toHaveBeenCalledTimes(2);
    });
  });

  describe('Delete Handler Edge Cases', () => {
    it('should handle empty contact ID gracefully', async () => {
      renderWithRouter(<Contacts />);
      
      await waitFor(() => {
        expect(screen.getByTestId('contact-count')).toHaveTextContent('2');
      });

      const onDeleteContact = (window as any).testOnDeleteContact;
      
      await expect(onDeleteContact('')).rejects.toThrow();
      
      // Should not make API call with empty ID
      expect(mockApi.invoke).not.toHaveBeenCalledWith('contact:delete', '');
    });

    it('should handle null/undefined contact ID', async () => {
      renderWithRouter(<Contacts />);
      
      await waitFor(() => {
        expect(screen.getByTestId('contact-count')).toHaveTextContent('2');
      });

      const onDeleteContact = (window as any).testOnDeleteContact;
      
      await expect(onDeleteContact(null)).rejects.toThrow();
      await expect(onDeleteContact(undefined)).rejects.toThrow();
    });

    it('should handle deletion of non-existent contact', async () => {
      renderWithRouter(<Contacts />);
      
      await waitFor(() => {
        expect(screen.getByTestId('contact-count')).toHaveTextContent('2');
      });

      const onDeleteContact = (window as any).testOnDeleteContact;
      
      // Try to delete a contact that doesn't exist
      await onDeleteContact('non-existent-contact');
      
      expect(mockApi.invoke).toHaveBeenCalledWith('contact:delete', 'non-existent-contact');
    });
  });

  describe('Delete Handler Performance', () => {
    it('should not trigger unnecessary re-renders during deletion', async () => {
      renderWithRouter(<Contacts />);
      
      await waitFor(() => {
        expect(screen.getByTestId('contact-count')).toHaveTextContent('2');
      });

      const onDeleteContact = (window as any).testOnDeleteContact;
      
      // Delete should be efficient and not cause multiple API calls
      await onDeleteContact('contact-1');
      
      // Should only call delete API once
      expect(mockApi.invoke).toHaveBeenCalledWith('contact:delete', 'contact-1');
      expect(mockApi.invoke).toHaveBeenCalledTimes(2); // getAll + delete
    });

    it('should handle concurrent deletion attempts gracefully', async () => {
      renderWithRouter(<Contacts />);
      
      await waitFor(() => {
        expect(screen.getByTestId('contact-count')).toHaveTextContent('2');
      });

      const onDeleteContact = (window as any).testOnDeleteContact;
      
      // Attempt to delete the same contact multiple times concurrently
      const deletePromises = [
        onDeleteContact('contact-1'),
        onDeleteContact('contact-1'),
        onDeleteContact('contact-1')
      ];
      
      await Promise.allSettled(deletePromises);
      
      // Should handle concurrent attempts without crashing
      expect(mockApi.invoke).toHaveBeenCalledWith('contact:delete', 'contact-1');
    });
  });
});