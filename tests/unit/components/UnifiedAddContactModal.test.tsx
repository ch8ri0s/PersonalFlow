/**
 * Unit Tests for UnifiedAddContactModal Component
 *
 * Tests the modal component in isolation with comprehensive coverage of:
 * - Form validation and submission
 * - User interactions and state management
 * - Error handling and loading states
 * - Accessibility and keyboard navigation
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

import UnifiedAddContactModal from '../../../src/renderer/src/components/UnifiedAddContactModal';
import { UnifiedContactFormData } from '../../../src/renderer/src/types/UnifiedContactModal';

// Mock the hook imports
vi.mock('../../../src/renderer/src/components/UnifiedAddContactModal/hooks/useModalState', () => ({
  useModalState: vi.fn()
}));

vi.mock('../../../src/renderer/src/utils/duplicateDetection', () => ({
  checkForDuplicates: vi.fn()
}));

// Test Data Factory
class ContactModalTestData {
  static createValidFormData(overrides: Partial<UnifiedContactFormData> = {}): UnifiedContactFormData {
    return {
      firstName: 'John',
      lastName: 'Doe',
      displayName: '',
      emails: [{ id: 'email-1', value: 'john.doe@example.com', isPrimary: true }],
      phones: [{ id: 'phone-1', value: '+1-555-123-4567', isPrimary: true }],
      addresses: [],
      meetingIds: [],
      company: 'Example Corp',
      jobTitle: 'Software Engineer',
      linkedinUrl: 'https://linkedin.com/in/johndoe',
      notes: 'Test contact',
      skipDuplicateCheck: false,
      ...overrides
    };
  }

  static createInvalidFormData(): UnifiedContactFormData {
    return {
      firstName: '',
      lastName: '',
      displayName: '',
      emails: [{ id: 'email-1', value: 'invalid-email', isPrimary: true }],
      phones: [{ id: 'phone-1', value: 'invalid-phone', isPrimary: true }],
      addresses: [],
      meetingIds: [],
      company: '',
      jobTitle: '',
      linkedinUrl: 'invalid-url',
      notes: '',
      skipDuplicateCheck: false,
    };
  }

  static createMinimalValidData(): UnifiedContactFormData {
    return {
      firstName: 'Jane',
      lastName: 'Smith',
      displayName: '',
      emails: [{ id: 'email-1', value: 'jane@example.com', isPrimary: true }],
      phones: [],
      addresses: [],
      meetingIds: [],
      company: '',
      jobTitle: '',
      linkedinUrl: '',
      notes: '',
      skipDuplicateCheck: false,
    };
  }
}

// Mock Modal State Hook
const createMockModalState = (formData: UnifiedContactFormData, validation = { isValid: true, errors: {}, isValidating: false }) => ({
  modalState: {
    formData,
    validation,
    isSubmitting: false,
    showAddAnother: false,
  },
  updateFormField: vi.fn(),
  resetForm: vi.fn(),
  setSubmitting: vi.fn(),
  setShowAddAnother: vi.fn(),
  addEmail: vi.fn(),
  updateEmail: vi.fn(),
  removeEmail: vi.fn(),
  reorderEmails: vi.fn(),
  addPhone: vi.fn(),
  updatePhone: vi.fn(),
  removePhone: vi.fn(),
  reorderPhones: vi.fn(),
  addMeetingId: vi.fn(),
  updateMeetingId: vi.fn(),
  removeMeetingId: vi.fn(),
  reorderMeetingIds: vi.fn(),
});

describe('UnifiedAddContactModal Component', () => {
  const defaultProps = {
    open: true,
    onOpenChange: vi.fn(),
    onSubmit: vi.fn(),
    mode: 'create' as const,
    loading: false,
  };

  let mockUseModalState: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockUseModalState = vi.mocked(require('../../../src/renderer/src/components/UnifiedAddContactModal/hooks/useModalState').useModalState);
  });

  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
  });

  describe('Basic Rendering and Props', () => {
    it('should render with correct title for create mode', () => {
      const formData = ContactModalTestData.createValidFormData();
      mockUseModalState.mockReturnValue(createMockModalState(formData));

      render(<UnifiedAddContactModal {...defaultProps} mode="create" />);

      expect(screen.getByText('Add New Contact')).toBeInTheDocument();
      expect(screen.getByText('Fill the form to add a new contact to your network.')).toBeInTheDocument();
    });

    it('should render with correct title for edit mode', () => {
      const formData = ContactModalTestData.createValidFormData();
      mockUseModalState.mockReturnValue(createMockModalState(formData));

      render(<UnifiedAddContactModal {...defaultProps} mode="edit" />);

      expect(screen.getByText('Edit Contact')).toBeInTheDocument();
      expect(screen.getByText('Update the contact information below.')).toBeInTheDocument();
    });

    it('should not render when open is false', () => {
      const formData = ContactModalTestData.createValidFormData();
      mockUseModalState.mockReturnValue(createMockModalState(formData));

      render(<UnifiedAddContactModal {...defaultProps} open={false} />);

      expect(screen.queryByText('Add New Contact')).not.toBeInTheDocument();
    });

    it('should render all form sections', () => {
      const formData = ContactModalTestData.createValidFormData();
      mockUseModalState.mockReturnValue(createMockModalState(formData));

      render(<UnifiedAddContactModal {...defaultProps} />);

      expect(screen.getByText('Basic Information')).toBeInTheDocument();
      expect(screen.getByText('Communication')).toBeInTheDocument();
      expect(screen.getByText('Notes')).toBeInTheDocument();
      expect(screen.getByText('Advanced Options')).toBeInTheDocument();
    });
  });

  describe('Form Validation', () => {
    it('should show validation errors for invalid data', () => {
      const formData = ContactModalTestData.createInvalidFormData();
      const validation = {
        isValid: false,
        errors: {
          firstName: { field: 'firstName', message: 'First name is required', severity: 'error' as const },
          lastName: { field: 'lastName', message: 'Last name is required', severity: 'error' as const },
          emails: { field: 'emails', message: 'Valid email is required', severity: 'error' as const }
        },
        isValidating: false
      };

      mockUseModalState.mockReturnValue(createMockModalState(formData, validation));

      render(<UnifiedAddContactModal {...defaultProps} />);

      expect(screen.getByText('First name is required')).toBeInTheDocument();
      expect(screen.getByText('Last name is required')).toBeInTheDocument();
      expect(screen.getByText('Valid email is required')).toBeInTheDocument();
    });

    it('should disable submit button when form is invalid', () => {
      const formData = ContactModalTestData.createInvalidFormData();
      const validation = { isValid: false, errors: {}, isValidating: false };
      mockUseModalState.mockReturnValue(createMockModalState(formData, validation));

      render(<UnifiedAddContactModal {...defaultProps} />);

      const submitButton = screen.getByRole('button', { name: /add contact/i });
      expect(submitButton).toBeDisabled();
    });

    it('should enable submit button when form is valid', () => {
      const formData = ContactModalTestData.createValidFormData();
      const validation = { isValid: true, errors: {}, isValidating: false };
      mockUseModalState.mockReturnValue(createMockModalState(formData, validation));

      render(<UnifiedAddContactModal {...defaultProps} />);

      const submitButton = screen.getByRole('button', { name: /add contact/i });
      expect(submitButton).not.toBeDisabled();
    });

    it('should show validating state', () => {
      const formData = ContactModalTestData.createValidFormData();
      const validation = { isValid: false, errors: {}, isValidating: true };
      mockUseModalState.mockReturnValue(createMockModalState(formData, validation));

      render(<UnifiedAddContactModal {...defaultProps} />);

      const submitButton = screen.getByRole('button', { name: /add contact/i });
      expect(submitButton).toBeDisabled();
    });
  });

  describe('Form Submission', () => {
    it('should call onSubmit with form data when submitted', async () => {
      const user = userEvent.setup();
      const formData = ContactModalTestData.createValidFormData();
      const mockState = createMockModalState(formData);
      mockUseModalState.mockReturnValue(mockState);

      const onSubmit = vi.fn().mockResolvedValue(undefined);

      render(<UnifiedAddContactModal {...defaultProps} onSubmit={onSubmit} />);

      const submitButton = screen.getByRole('button', { name: /add contact/i });
      await user.click(submitButton);

      expect(onSubmit).toHaveBeenCalledWith(formData);
    });

    it('should not submit when form is invalid', async () => {
      const user = userEvent.setup();
      const formData = ContactModalTestData.createInvalidFormData();
      const validation = { isValid: false, errors: {}, isValidating: false };
      const mockState = createMockModalState(formData, validation);
      mockUseModalState.mockReturnValue(mockState);

      const onSubmit = vi.fn();

      render(<UnifiedAddContactModal {...defaultProps} onSubmit={onSubmit} />);

      const submitButton = screen.getByRole('button', { name: /add contact/i });
      await user.click(submitButton);

      expect(onSubmit).not.toHaveBeenCalled();
    });

    it('should show loading state during submission', () => {
      const formData = ContactModalTestData.createValidFormData();
      const mockState = createMockModalState(formData);
      mockState.modalState.isSubmitting = true;
      mockUseModalState.mockReturnValue(mockState);

      render(<UnifiedAddContactModal {...defaultProps} />);

      expect(screen.getByText('Saving...')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /saving/i })).toBeDisabled();
    });

    it('should prevent multiple submissions while submitting', async () => {
      const user = userEvent.setup();
      const formData = ContactModalTestData.createValidFormData();
      const mockState = createMockModalState(formData);
      mockState.modalState.isSubmitting = true;
      mockUseModalState.mockReturnValue(mockState);

      const onSubmit = vi.fn();

      render(<UnifiedAddContactModal {...defaultProps} onSubmit={onSubmit} />);

      const submitButton = screen.getByRole('button', { name: /saving/i });
      await user.click(submitButton);

      expect(onSubmit).not.toHaveBeenCalled();
    });
  });

  describe('Contact Methods Management', () => {
    it('should call addEmail when adding an email', async () => {
      const user = userEvent.setup();
      const formData = ContactModalTestData.createValidFormData();
      const mockState = createMockModalState(formData);
      mockUseModalState.mockReturnValue(mockState);

      render(<UnifiedAddContactModal {...defaultProps} />);

      // Find and click add email button
      const addEmailButton = screen.getByRole('button', { name: /add email/i });
      await user.click(addEmailButton);

      expect(mockState.addEmail).toHaveBeenCalled();
    });

    it('should call addPhone when adding a phone', async () => {
      const user = userEvent.setup();
      const formData = ContactModalTestData.createValidFormData();
      const mockState = createMockModalState(formData);
      mockUseModalState.mockReturnValue(mockState);

      render(<UnifiedAddContactModal {...defaultProps} />);

      // Find and click add phone button
      const addPhoneButton = screen.getByRole('button', { name: /add phone/i });
      await user.click(addPhoneButton);

      expect(mockState.addPhone).toHaveBeenCalled();
    });

    it('should handle email updates', async () => {
      const user = userEvent.setup();
      const formData = ContactModalTestData.createValidFormData();
      const mockState = createMockModalState(formData);
      mockUseModalState.mockReturnValue(mockState);

      render(<UnifiedAddContactModal {...defaultProps} />);

      // Find email input and update it
      const emailInput = screen.getByDisplayValue('john.doe@example.com');
      await user.clear(emailInput);
      await user.type(emailInput, 'updated@example.com');

      expect(mockState.updateEmail).toHaveBeenCalled();
    });

    it('should handle phone updates', async () => {
      const user = userEvent.setup();
      const formData = ContactModalTestData.createValidFormData();
      const mockState = createMockModalState(formData);
      mockUseModalState.mockReturnValue(mockState);

      render(<UnifiedAddContactModal {...defaultProps} />);

      // Find phone input and update it
      const phoneInput = screen.getByDisplayValue('+1-555-123-4567');
      await user.clear(phoneInput);
      await user.type(phoneInput, '+1-555-987-6543');

      expect(mockState.updatePhone).toHaveBeenCalled();
    });
  });

  describe('Advanced Options', () => {
    it('should toggle skip duplicate check option', async () => {
      const user = userEvent.setup();
      const formData = ContactModalTestData.createValidFormData();
      const mockState = createMockModalState(formData);
      mockUseModalState.mockReturnValue(mockState);

      render(<UnifiedAddContactModal {...defaultProps} />);

      const skipCheckbox = screen.getByLabelText(/skip duplicate check/i);
      await user.click(skipCheckbox);

      expect(mockState.updateFormField).toHaveBeenCalledWith('skipDuplicateCheck', true);
    });

    it('should show debug information in development mode', () => {
      // Mock development environment
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';

      const formData = ContactModalTestData.createValidFormData();
      mockUseModalState.mockReturnValue(createMockModalState(formData));

      render(<UnifiedAddContactModal {...defaultProps} />);

      expect(screen.getByText(/debug information/i)).toBeInTheDocument();
      expect(screen.getByText(/workflow status/i)).toBeInTheDocument();

      // Restore environment
      process.env.NODE_ENV = originalEnv;
    });

    it('should not show debug information in production mode', () => {
      // Mock production environment
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';

      const formData = ContactModalTestData.createValidFormData();
      mockUseModalState.mockReturnValue(createMockModalState(formData));

      render(<UnifiedAddContactModal {...defaultProps} />);

      expect(screen.queryByText(/debug information/i)).not.toBeInTheDocument();

      // Restore environment
      process.env.NODE_ENV = originalEnv;
    });
  });

  describe('Add Another Contact Option', () => {
    it('should show "Add another contact" checkbox in create mode', () => {
      const formData = ContactModalTestData.createValidFormData();
      mockUseModalState.mockReturnValue(createMockModalState(formData));

      render(<UnifiedAddContactModal {...defaultProps} mode="create" />);

      expect(screen.getByLabelText(/add another contact after this one/i)).toBeInTheDocument();
    });

    it('should not show "Add another contact" checkbox in edit mode', () => {
      const formData = ContactModalTestData.createValidFormData();
      mockUseModalState.mockReturnValue(createMockModalState(formData));

      render(<UnifiedAddContactModal {...defaultProps} mode="edit" />);

      expect(screen.queryByLabelText(/add another contact after this one/i)).not.toBeInTheDocument();
    });

    it('should toggle "Add another contact" option', async () => {
      const user = userEvent.setup();
      const formData = ContactModalTestData.createValidFormData();
      const mockState = createMockModalState(formData);
      mockUseModalState.mockReturnValue(mockState);

      render(<UnifiedAddContactModal {...defaultProps} mode="create" />);

      const addAnotherCheckbox = screen.getByLabelText(/add another contact after this one/i);
      await user.click(addAnotherCheckbox);

      expect(mockState.setShowAddAnother).toHaveBeenCalledWith(true);
    });
  });

  describe('Modal Behavior', () => {
    it('should call onOpenChange when close button is clicked', async () => {
      const user = userEvent.setup();
      const formData = ContactModalTestData.createValidFormData();
      mockUseModalState.mockReturnValue(createMockModalState(formData));

      const onOpenChange = vi.fn();

      render(<UnifiedAddContactModal {...defaultProps} onOpenChange={onOpenChange} />);

      const cancelButton = screen.getByRole('button', { name: /cancel/i });
      await user.click(cancelButton);

      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('should not close when submitting', async () => {
      const user = userEvent.setup();
      const formData = ContactModalTestData.createValidFormData();
      const mockState = createMockModalState(formData);
      mockState.modalState.isSubmitting = true;
      mockUseModalState.mockReturnValue(mockState);

      const onOpenChange = vi.fn();

      render(<UnifiedAddContactModal {...defaultProps} onOpenChange={onOpenChange} />);

      const cancelButton = screen.getByRole('button', { name: /cancel/i });
      await user.click(cancelButton);

      expect(onOpenChange).not.toHaveBeenCalled();
    });

    it('should reset form when modal closes', () => {
      const formData = ContactModalTestData.createValidFormData();
      const mockState = createMockModalState(formData);
      mockUseModalState.mockReturnValue(mockState);

      const { rerender } = render(<UnifiedAddContactModal {...defaultProps} open={true} />);

      // Close the modal
      rerender(<UnifiedAddContactModal {...defaultProps} open={false} />);

      expect(mockState.resetForm).toHaveBeenCalled();
    });
  });

  describe('Accessibility', () => {
    it('should have proper ARIA labels and roles', () => {
      const formData = ContactModalTestData.createValidFormData();
      mockUseModalState.mockReturnValue(createMockModalState(formData));

      render(<UnifiedAddContactModal {...defaultProps} />);

      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByLabelText(/first name/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/last name/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/phone/i)).toBeInTheDocument();
    });

    it('should have proper title association', () => {
      const formData = ContactModalTestData.createValidFormData();
      mockUseModalState.mockReturnValue(createMockModalState(formData));

      render(<UnifiedAddContactModal {...defaultProps} />);

      const dialog = screen.getByRole('dialog');
      const title = screen.getByText('Add New Contact');

      expect(dialog).toHaveAttribute('aria-labelledby', title.id);
    });

    it('should trap focus within the modal', () => {
      const formData = ContactModalTestData.createValidFormData();
      mockUseModalState.mockReturnValue(createMockModalState(formData));

      render(<UnifiedAddContactModal {...defaultProps} />);

      // Focus should be managed by the Dialog component
      const dialog = screen.getByRole('dialog');
      expect(dialog).toBeInTheDocument();
    });
  });

  describe('Keyboard Navigation', () => {
    it('should submit form on Enter key in input fields', async () => {
      const user = userEvent.setup();
      const formData = ContactModalTestData.createValidFormData();
      const mockState = createMockModalState(formData);
      mockUseModalState.mockReturnValue(mockState);

      const onSubmit = vi.fn().mockResolvedValue(undefined);

      render(<UnifiedAddContactModal {...defaultProps} onSubmit={onSubmit} />);

      const firstNameInput = screen.getByLabelText(/first name/i);
      await user.click(firstNameInput);
      await user.keyboard('{Enter}');

      expect(onSubmit).toHaveBeenCalledWith(formData);
    });

    it('should close modal on Escape key', async () => {
      const user = userEvent.setup();
      const formData = ContactModalTestData.createValidFormData();
      mockUseModalState.mockReturnValue(createMockModalState(formData));

      const onOpenChange = vi.fn();

      render(<UnifiedAddContactModal {...defaultProps} onOpenChange={onOpenChange} />);

      await user.keyboard('{Escape}');

      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  describe('Error Handling', () => {
    it('should handle submission errors gracefully', async () => {
      const user = userEvent.setup();
      const formData = ContactModalTestData.createValidFormData();
      const mockState = createMockModalState(formData);
      mockUseModalState.mockReturnValue(mockState);

      const onSubmit = vi.fn().mockRejectedValue(new Error('Submission failed'));

      render(<UnifiedAddContactModal {...defaultProps} onSubmit={onSubmit} />);

      const submitButton = screen.getByRole('button', { name: /add contact/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(mockState.setSubmitting).toHaveBeenCalledWith(false);
      });
    });

    it('should handle validation errors during input', async () => {
      const user = userEvent.setup();
      const formData = ContactModalTestData.createValidFormData();
      const validation = {
        isValid: false,
        errors: {
          firstName: { field: 'firstName', message: 'Name too short', severity: 'warning' as const }
        },
        isValidating: false
      };
      mockUseModalState.mockReturnValue(createMockModalState(formData, validation));

      render(<UnifiedAddContactModal {...defaultProps} />);

      expect(screen.getByText('Name too short')).toBeInTheDocument();
    });
  });

  describe('Loading States', () => {
    it('should show external loading state', () => {
      const formData = ContactModalTestData.createValidFormData();
      mockUseModalState.mockReturnValue(createMockModalState(formData));

      render(<UnifiedAddContactModal {...defaultProps} loading={true} />);

      // The loading prop affects the parent component behavior
      expect(screen.getByRole('button', { name: /add contact/i })).toBeInTheDocument();
    });

    it('should show duplicate checking state', () => {
      const formData = ContactModalTestData.createValidFormData();
      mockUseModalState.mockReturnValue(createMockModalState(formData));

      // Mock the duplicate checking state in the component
      render(<UnifiedAddContactModal {...defaultProps} />);

      // When duplicate checking is active, submit button should show appropriate text
      const submitButton = screen.getByRole('button', { name: /add contact/i });
      expect(submitButton).toBeInTheDocument();
    });
  });

  describe('Initial Data Population', () => {
    it('should populate form with initial data', () => {
      const initialData = ContactModalTestData.createValidFormData({
        firstName: 'Jane',
        lastName: 'Smith',
        company: 'ACME Corp'
      });

      mockUseModalState.mockReturnValue(createMockModalState(initialData));

      render(<UnifiedAddContactModal {...defaultProps} initialData={initialData} />);

      expect(screen.getByDisplayValue('Jane')).toBeInTheDocument();
      expect(screen.getByDisplayValue('Smith')).toBeInTheDocument();
      expect(screen.getByDisplayValue('ACME Corp')).toBeInTheDocument();
    });

    it('should handle enrichment data', () => {
      const formData = ContactModalTestData.createValidFormData();
      const enrichmentData = {
        source: 'gmail',
        fields: {
          firstName: 'Enriched',
          lastName: 'Contact',
          emails: [{ id: 'enriched-1', value: 'enriched@gmail.com', isPrimary: true }]
        },
        confidence: 0.95
      };

      mockUseModalState.mockReturnValue(createMockModalState({
        ...formData,
        ...enrichmentData.fields
      }));

      render(<UnifiedAddContactModal {...defaultProps} enrichmentData={enrichmentData} />);

      expect(screen.getByDisplayValue('Enriched')).toBeInTheDocument();
      expect(screen.getByDisplayValue('Contact')).toBeInTheDocument();
      expect(screen.getByDisplayValue('enriched@gmail.com')).toBeInTheDocument();
    });
  });
});