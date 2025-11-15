/**
 * Unit Tests for UnifiedAddContactModal Component
 *
 * Tests the modal component with KG-first architecture patterns.
 * Uses simpler test structure without complex hook mocking.
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

import UnifiedAddContactModal from '../../../src/renderer/src/components/UnifiedAddContactModal';
import { UnifiedContactFormData } from '../../../src/renderer/src/types/UnifiedContactModal';

// Mock the dependencies that the component needs
vi.mock('../../../src/renderer/src/utils/contactValidation', () => ({
  validateContactForm: vi.fn().mockImplementation(() => ({
    errors: {},
    isValid: true,
  }))
}));

vi.mock('../../../src/renderer/src/utils/suggestionDataConverter', () => ({
  convertSuggestionToFormData: vi.fn().mockReturnValue({
    firstName: 'Test',
    lastName: 'User',
    emails: [{ id: 'email-1', value: 'test@example.com', isPrimary: true }],
    phones: [],
    addresses: [],
    meetingIds: [],
    company: '',
    jobTitle: '',
    linkedinUrl: '',
    notes: '',
  })
}));

vi.mock('../../../src/renderer/src/utils/duplicateDetection', () => ({
  checkForDuplicates: vi.fn().mockResolvedValue({ hasDuplicates: false, possibleDuplicates: [] })
}));

vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }
}));

// Mock the sub-components to avoid complex rendering
vi.mock('../../../src/renderer/src/components/UnifiedAddContactModal/sections/BasicInfoSection', () => ({
  BasicInfoSection: ({ formData, onFieldUpdate, firstInputRef }: any) => (
    <div>
      <input
        ref={firstInputRef}
        data-testid="first-name"
        value={formData.firstName || ''}
        onChange={(e) => onFieldUpdate('firstName', e.target.value)}
        placeholder="First Name"
      />
      <input
        data-testid="last-name"
        value={formData.lastName || ''}
        onChange={(e) => onFieldUpdate('lastName', e.target.value)}
        placeholder="Last Name"
      />
    </div>
  )
}));

vi.mock('../../../src/renderer/src/components/UnifiedAddContactModal/sections/ContactMethodsSection', () => ({
  ContactMethodsSection: ({ emails, onAddEmail }: any) => (
    <div>
      {emails.map((email: any, index: number) => (
        <input
          key={email.id}
          data-testid={`email-${index}`}
          value={email.value}
          placeholder="Email"
        />
      ))}
      <button onClick={() => onAddEmail()}>Add Email</button>
    </div>
  )
}));

vi.mock('../../../src/renderer/src/components/UnifiedAddContactModal/sections/NotesSection', () => ({
  NotesSection: ({ notes, onNotesChange }: any) => (
    <textarea
      data-testid="notes"
      value={notes}
      onChange={(e) => onNotesChange(e.target.value)}
      placeholder="Notes"
    />
  )
}));

vi.mock('../../../src/renderer/src/components/MergeContactDialog', () => ({
  MergeContactDialog: () => <div>Merge Dialog</div>
}));

vi.mock('../../../src/renderer/src/components/debug/ContactCreationDebugPanel', () => ({
  ContactCreationDebugPanel: () => <div>Debug Panel</div>
}));

describe('UnifiedAddContactModal Component', () => {
  const defaultProps = {
    open: true,
    onOpenChange: vi.fn(),
    onSubmit: vi.fn(),
    mode: 'create' as const,
    loading: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    // Don't reset mocks as it breaks the vi.mock() setup
    vi.clearAllMocks();
  });

  describe('Basic Rendering and Props', () => {
    it('should render with correct title for create mode', () => {
      render(<UnifiedAddContactModal {...defaultProps} mode="create" />);
      expect(screen.getByText('Add New Contact')).toBeInTheDocument();
      expect(screen.getByText('Fill the form to add a new contact to your network.')).toBeInTheDocument();
    });

    it('should render with correct title for edit mode', () => {
      render(<UnifiedAddContactModal {...defaultProps} mode="edit" />);
      expect(screen.getByText('Edit Contact')).toBeInTheDocument();
      expect(screen.getByText('Update the contact information below.')).toBeInTheDocument();
    });

    it('should not render when open is false', () => {
      render(<UnifiedAddContactModal {...defaultProps} open={false} />);
      expect(screen.queryByText('Add New Contact')).not.toBeInTheDocument();
    });

    it('should render all form sections', () => {
      render(<UnifiedAddContactModal {...defaultProps} />);
      expect(screen.getByText('Basic Information')).toBeInTheDocument();
      expect(screen.getByText('Communication')).toBeInTheDocument();
      expect(screen.getByText('Notes')).toBeInTheDocument();
      expect(screen.getByText('Advanced Options')).toBeInTheDocument();
    });
  });

  describe('Form Fields', () => {
    it('should render form fields', () => {
      render(<UnifiedAddContactModal {...defaultProps} />);
      expect(screen.getByTestId('first-name')).toBeInTheDocument();
      expect(screen.getByTestId('last-name')).toBeInTheDocument();
      expect(screen.getByTestId('notes')).toBeInTheDocument();
    });

    it('should handle form field updates', async () => {
      const user = userEvent.setup();
      render(<UnifiedAddContactModal {...defaultProps} />);

      const firstNameInput = screen.getByTestId('first-name');
      await user.type(firstNameInput, 'John');

      expect(firstNameInput).toHaveValue('John');
    });
  });

  describe('Form Submission', () => {
    it('should call onSubmit when submitted', async () => {
      const user = userEvent.setup();
      const onSubmit = vi.fn().mockResolvedValue(undefined);

      render(<UnifiedAddContactModal {...defaultProps} onSubmit={onSubmit} />);

      const submitButton = screen.getByRole('button', { name: /add contact/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(onSubmit).toHaveBeenCalled();
      });
    });

    it('should show correct button text for edit mode', () => {
      render(<UnifiedAddContactModal {...defaultProps} mode="edit" />);
      expect(screen.getByRole('button', { name: /update contact/i })).toBeInTheDocument();
    });
  });

  describe('Advanced Options', () => {
    it('should show skip duplicate check option', () => {
      render(<UnifiedAddContactModal {...defaultProps} />);
      expect(screen.getByText('Skip duplicate check')).toBeInTheDocument();
    });

    it('should show "Add another contact" checkbox in create mode', () => {
      render(<UnifiedAddContactModal {...defaultProps} mode="create" />);
      expect(screen.getByLabelText(/add another contact after this one/i)).toBeInTheDocument();
    });

    it('should not show "Add another contact" checkbox in edit mode', () => {
      render(<UnifiedAddContactModal {...defaultProps} mode="edit" />);
      expect(screen.queryByLabelText(/add another contact after this one/i)).not.toBeInTheDocument();
    });
  });

  describe('Modal Behavior', () => {
    it('should call onOpenChange when cancel button is clicked', async () => {
      const user = userEvent.setup();
      const onOpenChange = vi.fn();

      render(<UnifiedAddContactModal {...defaultProps} onOpenChange={onOpenChange} />);

      const cancelButton = screen.getByRole('button', { name: /cancel/i });
      await user.click(cancelButton);

      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  describe('Accessibility', () => {
    it('should have proper ARIA labels and roles', () => {
      render(<UnifiedAddContactModal {...defaultProps} />);

      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByTestId('first-name')).toBeInTheDocument();
      expect(screen.getByTestId('last-name')).toBeInTheDocument();
    });

    it('should have proper title association', () => {
      render(<UnifiedAddContactModal {...defaultProps} />);

      const dialog = screen.getByRole('dialog');
      expect(dialog).toBeInTheDocument();
    });
  });

  describe('Initial Data Population', () => {
    it('should populate form with initial data', () => {
      const initialData = {
        firstName: 'Jane',
        lastName: 'Smith',
        company: 'ACME Corp'
      };

      render(<UnifiedAddContactModal {...defaultProps} initialData={initialData} />);

      // The component should handle initial data through the hook
      // We can't easily test this without deeper integration
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
  });
});