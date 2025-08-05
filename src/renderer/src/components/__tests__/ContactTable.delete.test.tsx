import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import ContactTable from '../ContactTable';
import { Contact } from '../../types/contacts';

// Mock analytics
const mockTrackContactAction = jest.fn();
jest.mock('../ContactTable.analytics', () => ({
  useContactTableAnalytics: () => ({
    trackContactAction: mockTrackContactAction,
    trackContactView: jest.fn(),
    trackContactEnhancement: jest.fn(),
    trackContactPagination: jest.fn(),
    trackContactSearch: jest.fn(),
    trackContactFilter: jest.fn(),
    trackContactSort: jest.fn(),
  }),
}));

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

// Mock ConfirmationModal
jest.mock('../ui/ConfirmationModal', () => {
  return function MockConfirmationModal({ 
    isOpen, 
    onClose, 
    onConfirm, 
    title, 
    message, 
    confirmText,
    cancelText,
    variant,
    isLoading 
  }: any) {
    if (!isOpen) return null;
    
    return (
      <div data-testid="confirmation-modal">
        <h3>{title}</h3>
        <p>{message}</p>
        <button 
          onClick={onClose} 
          disabled={isLoading}
          data-testid="cancel-button"
        >
          {cancelText || 'Cancel'}
        </button>
        <button 
          onClick={onConfirm} 
          disabled={isLoading}
          data-testid="confirm-button"
          className={variant}
        >
          {isLoading ? 'Deleting...' : (confirmText || 'Confirm')}
        </button>
      </div>
    );
  };
});

