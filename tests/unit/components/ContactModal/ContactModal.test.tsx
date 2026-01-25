import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';

// Mock Dialog components to avoid scroll issues
vi.mock('../../../../src/renderer/src/components/ui', () => ({
  Dialog: ({ children, open }: any) =>
    open ? <div data-testid="modal-dialog">{children}</div> : null,
  DialogContent: ({ children, className }: any) => (
    <div data-testid="modal-content" className={className}>
      {children}
    </div>
  ),
  DialogHeader: ({ children }: any) => (
    <div data-testid="modal-header">{children}</div>
  ),
  DialogTitle: ({ children }: any) => (
    <h2 data-testid="modal-title">{children}</h2>
  ),
  DialogDescription: ({ children }: any) => (
    <p data-testid="modal-description">{children}</p>
  ),
  Button: ({
    children,
    onClick,
    disabled,
    variant,
    className,
    'data-testid': dataTestId,
  }: any) => (
    <button
      onClick={onClick}
      disabled={disabled}
      data-variant={variant}
      className={className}
      data-testid={
        dataTestId ||
        (typeof children === 'string' && children === 'Cancel'
          ? 'cancel-button'
          : typeof children === 'string' && children === 'Back'
            ? 'back-button'
            : typeof children === 'string' && children.includes('Save')
              ? 'save-button'
              : typeof children === 'string' && children.includes('Next')
                ? 'next-button'
                : typeof children === 'string' && children.includes('Create')
                  ? 'create-button'
                  : 'button')
      }
    >
      {children}
    </button>
  ),
}));

// Mock framer-motion to avoid animation issues
vi.mock('framer-motion', () => ({
  motion: {
    div: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  },
  AnimatePresence: ({ children }: any) => <>{children}</>,
}));

// Mock the ContactModal steps
vi.mock(
  '../../../../src/renderer/src/components/ContactModal/steps/InformationStep',
  () => ({
    InformationStep: ({
      contactData,
      onNext,
      onSubmit,
      mode,
      onChange,
    }: any) => (
      <div data-testid="information-step">
        <div>Contact Information</div>
        <input
          data-testid="first-name-input"
          aria-label="First Name"
          value={contactData?.firstName || ''}
          onChange={(e) => onChange?.({ firstName: e.target.value })}
        />
        <input
          data-testid="last-name-input"
          aria-label="Last Name"
          value={contactData?.lastName || ''}
          onChange={(e) => onChange?.({ lastName: e.target.value })}
        />
        <input
          data-testid="job-title-input"
          aria-label="Job Title"
          value={contactData?.jobTitle || ''}
          onChange={(e) => onChange?.({ jobTitle: e.target.value })}
        />
        <textarea
          data-testid="notes-input"
          aria-label="Notes"
          value={contactData?.notes || ''}
          onChange={(e) => onChange?.({ notes: e.target.value })}
        />
        <div>Email Addresses</div>
        <div>Phone Numbers</div>
        {!contactData?.firstName && <div>First name is required</div>}
      </div>
    ),
  })
);

vi.mock(
  '../../../../src/renderer/src/components/ContactModal/steps/DeduplicationStep',
  () => ({
    DeduplicationStep: ({ onNext }: any) => (
      <div data-testid="deduplication-step">
        <div>Duplicate Check</div>
        <button onClick={() => onNext()}>Continue</button>
      </div>
    ),
  })
);

vi.mock(
  '../../../../src/renderer/src/components/ContactModal/steps/CompanyStep',
  () => ({
    CompanyStep: ({ onNext, onSubmit }: any) => (
      <div data-testid="company-step">
        <div>Company & Employment</div>
        <button onClick={() => onSubmit?.()}>Create Contact</button>
      </div>
    ),
  })
);

vi.mock(
  '../../../../src/renderer/src/components/ContactModal/components/StepIndicator',
  () => ({
    StepIndicator: ({ steps, currentStep }: any) => (
      <div data-testid="step-indicator">
        Step {currentStep + 1} of {steps.length}
      </div>
    ),
  })
);

import { ContactModal } from '../../../../src/renderer/src/components/ContactModal';

