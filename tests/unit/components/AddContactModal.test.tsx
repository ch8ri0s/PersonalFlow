import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AddContactModal } from '../../../src/renderer/src/components/AddContactModal';

// Mock the translation hook
jest.mock('../../../src/renderer/src/hooks/useTranslation', () => ({
  useTranslation: jest.fn(() => ({
    tContacts: jest.fn((key: string) => {
      const translations: Record<string, string> = {
        'modalTitle': 'Add Contact',
        'modalDescription': 'Create a new contact',
        'firstName': 'First Name',
        'lastName': 'Last Name',
        'emailAddresses': 'Email Addresses',
        'addEmail': 'Add email address',
        'phoneNumbers': 'Phone Numbers',
        'addPhone': 'Add phone number',
        'company': 'Company',
        'description': 'Description',
        'linkedinProfile': 'LinkedIn Profile',
      };
      return translations[key] || key;
    }),
    tCommon: jest.fn((key: string) => {
      const translations: Record<string, string> = {
        'add': 'Add',
        'save': 'Save',
        'cancel': 'Cancel',
        'createAnother': 'Create Another',
      };
      return translations[key] || key;
    }),
    tForms: jest.fn((key: string) => {
      const translations: Record<string, string> = {
        'required': 'This field is required',
        'invalidEmail': 'Please enter a valid email address',
        'invalidPhone': 'Please enter a valid phone number',
        'invalidLinkedIn': 'Please enter a valid LinkedIn profile URL',
      };
      return translations[key] || key;
    }),
  })),
}));

// Mock UI components
jest.mock('../../../src/renderer/src/components/ui/dialog', () => ({
  Dialog: ({ children, open }: any) => open ? <div role="dialog">{children}</div> : null,
  DialogContent: ({ children }: any) => <div>{children}</div>,
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <h2>{children}</h2>,
  DialogDescription: ({ children }: any) => <p>{children}</p>,
  DialogFooter: ({ children }: any) => <div>{children}</div>,
}));

jest.mock('../../../src/renderer/src/components/ui/button', () => ({
  Button: ({ children, onClick, disabled, type, ...props }: any) => (
    <button onClick={onClick} disabled={disabled} type={type} {...props}>
      {children}
    </button>
  ),
}));

jest.mock('../../../src/renderer/src/components/ui/input', () => ({
  Input: ({ onChange, onKeyDown, ...props }: any) => (
    <input 
      onChange={onChange} 
      onKeyDown={onKeyDown}
      {...props}
    />
  ),
}));

jest.mock('../../../src/renderer/src/components/ui/label', () => ({
  Label: ({ children, htmlFor }: any) => <label htmlFor={htmlFor}>{children}</label>,
}));

jest.mock('../../../src/renderer/src/components/ui/textarea', () => ({
  Textarea: ({ onChange, ...props }: any) => <textarea onChange={onChange} {...props} />,
}));

jest.mock('../../../src/renderer/src/components/ui/checkbox', () => ({
  Checkbox: ({ checked, onCheckedChange, ...props }: any) => (
    <input 
      type="checkbox" 
      checked={checked} 
      onChange={(e) => onCheckedChange?.(e.target.checked)}
      {...props}
    />
  ),
}));

jest.mock('../../../src/renderer/src/components/ui/badge', () => ({
  Badge: ({ children, variant, className }: any) => (
    <span className={`badge ${variant} ${className}`}>{children}</span>
  ),
}));

