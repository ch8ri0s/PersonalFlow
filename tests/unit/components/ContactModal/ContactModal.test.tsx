import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';

// Mock the FormVariant and its dependencies
vi.mock(
  '../../../../src/renderer/src/components/ContactModal/variants/FormVariant',
  () => ({
    FormVariant: ({
      mode,
      displayMode,
      initialData,
      contactId,
      onSubmit,
      onCancel,
      isSubmitting,
    }: any) => (
      <div data-testid="form-variant">
        <div data-testid="form-mode">{mode}</div>
        <div data-testid="form-display-mode">{displayMode}</div>
        {contactId && <div data-testid="form-contact-id">{contactId}</div>}
        <div data-testid="form-first-name">{initialData?.firstName || ''}</div>
        <div data-testid="form-last-name">{initialData?.lastName || ''}</div>
        <div data-testid="form-initial-data">
          {JSON.stringify({
            emails: initialData?.emails ?? [],
            phones: initialData?.phones ?? [],
          })}
        </div>
        <button
          data-testid="form-submit"
          disabled={isSubmitting}
          onClick={() =>
            onSubmit(
              {
                firstName: initialData?.firstName || 'John',
                lastName: initialData?.lastName || 'Doe',
                emails: [],
                phones: [],
              },
              {
                skipDuplicateCheck: false,
                skipCompanyExtraction: false,
                backgroundMode: false,
              }
            )
          }
        >
          {isSubmitting
            ? 'Saving...'
            : mode === 'update'
              ? 'Update Contact'
              : 'Create Contact'}
        </button>
        <button data-testid="form-cancel" onClick={onCancel}>
          Cancel
        </button>
      </div>
    ),
    default: undefined,
  })
);

// Mock Dialog components
vi.mock('../../../../src/renderer/src/components/ui', () => ({
  Dialog: ({ children, open }: any) =>
    open ? <div data-testid="modal-dialog">{children}</div> : null,
  DialogContent: ({ children, className }: any) => (
    <div data-testid="modal-content" className={className}>
      {children}
    </div>
  ),
}));

import { ContactModal } from '../../../../src/renderer/src/components/ContactModal';

describe('ContactModal - Unified FormVariant Architecture', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Create Mode', () => {
    it('should render FormVariant in create mode', () => {
      render(
        <ContactModal
          mode="create"
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
        />
      );

      expect(screen.getByTestId('form-variant')).toBeInTheDocument();
      expect(screen.getByTestId('form-mode')).toHaveTextContent('create');
      expect(screen.getByText('Create Contact')).toBeInTheDocument();
    });

    it('should use max-w-2xl dialog size', () => {
      render(
        <ContactModal
          mode="create"
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
        />
      );

      const content = screen.getByTestId('modal-content');
      expect(content.className).toContain('max-w-2xl');
    });

    it('should call onSubmit with ContactSubmissionData for single-param callback', async () => {
      const onSubmit = vi.fn();

      render(
        <ContactModal
          mode="create"
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={onSubmit}
        />
      );

      fireEvent.click(screen.getByTestId('form-submit'));

      await waitFor(() => {
        expect(onSubmit).toHaveBeenCalledTimes(1);
      });

      // Single-param callback receives ContactSubmissionData
      const call = onSubmit.mock.calls[0][0];
      expect(call).toHaveProperty('streamlinedData');
      expect(call).toHaveProperty('workflowOptions');
      expect(call.streamlinedData).toHaveProperty('first_name');
      expect(call.streamlinedData).toHaveProperty('last_name');
    });

    it('should pass initial data to FormVariant', () => {
      render(
        <ContactModal
          mode="create"
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
          initialData={{ firstName: 'Jane', lastName: 'Smith' }}
        />
      );

      expect(screen.getByTestId('form-first-name')).toHaveTextContent('Jane');
      expect(screen.getByTestId('form-last-name')).toHaveTextContent('Smith');
    });
  });

  describe('Update Mode', () => {
    it('should render FormVariant in update mode with contactId', () => {
      render(
        <ContactModal
          mode="update"
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
          contactId="contact-123"
          displayMode="simple"
          initialData={{ firstName: 'John', lastName: 'Doe' }}
        />
      );

      expect(screen.getByTestId('form-variant')).toBeInTheDocument();
      expect(screen.getByTestId('form-mode')).toHaveTextContent('update');
      expect(screen.getByTestId('form-contact-id')).toHaveTextContent(
        'contact-123'
      );
      expect(screen.getByText('Update Contact')).toBeInTheDocument();
    });

    // Regression for the duplicate-on-save bug: convertEmails/convertPhones
    // were stripping `id` when projecting ContactFormData onto
    // StreamlinedContactData. Without `id`, computeEmailDiff classifies
    // every existing row as new and sends add_emails for all of them —
    // doubling the contact's email/phone count on every Update click.
    it('preserves id on emails and phones when converting initialData', () => {
      render(
        <ContactModal
          mode="update"
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
          contactId="contact-123"
          displayMode="simple"
          initialData={{
            firstName: 'John',
            lastName: 'Doe',
            emails: [
              {
                id: 'email-uuid-1',
                value: 'john@example.com',
                type: 'work',
                isPrimary: true,
              },
              {
                id: 'email-uuid-2',
                value: 'john.personal@example.com',
                type: 'personal',
                isPrimary: false,
              },
            ],
            phones: [
              {
                id: 'phone-uuid-1',
                value: '+15550001',
                type: 'mobile',
                isPrimary: true,
              },
            ],
          }}
        />
      );

      const parsed = JSON.parse(
        screen.getByTestId('form-initial-data').textContent || '{}'
      );
      expect(parsed.emails).toHaveLength(2);
      expect(parsed.emails[0].id).toBe('email-uuid-1');
      expect(parsed.emails[1].id).toBe('email-uuid-2');
      expect(parsed.phones).toHaveLength(1);
      expect(parsed.phones[0].id).toBe('phone-uuid-1');
    });
  });

  describe('Modal behavior', () => {
    it('should not render when closed', () => {
      render(
        <ContactModal
          mode="create"
          open={false}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
        />
      );

      expect(screen.queryByTestId('modal-dialog')).not.toBeInTheDocument();
    });

    it('should call onOpenChange(false) when cancel is clicked', () => {
      const onOpenChange = vi.fn();

      render(
        <ContactModal
          mode="create"
          open={true}
          onOpenChange={onOpenChange}
          onSubmit={vi.fn()}
        />
      );

      fireEvent.click(screen.getByTestId('form-cancel'));
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('should ignore deprecated variant and initialStep props', () => {
      render(
        <ContactModal
          mode="create"
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
          variant="wizard"
          initialStep={2}
        />
      );

      // Should still render FormVariant regardless of variant prop
      expect(screen.getByTestId('form-variant')).toBeInTheDocument();
      expect(screen.getByTestId('form-mode')).toHaveTextContent('create');
    });
  });
});
