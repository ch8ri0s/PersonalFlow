import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { StreamlinedContactModal } from '../../../../src/renderer/src/components/contact/StreamlinedContactModal';
import type { StreamlinedContactData } from '../../../../src/renderer/src/components/contact/StreamlinedContactModal';

// Mock the hooks
vi.mock('../../../../src/renderer/src/hooks/useStreamlinedContactForm');
vi.mock('../../../../src/renderer/src/hooks/useStreamlinedWorkflow');

import { useStreamlinedContactForm } from '../../../../src/renderer/src/hooks/useStreamlinedContactForm';
import { useStreamlinedWorkflow } from '../../../../src/renderer/src/hooks/useStreamlinedWorkflow';

const mockUseStreamlinedContactForm = vi.mocked(useStreamlinedContactForm);
const mockUseStreamlinedWorkflow = vi.mocked(useStreamlinedWorkflow);

describe('StreamlinedContactModal', () => {
  const mockOnOpenChange = vi.fn();
  const mockOnSuccess = vi.fn();

  const mockFormHook = {
    formData: {
      firstName: 'John',
      lastName: 'Doe',
      jobTitle: 'Developer',
      company: 'Tech Corp',
      notes: 'Test notes',
      emails: [{ value: 'john@example.com', isPrimary: true }],
      phones: [{ value: '+1234567890', isPrimary: true }],
      linkedinUrl: 'https://linkedin.com/in/johndoe'
    },
    workflowOptions: {
      backgroundMode: false,
      skipDuplicateCheck: false,
      showConfirmation: true
    },
    showAdvanced: false,
    validationErrors: {},
    validateForm: vi.fn().mockReturnValue(true),
    clearValidationError: vi.fn(),
    updateFormField: vi.fn(),
    resetForm: vi.fn(),
    setShowAdvanced: vi.fn()
  };

  const mockWorkflowHook = {
    isSubmitting: false,
    showConfirmation: false,
    showMergeDialog: false,
    confirmationData: null,
    selectedDuplicate: null,
    confirmationTimer: null,
    createContact: vi.fn().mockResolvedValue({ success: true, contactId: '123' }),
    updateContact: vi.fn().mockResolvedValue({ success: true, contactId: '123' }),
    resetWorkflow: vi.fn(),
    setShowConfirmation: vi.fn(),
    setShowMergeDialog: vi.fn()
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockUseStreamlinedContactForm.mockReturnValue(mockFormHook);
    mockUseStreamlinedWorkflow.mockReturnValue(mockWorkflowHook);
  });

  describe('Create Contact Mode', () => {
    it('renders modal with correct title for create mode', () => {
      render(
        <StreamlinedContactModal
          open={true}
          onOpenChange={mockOnOpenChange}
          onSuccess={mockOnSuccess}
          mode="simple"
        />
      );

      expect(screen.getByText('Add Contact')).toBeInTheDocument();
    });

    it('renders modal with correct title for background mode', () => {
      render(
        <StreamlinedContactModal
          open={true}
          onOpenChange={mockOnOpenChange}
          onSuccess={mockOnSuccess}
          mode="background"
        />
      );

      expect(screen.getByText('Quick Add Contact')).toBeInTheDocument();
    });

    it('renders modal with correct title for full mode', () => {
      render(
        <StreamlinedContactModal
          open={true}
          onOpenChange={mockOnOpenChange}
          onSuccess={mockOnSuccess}
          mode="full"
        />
      );

      expect(screen.getByText('Add Contact (Advanced)')).toBeInTheDocument();
    });

    it('calls createContact when form is submitted', async () => {
      render(
        <StreamlinedContactModal
          open={true}
          onOpenChange={mockOnOpenChange}
          onSuccess={mockOnSuccess}
          mode="simple"
        />
      );

      const submitButton = screen.getByText('Create Contact');
      fireEvent.click(submitButton);

      await waitFor(() => {
        expect(mockWorkflowHook.createContact).toHaveBeenCalledWith(
          mockFormHook.formData,
          mockFormHook.workflowOptions
        );
      });
    });

    it('calls onSuccess and closes modal when contact creation succeeds', async () => {
      render(
        <StreamlinedContactModal
          open={true}
          onOpenChange={mockOnOpenChange}
          onSuccess={mockOnSuccess}
          mode="simple"
        />
      );

      const submitButton = screen.getByText('Create Contact');
      fireEvent.click(submitButton);

      await waitFor(() => {
        expect(mockOnSuccess).toHaveBeenCalledWith({ success: true, contactId: '123' });
        expect(mockOnOpenChange).toHaveBeenCalledWith(false);
      });
    });
  });

  describe('Edit Contact Mode', () => {
    it('renders modal with correct title for edit mode', () => {
      render(
        <StreamlinedContactModal
          open={true}
          onOpenChange={mockOnOpenChange}
          onSuccess={mockOnSuccess}
          mode="simple"
          isEditMode={true}
          contactId="123"
        />
      );

      expect(screen.getByText('Edit Contact')).toBeInTheDocument();
    });

    it('shows update button text in edit mode', () => {
      render(
        <StreamlinedContactModal
          open={true}
          onOpenChange={mockOnOpenChange}
          onSuccess={mockOnSuccess}
          mode="simple"
          isEditMode={true}
          contactId="123"
        />
      );

      expect(screen.getByText('Update Contact')).toBeInTheDocument();
    });

    it('calls updateContact when form is submitted in edit mode', async () => {
      render(
        <StreamlinedContactModal
          open={true}
          onOpenChange={mockOnOpenChange}
          onSuccess={mockOnSuccess}
          mode="simple"
          isEditMode={true}
          contactId="123"
        />
      );

      const submitButton = screen.getByText('Update Contact');
      fireEvent.click(submitButton);

      await waitFor(() => {
        expect(mockWorkflowHook.updateContact).toHaveBeenCalledWith(
          '123',
          mockFormHook.formData,
          mockFormHook.workflowOptions
        );
      });
    });
  });

  describe('Pre-filled Data', () => {
    const initialData: Partial<StreamlinedContactData> = {
      firstName: 'Jane',
      lastName: 'Smith',
      emails: [{ value: 'jane@example.com', isPrimary: true }]
    };

    it('initializes form with provided data', () => {
      render(
        <StreamlinedContactModal
          open={true}
          onOpenChange={mockOnOpenChange}
          onSuccess={mockOnSuccess}
          mode="simple"
          initialData={initialData}
        />
      );

      expect(mockUseStreamlinedContactForm).toHaveBeenCalledWith({
        initialData,
        mode: 'simple'
      });
    });
  });

  describe('Form Validation', () => {
    it('does not submit when form validation fails', async () => {
      mockFormHook.validateForm.mockReturnValue(false);
      
      render(
        <StreamlinedContactModal
          open={true}
          onOpenChange={mockOnOpenChange}
          onSuccess={mockOnSuccess}
          mode="simple"
        />
      );

      const submitButton = screen.getByText('Create Contact');
      fireEvent.click(submitButton);

      await waitFor(() => {
        expect(mockWorkflowHook.createContact).not.toHaveBeenCalled();
      });
    });

    it('displays validation errors when present', () => {
      mockFormHook.validationErrors = { submit: 'Form submission error' };

      render(
        <StreamlinedContactModal
          open={true}
          onOpenChange={mockOnOpenChange}
          onSuccess={mockOnSuccess}
          mode="simple"
        />
      );

      expect(screen.getByText('Form submission error')).toBeInTheDocument();
    });
  });

  describe('Loading States', () => {
    it('shows loading state when submitting', () => {
      mockWorkflowHook.isSubmitting = true;

      render(
        <StreamlinedContactModal
          open={true}
          onOpenChange={mockOnOpenChange}
          onSuccess={mockOnSuccess}
          mode="simple"
        />
      );

      expect(screen.getByText('Creating...')).toBeInTheDocument();
    });

    it('shows loading state when updating', () => {
      mockWorkflowHook.isSubmitting = true;

      render(
        <StreamlinedContactModal
          open={true}
          onOpenChange={mockOnOpenChange}
          onSuccess={mockOnSuccess}
          mode="simple"
          isEditMode={true}
          contactId="123"
        />
      );

      expect(screen.getByText('Updating...')).toBeInTheDocument();
    });
  });

  describe('Advanced Options', () => {
    it('shows advanced toggle button in simple mode', () => {
      render(
        <StreamlinedContactModal
          open={true}
          onOpenChange={mockOnOpenChange}
          onSuccess={mockOnSuccess}
          mode="simple"
        />
      );

      expect(screen.getByText('Show Advanced Options')).toBeInTheDocument();
    });

    it('does not show advanced toggle button in full mode', () => {
      render(
        <StreamlinedContactModal
          open={true}
          onOpenChange={mockOnOpenChange}
          onSuccess={mockOnSuccess}
          mode="full"
        />
      );

      expect(screen.queryByText('Show Advanced Options')).not.toBeInTheDocument();
    });

    it('toggles advanced options when clicked', () => {
      render(
        <StreamlinedContactModal
          open={true}
          onOpenChange={mockOnOpenChange}
          onSuccess={mockOnSuccess}
          mode="simple"
        />
      );

      const toggleButton = screen.getByText('Show Advanced Options');
      fireEvent.click(toggleButton);

      expect(mockFormHook.setShowAdvanced).toHaveBeenCalledWith(true);
    });
  });

  describe('Modal Close', () => {
    it('calls onOpenChange when cancel button is clicked', () => {
      render(
        <StreamlinedContactModal
          open={true}
          onOpenChange={mockOnOpenChange}
          onSuccess={mockOnSuccess}
          mode="simple"
        />
      );

      const cancelButton = screen.getByText('Cancel');
      fireEvent.click(cancelButton);

      expect(mockOnOpenChange).toHaveBeenCalledWith(false);
    });

    it('resets workflow and form when modal closes', () => {
      const { rerender } = render(
        <StreamlinedContactModal
          open={true}
          onOpenChange={mockOnOpenChange}
          onSuccess={mockOnSuccess}
          mode="simple"
        />
      );

      // Close the modal
      rerender(
        <StreamlinedContactModal
          open={false}
          onOpenChange={mockOnOpenChange}
          onSuccess={mockOnSuccess}
          mode="simple"
        />
      );

      expect(mockFormHook.resetForm).toHaveBeenCalled();
      expect(mockWorkflowHook.resetWorkflow).toHaveBeenCalled();
    });
  });

  describe('Error Handling', () => {
    it('displays error when contact creation fails', async () => {
      mockWorkflowHook.createContact.mockResolvedValue({
        success: false,
        error: 'Creation failed'
      });

      render(
        <StreamlinedContactModal
          open={true}
          onOpenChange={mockOnOpenChange}
          onSuccess={mockOnSuccess}
          mode="simple"
        />
      );

      const submitButton = screen.getByText('Create Contact');
      fireEvent.click(submitButton);

      await waitFor(() => {
        expect(mockFormHook.updateFormField).toHaveBeenCalledWith('submit', 'Creation failed');
      });
    });
  });
});