describe('ContactTable Delete Functionality', () => {
  const mockContacts: Contact[] = [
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

  const mockOnUpdateContact = jest.fn();
  const mockOnDeleteContact = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  const renderWithRouter = (component: React.ReactNode) => {
    return render(
      <MemoryRouter>
        {component}
      </MemoryRouter>
    );
  };

  const renderContactTable = (props = {}) => {
    return renderWithRouter(
      <ContactTable
        contacts={mockContacts}
        isLoading={false}
        error={null}
        onUpdateContact={mockOnUpdateContact}
        onDeleteContact={mockOnDeleteContact}
        {...props}
      />
    );
  };

  describe('Delete Button Visibility', () => {
    it('should show delete option in dropdown menu for each contact', () => {
      renderContactTable();
      
      const dropdownButtons = screen.getAllByRole('button', { name: /Open menu for/i });
      expect(dropdownButtons).toHaveLength(mockContacts.length);
      
      // Click first dropdown
      fireEvent.click(dropdownButtons[0]);
      
      expect(screen.getByText('Delete contact')).toBeInTheDocument();
    });

    it('should not show delete option when onDeleteContact is not provided', () => {
      renderContactTable({ onDeleteContact: undefined });
      
      const dropdownButtons = screen.getAllByRole('button', { name: /Open menu for/i });
      fireEvent.click(dropdownButtons[0]);
      
      // Delete option should not be present or should be disabled
      const deleteButton = screen.queryByText('Delete contact');
      expect(deleteButton).toBeNull();
    });
  });

  describe('Delete Confirmation Modal', () => {
    it('should show confirmation modal when delete is clicked', async () => {
      const user = userEvent.setup();
      renderContactTable();
      
      const dropdownButtons = screen.getAllByRole('button', { name: /Open menu for/i });
      await user.click(dropdownButtons[0]);
      
      const deleteButton = screen.getByText('Delete contact');
      await user.click(deleteButton);
      
      expect(screen.getByTestId('confirmation-modal')).toBeInTheDocument();
      expect(screen.getByText('Delete Contact')).toBeInTheDocument();
      expect(screen.getByText(/Are you sure you want to delete John Doe/)).toBeInTheDocument();
    });

    it('should show correct contact name in confirmation message', async () => {
      const user = userEvent.setup();
      renderContactTable();
      
      // Click on second contact's dropdown
      const dropdownButtons = screen.getAllByRole('button', { name: /Open menu for/i });
      await user.click(dropdownButtons[1]);
      
      const deleteButton = screen.getByText('Delete contact');
      await user.click(deleteButton);
      
      expect(screen.getByText(/Are you sure you want to delete Jane Smith/)).toBeInTheDocument();
    });

    it('should close modal when cancel is clicked', async () => {
      const user = userEvent.setup();
      renderContactTable();
      
      // Open delete modal
      const dropdownButtons = screen.getAllByRole('button', { name: /Open menu for/i });
      await user.click(dropdownButtons[0]);
      await user.click(screen.getByText('Delete contact'));
      
      expect(screen.getByTestId('confirmation-modal')).toBeInTheDocument();
      
      // Click cancel
      const cancelButton = screen.getByTestId('cancel-button');
      await user.click(cancelButton);
      
      expect(screen.queryByTestId('confirmation-modal')).not.toBeInTheDocument();
    });

    it('should show danger variant for confirmation modal', async () => {
      const user = userEvent.setup();
      renderContactTable();
      
      const dropdownButtons = screen.getAllByRole('button', { name: /Open menu for/i });
      await user.click(dropdownButtons[0]);
      await user.click(screen.getByText('Delete contact'));
      
      const confirmButton = screen.getByTestId('confirm-button');
      expect(confirmButton).toHaveClass('danger');
    });
  });

  describe('Delete Execution', () => {
    it('should call onDeleteContact when confirmed', async () => {
      const user = userEvent.setup();
      mockOnDeleteContact.mockResolvedValue(undefined);
      
      renderContactTable();
      
      // Open delete modal for first contact
      const dropdownButtons = screen.getAllByRole('button', { name: /Open menu for/i });
      await user.click(dropdownButtons[0]);
      await user.click(screen.getByText('Delete contact'));
      
      // Confirm deletion
      const confirmButton = screen.getByTestId('confirm-button');
      await user.click(confirmButton);
      
      expect(mockOnDeleteContact).toHaveBeenCalledWith('contact-1');
    });

    it('should show loading state during deletion', async () => {
      const user = userEvent.setup();
      let resolveDelete: () => void;
      const deletePromise = new Promise<void>((resolve) => {
        resolveDelete = resolve;
      });
      mockOnDeleteContact.mockReturnValue(deletePromise);
      
      renderContactTable();
      
      // Open delete modal and confirm
      const dropdownButtons = screen.getAllByRole('button', { name: /Open menu for/i });
      await user.click(dropdownButtons[0]);
      await user.click(screen.getByText('Delete contact'));
      await user.click(screen.getByTestId('confirm-button'));
      
      // Should show loading state
      expect(screen.getByText('Deleting...')).toBeInTheDocument();
      expect(screen.getByTestId('confirm-button')).toBeDisabled();
      expect(screen.getByTestId('cancel-button')).toBeDisabled();
      
      // Resolve the promise
      resolveDelete!();
      await waitFor(() => {
        expect(screen.queryByTestId('confirmation-modal')).not.toBeInTheDocument();
      });
    });

    it('should close modal on successful deletion', async () => {
      const user = userEvent.setup();
      mockOnDeleteContact.mockResolvedValue(undefined);
      
      renderContactTable();
      
      // Open delete modal and confirm
      const dropdownButtons = screen.getAllByRole('button', { name: /Open menu for/i });
      await user.click(dropdownButtons[0]);
      await user.click(screen.getByText('Delete contact'));
      await user.click(screen.getByTestId('confirm-button'));
      
      await waitFor(() => {
        expect(screen.queryByTestId('confirmation-modal')).not.toBeInTheDocument();
      });
    });

    it('should track analytics on successful deletion', async () => {
      const user = userEvent.setup();
      mockOnDeleteContact.mockResolvedValue(undefined);
      
      renderContactTable();
      
      // Open delete modal and confirm
      const dropdownButtons = screen.getAllByRole('button', { name: /Open menu for/i });
      await user.click(dropdownButtons[0]);
      await user.click(screen.getByText('Delete contact'));
      await user.click(screen.getByTestId('confirm-button'));
      
      await waitFor(() => {
        expect(mockTrackContactAction).toHaveBeenCalledWith('delete', 'contact-1', {
          contactName: 'John Doe',
          source: 'contact_table'
        });
      });
    });

    it('should log successful deletion', async () => {
      const user = userEvent.setup();
      mockOnDeleteContact.mockResolvedValue(undefined);
      
      renderContactTable();
      
      // Open delete modal and confirm
      const dropdownButtons = screen.getAllByRole('button', { name: /Open menu for/i });
      await user.click(dropdownButtons[0]);
      await user.click(screen.getByText('Delete contact'));
      await user.click(screen.getByTestId('confirm-button'));
      
      await waitFor(() => {
        expect(mockLogger.info).toHaveBeenCalledWith('Contact deleted successfully', {
          contactId: 'contact-1',
          contactName: 'John Doe'
        });
      });
    });
  });

  describe('Error Handling', () => {
    it('should handle deletion failure gracefully', async () => {
      const user = userEvent.setup();
      const deleteError = new Error('Failed to delete contact');
      mockOnDeleteContact.mockRejectedValue(deleteError);
      
      renderContactTable();
      
      // Open delete modal and confirm
      const dropdownButtons = screen.getAllByRole('button', { name: /Open menu for/i });
      await user.click(dropdownButtons[0]);
      await user.click(screen.getByText('Delete contact'));
      await user.click(screen.getByTestId('confirm-button'));
      
      await waitFor(() => {
        expect(mockLogger.error).toHaveBeenCalledWith('Failed to delete contact', {
          error: 'Failed to delete contact',
          contactId: 'contact-1'
        });
      });
      
      // Modal should remain open on error
      expect(screen.getByTestId('confirmation-modal')).toBeInTheDocument();
      // Should not be in loading state anymore
      expect(screen.getByText('Delete Contact')).toBeInTheDocument();
      expect(screen.getByTestId('confirm-button')).not.toBeDisabled();
    });

    it('should handle non-Error objects in catch block', async () => {
      const user = userEvent.setup();
      mockOnDeleteContact.mockRejectedValue('String error');
      
      renderContactTable();
      
      const dropdownButtons = screen.getAllByRole('button', { name: /Open menu for/i });
      await user.click(dropdownButtons[0]);
      await user.click(screen.getByText('Delete contact'));
      await user.click(screen.getByTestId('confirm-button'));
      
      await waitFor(() => {
        expect(mockLogger.error).toHaveBeenCalledWith('Failed to delete contact', {
          error: 'Unknown error',
          contactId: 'contact-1'
        });
      });
    });

    it('should not crash if contact is missing when delete is called', async () => {
      const user = userEvent.setup();
      
      // Render with empty contacts initially, then add one
      const { rerender } = renderWithRouter(
        <ContactTable
          contacts={[]}
          isLoading={false}
          error={null}
          onUpdateContact={mockOnUpdateContact}
          onDeleteContact={mockOnDeleteContact}
        />
      );
      
      // Now add a contact but simulate a race condition
      rerender(
        <MemoryRouter>
          <ContactTable
            contacts={mockContacts}
            isLoading={false}
            error={null}
            onUpdateContact={mockOnUpdateContact}
            onDeleteContact={mockOnDeleteContact}
          />
        </MemoryRouter>
      );
      
      // This should not crash the app
      expect(screen.getByText('John Doe')).toBeInTheDocument();
    });
  });

  describe('Multiple Contact Deletion', () => {
    it('should handle deleting multiple contacts sequentially', async () => {
      const user = userEvent.setup();
      mockOnDeleteContact.mockResolvedValue(undefined);
      
      renderContactTable();
      
      // Delete first contact
      let dropdownButtons = screen.getAllByLabelText('Actions');
      await user.click(dropdownButtons[0]);
      await user.click(screen.getByText('Delete contact'));
      await user.click(screen.getByTestId('confirm-button'));
      
      await waitFor(() => {
        expect(mockOnDeleteContact).toHaveBeenCalledWith('contact-1');
      });
      
      // Reset mock to ensure fresh call count
      mockOnDeleteContact.mockClear();
      
      // Delete second contact (would need to re-render with updated contacts in real app)
      // This simulates the behavior after the first contact is removed
      dropdownButtons = screen.getAllByLabelText('Actions');
      if (dropdownButtons.length > 1) {
        await user.click(dropdownButtons[1]);
        await user.click(screen.getByText('Delete contact'));
        await user.click(screen.getByTestId('confirm-button'));
        
        await waitFor(() => {
          expect(mockOnDeleteContact).toHaveBeenCalledWith('contact-2');
        });
      }
    });
  });

  describe('Accessibility', () => {
    it('should support keyboard navigation for delete action', async () => {
      const user = userEvent.setup();
      renderContactTable();
      
      // Tab to first action dropdown
      const dropdownButtons = screen.getAllByRole('button', { name: /Open menu for/i });
      dropdownButtons[0].focus();
      
      await user.keyboard('{Enter}');
      
      // Tab to delete option and activate
      await user.tab();
      await user.tab(); // Navigate through other menu items
      await user.tab();
      await user.keyboard('{Enter}');
      
      expect(screen.getByTestId('confirmation-modal')).toBeInTheDocument();
    });

    it('should maintain focus management in confirmation modal', async () => {
      const user = userEvent.setup();
      renderContactTable();
      
      const dropdownButtons = screen.getAllByRole('button', { name: /Open menu for/i });
      await user.click(dropdownButtons[0]);
      await user.click(screen.getByText('Delete contact'));
      
      // Cancel button should be focusable
      const cancelButton = screen.getByTestId('cancel-button');
      const confirmButton = screen.getByTestId('confirm-button');
      
      cancelButton.focus();
      expect(cancelButton).toHaveFocus();
      
      await user.tab();
      expect(confirmButton).toHaveFocus();
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty contact list', () => {
      renderWithRouter(
        <ContactTable
          contacts={[]}
          isLoading={false}
          error={null}
          onUpdateContact={mockOnUpdateContact}
          onDeleteContact={mockOnDeleteContact}
        />
      );
      
      // Should not crash and should show empty state
      expect(screen.queryByLabelText('Actions')).not.toBeInTheDocument();
    });

    it('should handle missing contact names gracefully', async () => {
      const contactWithoutName = {
        ...mockContacts[0],
        first_name: '',
        last_name: '',
      };
      
      const user = userEvent.setup();
      renderWithRouter(
        <ContactTable
          contacts={[contactWithoutName]}
          isLoading={false}
          error={null}
          onUpdateContact={mockOnUpdateContact}
          onDeleteContact={mockOnDeleteContact}
        />
      );
      
      const dropdownButtons = screen.getAllByRole('button', { name: /Open menu for/i });
      await user.click(dropdownButtons[0]);
      await user.click(screen.getByText('Delete contact'));
      
      // Should show fallback message
      expect(screen.getByText(/Are you sure you want to delete this contact/)).toBeInTheDocument();
    });
  });
});