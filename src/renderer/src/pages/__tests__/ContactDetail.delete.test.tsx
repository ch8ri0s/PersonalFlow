import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import ContactDetail from '../ContactDetail';
import { Contact } from '../../types/contacts';

// Mock the router hooks
const mockNavigate = jest.fn();
const mockUseParams = jest.fn();

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
  useParams: () => mockUseParams(),
}));

// Mock toast notifications
jest.mock('react-hot-toast', () => ({
  toast: {
    success: jest.fn(),
    error: jest.fn(),
  },
  Toaster: () => null,
}));

const mockToast = {
  success: jest.fn(),
  error: jest.fn(),
};

// Mock logger
jest.mock('../../utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    warn: jest.fn(),
  },
}));

const mockLogger = {
  info: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  warn: jest.fn(),
};

// Mock window.api
const mockApi = {
  invoke: jest.fn(),
};

beforeAll(() => {
  (window as any).api = mockApi;
});

// Mock ConfirmationModal
jest.mock('../../components/ui/ConfirmationModal', () => {
  return function MockConfirmationModal({
    isOpen,
    onClose,
    onConfirm,
    title,
    message,
    confirmText,
    cancelText,
    variant,
    isLoading,
  }: any) {
    if (!isOpen) return null;

    return (
      <div data-testid="confirmation-modal">
        <h3>{title}</h3>
        <p>{message}</p>
        <button
          onClick={onClose}
          disabled={isLoading}
          data-testid="modal-cancel-button"
        >
          {cancelText || 'Cancel'}
        </button>
        <button
          onClick={onConfirm}
          disabled={isLoading}
          data-testid="modal-confirm-button"
          className={variant}
        >
          {isLoading ? 'Deleting...' : confirmText || 'Confirm'}
        </button>
      </div>
    );
  };
});

// Mock the new decomposed components
jest.mock('../../components/ContactDetail/ContactDetailHeader', () => ({
  ContactDetailHeader: ({ contact }: any) => (
    <div data-testid="contact-detail-header">
      {contact?.first_name} {contact?.last_name}
    </div>
  ),
}));

jest.mock('../../components/ContactDetail/ContactDetailTabs', () => ({
  ContactDetailTabs: ({ activeTab, onTabChange }: any) => (
    <div data-testid="contact-detail-tabs">
      <button onClick={() => onTabChange('details')}>Details</button>
      <button onClick={() => onTabChange('notes')}>Notes</button>
      <button onClick={() => onTabChange('enrichment')}>Enrichment</button>
    </div>
  ),
}));

jest.mock('../../components/ContactDetail/ContactDetailsTab', () => ({
  ContactDetailsTab: ({ contact, onDelete }: any) => (
    <div data-testid="contact-details-tab">
      <button onClick={onDelete}>Delete</button>
    </div>
  ),
}));

jest.mock('../../components/ContactDetail/ContactNotesTab', () => ({
  ContactNotesTab: () => <div data-testid="contact-notes-tab">Notes Tab</div>,
}));

jest.mock('../../components/ContactDetail/ContactEnhancementTab', () => ({
  ContactEnhancementTab: () => (
    <div data-testid="contact-enhancement-tab">Enhancement Tab</div>
  ),
}));

jest.mock('../../components/ContactDetail/ContactDeleteModal', () => ({
  ContactDeleteModal: ({ deleteModal, onConfirm, onClose }: any) =>
    deleteModal?.isOpen ? (
      <div data-testid="confirmation-modal">
        <h3>{deleteModal.contact ? 'Delete Contact' : 'Delete'}</h3>
        <p>
          Are you sure you want to delete{' '}
          {deleteModal.contactName || 'this contact'}?
        </p>
        <p>This action cannot be undone and will remove all associated data</p>
        <button
          onClick={onClose}
          disabled={deleteModal.isDeleting}
          data-testid="modal-cancel-button"
        >
          Cancel
        </button>
        <button
          onClick={onConfirm}
          disabled={deleteModal.isDeleting}
          data-testid="modal-confirm-button"
          className="danger"
        >
          {deleteModal.isDeleting ? 'Deleting...' : 'Delete Contact'}
        </button>
      </div>
    ) : null,
}));

// Mock other components to isolate ContactDetail
jest.mock('../../components/EditContactModal', () => {
  return function MockEditContactModal() {
    return <div data-testid="edit-contact-modal" />;
  };
});