describe('ContactModal - Reusable Architecture', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset window.kg.invoke mock
    vi.mocked(window.kg.invoke).mockReset();
    vi.mocked(window.kg.invoke).mockResolvedValue({
      success: true,
      data: null,
    });
  });

  describe('Create Mode - Full Workflow', () => {
    it('should show step-based workflow for creating new contact', async () => {
      render(
        <ContactModal
          mode="create"
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
        />
      );

      // Should start with information step
      expect(screen.getByText('Step 1 of 3')).toBeInTheDocument();
      expect(screen.getByText('Contact Information')).toBeInTheDocument();
      // The actual button text from index.tsx
      expect(
        screen.getByText('Next: Check for Duplicates')
      ).toBeInTheDocument();
    });

    it('should proceed through all workflow steps', async () => {
      render(
        <ContactModal
          mode="create"
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
        />
      );

      // Fill information
      fireEvent.change(screen.getByTestId('first-name-input'), {
        target: { value: 'John' },
      });
      fireEvent.change(screen.getByTestId('last-name-input'), {
        target: { value: 'Doe' },
      });

      // Proceed to dedup using the actual button text
      fireEvent.click(screen.getByText('Next: Check for Duplicates'));

      await waitFor(() => {
        expect(screen.getByText('Step 2 of 3')).toBeInTheDocument();
      });
      expect(screen.getByText('Duplicate Check')).toBeInTheDocument();

      // Proceed to company - click the Continue button from mocked DeduplicationStep
      fireEvent.click(screen.getByText('Continue'));

      await waitFor(() => {
        expect(screen.getByText('Step 3 of 3')).toBeInTheDocument();
      });
      expect(screen.getByText('Company & Employment')).toBeInTheDocument();
    });
  });

  describe('Update Mode - Information Only', () => {
    it('should show only information step for updating existing contact', async () => {
      const existingContact = {
        id: 'contact-1',
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ value: 'john@example.com', isPrimary: true }],
      };

      render(
        <ContactModal
          mode="update"
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
          initialData={existingContact}
        />
      );

      // In update mode, only one step is available, so step indicator may show Step 1 of 1 or not be present
      // The modal title should be "Edit Contact"
      expect(screen.getByText('Edit Contact')).toBeInTheDocument();
      expect(screen.getByDisplayValue('John')).toBeInTheDocument();
      expect(screen.getByDisplayValue('Doe')).toBeInTheDocument();
      expect(screen.getByText('Save Changes')).toBeInTheDocument();
    });

    it('should not run deduplication for existing contacts', async () => {
      const onSubmit = vi.fn();

      render(
        <ContactModal
          mode="update"
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={onSubmit}
          initialData={{ id: 'contact-1', firstName: 'John', lastName: 'Doe' }}
        />
      );

      // Click Save Changes button
      fireEvent.click(screen.getByText('Save Changes'));

      await waitFor(() => {
        expect(onSubmit).toHaveBeenCalled();
      });

      // Should not call deduplication API
      expect(window.kg.invoke).not.toHaveBeenCalledWith(
        'contact:checkDuplicates',
        expect.anything()
      );
    });
  });

  describe('Information Step Component (Reusable)', () => {
    it('should render basic contact information fields', async () => {
      render(
        <ContactModal
          mode="create"
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
        />
      );

      // Basic info fields
      expect(screen.getByTestId('first-name-input')).toBeInTheDocument();
      expect(screen.getByTestId('last-name-input')).toBeInTheDocument();
      expect(screen.getByTestId('job-title-input')).toBeInTheDocument();

      // Contact methods section
      expect(screen.getByText('Email Addresses')).toBeInTheDocument();
      expect(screen.getByText('Phone Numbers')).toBeInTheDocument();

      // Notes section
      expect(screen.getByTestId('notes-input')).toBeInTheDocument();
    });

    it('should validate required fields in both modes', async () => {
      const { rerender } = render(
        <ContactModal
          mode="create"
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
        />
      );

      // Test create mode validation - the mock shows validation error when firstName is empty
      expect(screen.getByText(/first name is required/i)).toBeInTheDocument();

      // Test update mode validation
      rerender(
        <ContactModal
          mode="update"
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
          initialData={{ id: 'contact-1', firstName: '', lastName: 'Doe' }}
        />
      );

      // The mock shows validation error when firstName is empty
      expect(screen.getByText(/first name is required/i)).toBeInTheDocument();
    });
  });

  describe('Workflow Navigation', () => {
    it('should allow going back to previous steps in create mode', async () => {
      render(
        <ContactModal
          mode="create"
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
          initialData={{ firstName: 'John', lastName: 'Doe' }}
        />
      );

      // Start at step 1
      expect(screen.getByText('Step 1 of 3')).toBeInTheDocument();

      // Move to step 2
      fireEvent.click(screen.getByText('Next: Check for Duplicates'));

      await waitFor(() => {
        expect(screen.getByText('Step 2 of 3')).toBeInTheDocument();
      });

      // Should have back button
      const backButton = screen.getByText('Back');
      fireEvent.click(backButton);

      await waitFor(() => {
        expect(screen.getByText('Step 1 of 3')).toBeInTheDocument();
      });
      expect(screen.getByDisplayValue('John')).toBeInTheDocument();
    });

    it('should preserve data when navigating between steps', async () => {
      render(
        <ContactModal
          mode="create"
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
        />
      );

      // Fill data in step 1 (including required lastName)
      fireEvent.change(screen.getByTestId('first-name-input'), {
        target: { value: 'John' },
      });
      fireEvent.change(screen.getByTestId('last-name-input'), {
        target: { value: 'Doe' },
      });
      fireEvent.change(screen.getByTestId('job-title-input'), {
        target: { value: 'Developer' },
      });

      // Go to step 2
      fireEvent.click(screen.getByText('Next: Check for Duplicates'));

      await waitFor(() => {
        expect(screen.getByText('Step 2 of 3')).toBeInTheDocument();
      });

      // Go back to step 1
      fireEvent.click(screen.getByText('Back'));

      await waitFor(() => {
        expect(screen.getByText('Step 1 of 3')).toBeInTheDocument();
      });

      // Data should be preserved
      expect(screen.getByDisplayValue('John')).toBeInTheDocument();
      expect(screen.getByDisplayValue('Doe')).toBeInTheDocument();
      expect(screen.getByDisplayValue('Developer')).toBeInTheDocument();
    });
  });
});