describe('AddContactModal', () => {
  const defaultProps = {
    open: true,
    onOpenChange: jest.fn(),
    onSubmit: jest.fn(),
    loading: false,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    defaultProps.onSubmit.mockResolvedValue(undefined);
  });

  describe('Rendering', () => {
    test('should render modal when open', () => {
      render(<AddContactModal {...defaultProps} />);
      
      expect(screen.getByText('Add Contact')).toBeInTheDocument();
      expect(screen.getByLabelText('First Name *')).toBeInTheDocument();
      expect(screen.getByLabelText('Last Name *')).toBeInTheDocument();
      expect(screen.getByLabelText('Email Addresses')).toBeInTheDocument();
    });

    test('should not render modal when closed', () => {
      render(<AddContactModal {...defaultProps} open={false} />);
      
      expect(screen.queryByText('Add Contact')).not.toBeInTheDocument();
    });

    test('should render all form fields', () => {
      render(<AddContactModal {...defaultProps} />);
      
      expect(screen.getByLabelText('First Name *')).toBeInTheDocument();
      expect(screen.getByLabelText('Last Name *')).toBeInTheDocument();
      expect(screen.getByLabelText('Email Addresses')).toBeInTheDocument();
      expect(screen.getByLabelText('Phone Numbers')).toBeInTheDocument();
      expect(screen.getByLabelText('Company')).toBeInTheDocument();
      expect(screen.getByLabelText('Description')).toBeInTheDocument();
      expect(screen.getByLabelText('LinkedIn Profile')).toBeInTheDocument();
    });

    test('should render action buttons', () => {
      render(<AddContactModal {...defaultProps} />);
      
      expect(screen.getByText('Save')).toBeInTheDocument();
      expect(screen.getByText('Cancel')).toBeInTheDocument();
    });
  });

  describe('Form Validation', () => {
    test('should show validation error for empty first name', async () => {
      const user = userEvent.setup();
      render(<AddContactModal {...defaultProps} />);
      
      const firstNameInput = screen.getByLabelText('First Name *');
      const saveButton = screen.getByText('Save');
      
      // Touch the field and leave it empty
      await user.click(firstNameInput);
      await user.tab();
      
      expect(screen.getByText('This field is required')).toBeInTheDocument();
    });

    test('should show validation error for empty last name', async () => {
      const user = userEvent.setup();
      render(<AddContactModal {...defaultProps} />);
      
      const lastNameInput = screen.getByLabelText('Last Name *');
      
      // Touch the field and leave it empty
      await user.click(lastNameInput);
      await user.tab();
      
      expect(screen.getByText('This field is required')).toBeInTheDocument();
    });

    test('should validate email format when adding emails', async () => {
      const user = userEvent.setup();
      render(<AddContactModal {...defaultProps} />);
      
      const emailInput = screen.getByPlaceholderText('Add email address');
      const addButton = screen.getByText('Add');
      
      await user.type(emailInput, 'invalid-email');
      
      // Add button should be disabled for invalid email
      expect(addButton).toBeDisabled();
    });

    test('should validate phone format when adding phones', async () => {
      const user = userEvent.setup();
      render(<AddContactModal {...defaultProps} />);
      
      const phoneInput = screen.getByPlaceholderText('Add phone number');
      const addButton = screen.getAllByText('Add')[1]; // Second Add button for phones
      
      await user.type(phoneInput, '123'); // Too short
      
      // Add button should be disabled for invalid phone
      expect(addButton).toBeDisabled();
    });

    test('should validate LinkedIn URL format', async () => {
      const user = userEvent.setup();
      render(<AddContactModal {...defaultProps} />);
      
      const linkedInInput = screen.getByLabelText('LinkedIn Profile');
      
      await user.type(linkedInInput, 'invalid-url');
      
      // Should show validation error for invalid LinkedIn URL
      await waitFor(() => {
        expect(screen.getByText('Please enter a valid LinkedIn profile URL')).toBeInTheDocument();
      });
    });
  });

  describe('Form Submission', () => {
    test('should submit form with valid data', async () => {
      const user = userEvent.setup();
      render(<AddContactModal {...defaultProps} />);
      
      const firstNameInput = screen.getByLabelText('First Name *');
      const lastNameInput = screen.getByLabelText('Last Name *');
      const saveButton = screen.getByText('Save');
      
      await user.type(firstNameInput, 'John');
      await user.type(lastNameInput, 'Doe');
      await user.click(saveButton);
      
      await waitFor(() => {
        expect(defaultProps.onSubmit).toHaveBeenCalledWith({
          first_name: 'John',
          last_name: 'Doe',
          emails: [],
          phones: [],
          company: '',
          description: '',
          linkedin_link: '',
        });
      });
    });

    test('should close modal after successful submission', async () => {
      const user = userEvent.setup();
      render(<AddContactModal {...defaultProps} />);
      
      const firstNameInput = screen.getByLabelText('First Name *');
      const lastNameInput = screen.getByLabelText('Last Name *');
      const saveButton = screen.getByText('Save');
      
      await user.type(firstNameInput, 'John');
      await user.type(lastNameInput, 'Doe');
      await user.click(saveButton);
      
      await waitFor(() => {
        expect(defaultProps.onOpenChange).toHaveBeenCalledWith(false);
      });
    });

    test('should not submit form with invalid data', async () => {
      const user = userEvent.setup();
      render(<AddContactModal {...defaultProps} />);
      
      const saveButton = screen.getByText('Save');
      
      // Try to submit without required fields
      await user.click(saveButton);
      
      expect(defaultProps.onSubmit).not.toHaveBeenCalled();
    });

    test('should handle submission error gracefully', async () => {
      const user = userEvent.setup();
      defaultProps.onSubmit.mockRejectedValue(new Error('Submission failed'));
      
      render(<AddContactModal {...defaultProps} />);
      
      const firstNameInput = screen.getByLabelText('First Name *');
      const lastNameInput = screen.getByLabelText('Last Name *');
      const saveButton = screen.getByText('Save');
      
      await user.type(firstNameInput, 'John');
      await user.type(lastNameInput, 'Doe');
      await user.click(saveButton);
      
      await waitFor(() => {
        expect(defaultProps.onSubmit).toHaveBeenCalled();
      });
      
      // Modal should remain open on error
      expect(defaultProps.onOpenChange).not.toHaveBeenCalledWith(false);
    });
  });

  describe('Email Management', () => {
    test('should add valid email to list', async () => {
      const user = userEvent.setup();
      render(<AddContactModal {...defaultProps} />);
      
      const emailInput = screen.getByPlaceholderText('Add email address');
      const addButton = screen.getByText('Add');
      
      await user.type(emailInput, 'john@example.com');
      await user.click(addButton);
      
      expect(screen.getByText('john@example.com')).toBeInTheDocument();
      expect((emailInput as HTMLInputElement).value).toBe('');
    });

    test('should remove email from list', async () => {
      const user = userEvent.setup();
      render(<AddContactModal {...defaultProps} />);
      
      const emailInput = screen.getByPlaceholderText('Add email address');
      const addButton = screen.getByText('Add');
      
      // Add email first
      await user.type(emailInput, 'john@example.com');
      await user.click(addButton);
      
      // Find and click remove button
      const removeButton = screen.getByRole('button', { name: /remove/i });
      await user.click(removeButton);
      
      expect(screen.queryByText('john@example.com')).not.toBeInTheDocument();
    });

    test('should not add duplicate emails', async () => {
      const user = userEvent.setup();
      render(<AddContactModal {...defaultProps} />);
      
      const emailInput = screen.getByPlaceholderText('Add email address');
      const addButton = screen.getByText('Add');
      
      // Add email first time
      await user.type(emailInput, 'john@example.com');
      await user.click(addButton);
      
      // Try to add same email again
      await user.type(emailInput, 'john@example.com');
      
      expect(addButton).toBeDisabled();
    });
  });

  describe('Phone Management', () => {
    test('should add valid phone to list', async () => {
      const user = userEvent.setup();
      render(<AddContactModal {...defaultProps} />);
      
      const phoneInput = screen.getByPlaceholderText('Add phone number');
      const addButton = screen.getAllByText('Add')[1]; // Second Add button
      
      await user.type(phoneInput, '+1-555-123-4567');
      await user.click(addButton);
      
      expect(screen.getByText('+1-555-123-4567')).toBeInTheDocument();
      expect((phoneInput as HTMLInputElement).value).toBe('');
    });

    test('should remove phone from list', async () => {
      const user = userEvent.setup();
      render(<AddContactModal {...defaultProps} />);
      
      const phoneInput = screen.getByPlaceholderText('Add phone number');
      const addButton = screen.getAllByText('Add')[1];
      
      // Add phone first
      await user.type(phoneInput, '+1-555-123-4567');
      await user.click(addButton);
      
      // Find and click remove button
      const removeButtons = screen.getAllByRole('button', { name: /remove/i });
      await user.click(removeButtons[removeButtons.length - 1]); // Last remove button
      
      expect(screen.queryByText('+1-555-123-4567')).not.toBeInTheDocument();
    });
  });

  describe('User Interactions', () => {
    test('should close modal when cancel button is clicked', async () => {
      const user = userEvent.setup();
      render(<AddContactModal {...defaultProps} />);
      
      const cancelButton = screen.getByText('Cancel');
      await user.click(cancelButton);
      
      expect(defaultProps.onOpenChange).toHaveBeenCalledWith(false);
    });

    test('should support "Create Another" option', async () => {
      const user = userEvent.setup();
      render(<AddContactModal {...defaultProps} />);
      
      const createAnotherCheckbox = screen.getByText('Create Another');
      await user.click(createAnotherCheckbox);
      
      const firstNameInput = screen.getByLabelText('First Name *');
      const lastNameInput = screen.getByLabelText('Last Name *');
      const saveButton = screen.getByText('Save');
      
      await user.type(firstNameInput, 'John');
      await user.type(lastNameInput, 'Doe');
      await user.click(saveButton);
      
      await waitFor(() => {
        expect(defaultProps.onSubmit).toHaveBeenCalled();
      });
      
      // Modal should remain open and form should be cleared
      expect(defaultProps.onOpenChange).not.toHaveBeenCalledWith(false);
      expect((firstNameInput as HTMLInputElement).value).toBe('');
    });
  });

  describe('Accessibility', () => {
    test('should have proper ARIA labels and roles', () => {
      render(<AddContactModal {...defaultProps} />);
      
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByLabelText('First Name *')).toBeInTheDocument();
      expect(screen.getByLabelText('Last Name *')).toBeInTheDocument();
    });

    test('should support keyboard navigation', async () => {
      const user = userEvent.setup();
      render(<AddContactModal {...defaultProps} />);
      
      const firstNameInput = screen.getByLabelText('First Name *');
      const lastNameInput = screen.getByLabelText('Last Name *');
      
      await user.tab();
      expect(firstNameInput).toHaveFocus();
      
      await user.tab();
      expect(lastNameInput).toHaveFocus();
    });

    test('should handle Enter key for email addition', async () => {
      const user = userEvent.setup();
      render(<AddContactModal {...defaultProps} />);
      
      const emailInput = screen.getByPlaceholderText('Add email address');
      
      await user.type(emailInput, 'john@example.com');
      await user.keyboard('{Enter}');
      
      expect(screen.getByText('john@example.com')).toBeInTheDocument();
    });
  });
}); 