jest.mock('../../components/UnifiedAddContactModal', () => {
  return function MockUnifiedAddContactModal() {
    return <div data-testid="unified-add-contact-modal" />;
  };
});

jest.mock('../../components/LinkedInCredentialsModal', () => {
  return function MockLinkedInCredentialsModal() {
    return <div data-testid="linkedin-credentials-modal" />;
  };
});

jest.mock('../../components/SidePanel', () => ({
  ContactDetailsSidebar: () => <div data-testid="contact-details-sidebar" />,
}));

jest.mock(
  '../../components/ContactEnhancement/EnhancedEnhancementSidebar',
  () => {
    return function MockEnhancedEnhancementSidebar() {
      return <div data-testid="enhanced-enhancement-sidebar" />;
    };
  }
);

jest.mock('../../components/ContactEnhancement/InlineEnhancementView', () => {
  return function MockInlineEnhancementView() {
    return <div data-testid="inline-enhancement-view" />;
  };
});

jest.mock('../../components/ContactEnrichment/EnrichmentHistoryPanel', () => ({
  EnrichmentHistoryPanel: () => <div data-testid="enrichment-history-panel" />,
}));

// Mock App context
jest.mock('../../App', () => ({
  SidebarContext: {
    Consumer: ({ children }: any) =>
      children({
        detailsSidebarOpen: false,
        enhancementSidebarOpen: false,
        aiAssistantOpen: false,
        setDetailsSidebarOpen: jest.fn(),
        setEnhancementSidebarOpen: jest.fn(),
        setAiAssistantOpen: jest.fn(),
      }),
  },
}));

describe('ContactDetail Delete Functionality', () => {
  const mockContact: Contact = {
    id: 'contact-123',
    user_id: 'test-user',
    first_name: 'John',
    last_name: 'Doe',
    email: 'john@example.com',
    phone: '+1234567890',
    company: 'Acme Corp',
    job_title: 'Software Engineer',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    tags: [],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseParams.mockReturnValue({ id: 'contact-123' });

    // Mock successful contact fetch
    mockApi.invoke.mockImplementation((event: string) => {
      if (event === 'contact:getById') {
        return Promise.resolve(mockContact);
      }
      if (event === 'notes:getByContactId') {
        return Promise.resolve([]);
      }
      if (event === 'contact:getAll') {
        return Promise.resolve([mockContact]);
      }
      return Promise.resolve(null);
    });
  });

  const renderWithRouter = (component: React.ReactNode) => {
    return render(<MemoryRouter>{component}</MemoryRouter>);
  };

  describe('Delete Button Visibility', () => {
    it('should show delete button in contact detail view', async () => {
      renderWithRouter(<ContactDetail />);

      await waitFor(() => {
        expect(screen.getByText('Delete')).toBeInTheDocument();
      });

      const deleteButton = screen.getByText('Delete');
      expect(deleteButton).toBeInTheDocument();
    });

    it('should show delete button accessible for interactions', async () => {
      renderWithRouter(<ContactDetail />);

      await waitFor(() => {
        const deleteButton = screen.getByText('Delete');
        expect(deleteButton).toBeInTheDocument();
        expect(deleteButton).not.toBeDisabled();
      });
    });
  });

  describe('Delete Confirmation Modal', () => {
    it('should show confirmation modal when delete button is clicked', async () => {
      const user = userEvent.setup();
      renderWithRouter(<ContactDetail />);

      await waitFor(() => {
        expect(screen.getByText('Delete')).toBeInTheDocument();
      });

      const deleteButton = screen.getByText('Delete');
      await user.click(deleteButton);

      expect(screen.getByTestId('confirmation-modal')).toBeInTheDocument();
      expect(screen.getByText('Delete Contact')).toBeInTheDocument();
    });

    it('should show contact name in confirmation message', async () => {
      const user = userEvent.setup();
      renderWithRouter(<ContactDetail />);

      await waitFor(() => {
        expect(screen.getByText('Delete')).toBeInTheDocument();
      });

      await user.click(screen.getByText('Delete'));

      expect(
        screen.getByText(/Are you sure you want to delete John Doe/)
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          /This action cannot be undone and will remove all associated data/
        )
      ).toBeInTheDocument();
    });

    it('should show danger variant confirmation modal', async () => {
      const user = userEvent.setup();
      renderWithRouter(<ContactDetail />);

      await waitFor(() => {
        expect(screen.getByText('Delete')).toBeInTheDocument();
      });

      await user.click(screen.getByText('Delete'));

      const confirmButton = screen.getByTestId('modal-confirm-button');
      expect(confirmButton).toHaveClass('danger');
    });

    it('should close modal when cancel is clicked', async () => {
      const user = userEvent.setup();
      renderWithRouter(<ContactDetail />);

      await waitFor(() => {
        expect(screen.getByText('Delete')).toBeInTheDocument();
      });

      await user.click(screen.getByText('Delete'));
      expect(screen.getByTestId('confirmation-modal')).toBeInTheDocument();

      const cancelButton = screen.getByTestId('modal-cancel-button');
      await user.click(cancelButton);

      expect(
        screen.queryByTestId('confirmation-modal')
      ).not.toBeInTheDocument();
    });
  });

  describe('Delete Execution', () => {
    it('should call contact:delete API when confirmed', async () => {
      const user = userEvent.setup();
      mockApi.invoke.mockImplementation((event: string, ...args: any[]) => {
        if (event === 'contact:delete') {
          return Promise.resolve({ success: true });
        }
        // Default mocks for other calls
        if (event === 'contact:getById') return Promise.resolve(mockContact);
        if (event === 'notes:getByContactId') return Promise.resolve([]);
        if (event === 'contact:getAll') return Promise.resolve([mockContact]);
        return Promise.resolve(null);
      });

      renderWithRouter(<ContactDetail />);

      await waitFor(() => {
        expect(screen.getByText('Delete')).toBeInTheDocument();
      });

      await user.click(screen.getByText('Delete'));
      await user.click(screen.getByTestId('modal-confirm-button'));

      expect(mockApi.invoke).toHaveBeenCalledWith(
        'contact:delete',
        'contact-123'
      );
    });

    it('should show loading state during deletion', async () => {
      const user = userEvent.setup();
      let resolveDelete: (value: any) => void;

      mockApi.invoke.mockImplementation((event: string) => {
        if (event === 'contact:delete') {
          return new Promise((resolve) => {
            resolveDelete = resolve;
          });
        }
        if (event === 'contact:getById') return Promise.resolve(mockContact);
        if (event === 'notes:getByContactId') return Promise.resolve([]);
        if (event === 'contact:getAll') return Promise.resolve([mockContact]);
        return Promise.resolve(null);
      });

      renderWithRouter(<ContactDetail />);

      await waitFor(() => {
        expect(screen.getByText('Delete')).toBeInTheDocument();
      });

      await user.click(screen.getByText('Delete'));
      await user.click(screen.getByTestId('modal-confirm-button'));

      // Should show loading state
      expect(screen.getByText('Deleting...')).toBeInTheDocument();
      expect(screen.getByTestId('modal-confirm-button')).toBeDisabled();
      expect(screen.getByTestId('modal-cancel-button')).toBeDisabled();

      // Resolve the promise
      resolveDelete!({ success: true });

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/contacts');
      });
    });

    it('should show success toast on successful deletion', async () => {
      const user = userEvent.setup();
      mockApi.invoke.mockImplementation((event: string) => {
        if (event === 'contact:delete') {
          return Promise.resolve({ success: true });
        }
        if (event === 'contact:getById') return Promise.resolve(mockContact);
        if (event === 'notes:getByContactId') return Promise.resolve([]);
        if (event === 'contact:getAll') return Promise.resolve([mockContact]);
        return Promise.resolve(null);
      });

      renderWithRouter(<ContactDetail />);

      await waitFor(() => {
        expect(screen.getByText('Delete')).toBeInTheDocument();
      });

      await user.click(screen.getByText('Delete'));
      await user.click(screen.getByTestId('modal-confirm-button'));

      await waitFor(() => {
        expect(mockToast.success).toHaveBeenCalledWith(
          'John Doe has been deleted'
        );
      });
    });

    it('should navigate to contacts list on successful deletion', async () => {
      const user = userEvent.setup();
      mockApi.invoke.mockImplementation((event: string) => {
        if (event === 'contact:delete') {
          return Promise.resolve({ success: true });
        }
        if (event === 'contact:getById') return Promise.resolve(mockContact);
        if (event === 'notes:getByContactId') return Promise.resolve([]);
        if (event === 'contact:getAll') return Promise.resolve([mockContact]);
        return Promise.resolve(null);
      });

      renderWithRouter(<ContactDetail />);

      await waitFor(() => {
        expect(screen.getByText('Delete')).toBeInTheDocument();
      });

      await user.click(screen.getByText('Delete'));
      await user.click(screen.getByTestId('modal-confirm-button'));

      await waitFor(() => {
        expect(mockNavigate).toHaveBeenCalledWith('/contacts');
      });
    });

    it('should log successful deletion', async () => {
      const user = userEvent.setup();
      mockApi.invoke.mockImplementation((event: string) => {
        if (event === 'contact:delete') {
          return Promise.resolve({ success: true });
        }
        if (event === 'contact:getById') return Promise.resolve(mockContact);
        if (event === 'notes:getByContactId') return Promise.resolve([]);
        if (event === 'contact:getAll') return Promise.resolve([mockContact]);
        return Promise.resolve(null);
      });

      renderWithRouter(<ContactDetail />);

      await waitFor(() => {
        expect(screen.getByText('Delete')).toBeInTheDocument();
      });

      await user.click(screen.getByText('Delete'));
      await user.click(screen.getByTestId('modal-confirm-button'));

      await waitFor(() => {
        expect(mockLogger.info).toHaveBeenCalledWith(
          'Contact deleted successfully',
          {
            contactId: 'contact-123',
            contactName: 'John Doe',
          }
        );
      });
    });
  });

  describe('Error Handling', () => {
    it('should handle API failure with success: false', async () => {
      const user = userEvent.setup();
      mockApi.invoke.mockImplementation((event: string) => {
        if (event === 'contact:delete') {
          return Promise.resolve({
            success: false,
            error: 'Database connection failed',
          });
        }
        if (event === 'contact:getById') return Promise.resolve(mockContact);
        if (event === 'notes:getByContactId') return Promise.resolve([]);
        if (event === 'contact:getAll') return Promise.resolve([mockContact]);
        return Promise.resolve(null);
      });

      renderWithRouter(<ContactDetail />);

      await waitFor(() => {
        expect(screen.getByText('Delete')).toBeInTheDocument();
      });

      await user.click(screen.getByText('Delete'));
      await user.click(screen.getByTestId('modal-confirm-button'));

      await waitFor(() => {
        expect(mockToast.error).toHaveBeenCalledWith(
          'Failed to delete contact: Database connection failed'
        );
      });

      // Modal should remain open
      expect(screen.getByTestId('confirmation-modal')).toBeInTheDocument();
      expect(screen.getByTestId('modal-confirm-button')).not.toBeDisabled();
    });

    it('should handle API rejection/exception', async () => {
      const user = userEvent.setup();
      const deleteError = new Error('Network error');

      mockApi.invoke.mockImplementation((event: string) => {
        if (event === 'contact:delete') {
          return Promise.reject(deleteError);
        }
        if (event === 'contact:getById') return Promise.resolve(mockContact);
        if (event === 'notes:getByContactId') return Promise.resolve([]);
        if (event === 'contact:getAll') return Promise.resolve([mockContact]);
        return Promise.resolve(null);
      });

      renderWithRouter(<ContactDetail />);

      await waitFor(() => {
        expect(screen.getByText('Delete')).toBeInTheDocument();
      });

      await user.click(screen.getByText('Delete'));
      await user.click(screen.getByTestId('modal-confirm-button'));

      await waitFor(() => {
        expect(mockLogger.error).toHaveBeenCalledWith(
          'Failed to delete contact',
          {
            error: 'Network error',
            contactId: 'contact-123',
          }
        );
      });

      // Modal should remain open
      expect(screen.getByTestId('confirmation-modal')).toBeInTheDocument();
    });

    it('should handle non-Error objects in catch block', async () => {
      const user = userEvent.setup();

      mockApi.invoke.mockImplementation((event: string) => {
        if (event === 'contact:delete') {
          return Promise.reject('String error message');
        }
        if (event === 'contact:getById') return Promise.resolve(mockContact);
        if (event === 'notes:getByContactId') return Promise.resolve([]);
        if (event === 'contact:getAll') return Promise.resolve([mockContact]);
        return Promise.resolve(null);
      });

      renderWithRouter(<ContactDetail />);

      await waitFor(() => {
        expect(screen.getByText('Delete')).toBeInTheDocument();
      });

      await user.click(screen.getByText('Delete'));
      await user.click(screen.getByTestId('modal-confirm-button'));

      await waitFor(() => {
        expect(mockLogger.error).toHaveBeenCalledWith(
          'Failed to delete contact',
          {
            error: 'Unknown error',
            contactId: 'contact-123',
          }
        );
      });
    });

    it('should not navigate away on deletion failure', async () => {
      const user = userEvent.setup();
      mockApi.invoke.mockImplementation((event: string) => {
        if (event === 'contact:delete') {
          return Promise.resolve({ success: false, error: 'Failed to delete' });
        }
        if (event === 'contact:getById') return Promise.resolve(mockContact);
        if (event === 'notes:getByContactId') return Promise.resolve([]);
        if (event === 'contact:getAll') return Promise.resolve([mockContact]);
        return Promise.resolve(null);
      });

      renderWithRouter(<ContactDetail />);

      await waitFor(() => {
        expect(screen.getByText('Delete')).toBeInTheDocument();
      });

      await user.click(screen.getByText('Delete'));
      await user.click(screen.getByTestId('modal-confirm-button'));

      await waitFor(() => {
        expect(mockToast.error).toHaveBeenCalled();
      });

      // Should not navigate
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  describe('Edge Cases', () => {
    it('should handle missing contact gracefully', async () => {
      const user = userEvent.setup();
      mockApi.invoke.mockImplementation((event: string) => {
        if (event === 'contact:getById') return Promise.resolve(null);
        if (event === 'notes:getByContactId') return Promise.resolve([]);
        if (event === 'contact:getAll') return Promise.resolve([]);
        return Promise.resolve(null);
      });

      renderWithRouter(<ContactDetail />);

      // Should show loading initially, then probably show not found state
      // This depends on the actual implementation of ContactDetail
      await waitFor(
        () => {
          // The component should handle null contact gracefully
          expect(screen.queryByText('Delete')).toBeInTheDocument();
        },
        { timeout: 3000 }
      );
    });

    it('should handle contact with missing name fields', async () => {
      const user = userEvent.setup();
      const contactWithoutNames = {
        ...mockContact,
        first_name: '',
        last_name: '',
      };

      mockApi.invoke.mockImplementation((event: string) => {
        if (event === 'contact:getById')
          return Promise.resolve(contactWithoutNames);
        if (event === 'notes:getByContactId') return Promise.resolve([]);
        if (event === 'contact:getAll')
          return Promise.resolve([contactWithoutNames]);
        return Promise.resolve(null);
      });

      renderWithRouter(<ContactDetail />);

      await waitFor(() => {
        expect(screen.getByText('Delete')).toBeInTheDocument();
      });

      await user.click(screen.getByText('Delete'));

      // Should show fallback message for contacts without names
      expect(
        screen.getByText(/Are you sure you want to delete this contact/)
      ).toBeInTheDocument();
    });

    it('should handle missing contact ID gracefully', async () => {
      const user = userEvent.setup();
      const contactWithoutId = {
        ...mockContact,
        id: '',
      };

      mockApi.invoke.mockImplementation((event: string) => {
        if (event === 'contact:getById')
          return Promise.resolve(contactWithoutId);
        if (event === 'notes:getByContactId') return Promise.resolve([]);
        if (event === 'contact:getAll')
          return Promise.resolve([contactWithoutId]);
        return Promise.resolve(null);
      });

      renderWithRouter(<ContactDetail />);

      await waitFor(() => {
        expect(screen.getByText('Delete')).toBeInTheDocument();
      });

      await user.click(screen.getByText('Delete'));
      await user.click(screen.getByTestId('modal-confirm-button'));

      // Should not make API call if contact ID is missing
      expect(mockApi.invoke).not.toHaveBeenCalledWith('contact:delete', '');
    });
  });

  describe('Accessibility', () => {
    it('should support keyboard navigation for delete button', async () => {
      renderWithRouter(<ContactDetail />);

      await waitFor(() => {
        expect(screen.getByText('Delete')).toBeInTheDocument();
      });

      const deleteButton = screen.getByText('Delete');
      deleteButton.focus();
      expect(deleteButton).toHaveFocus();

      // Should be able to activate with Enter or Space
      fireEvent.keyDown(deleteButton, { key: 'Enter' });

      expect(screen.getByTestId('confirmation-modal')).toBeInTheDocument();
    });

    it('should have proper button attributes', async () => {
      renderWithRouter(<ContactDetail />);

      await waitFor(() => {
        expect(screen.getByText('Delete')).toBeInTheDocument();
      });

      const deleteButton = screen.getByText('Delete');
      expect(deleteButton.parentElement).toHaveAttribute('type', 'button');
    });
  });
});
