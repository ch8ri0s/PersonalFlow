import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { ContactModal } from '../../../../src/renderer/src/components/ContactModal';

// Mock the window.api
const mockApi = {
  invoke: vi.fn(),
};

(global as any).window = {
  api: mockApi,
};

describe('ContactModal - Reusable Architecture', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
      expect(screen.getByText('Next: Check for Duplicates')).toBeInTheDocument();
    });

    it('should proceed through all workflow steps', async () => {
      mockApi.invoke
        .mockResolvedValueOnce({ // Dedup check
          success: true,
          data: { hasDuplicates: false, confidence: 0, possibleDuplicates: [] }
        })
        .mockResolvedValueOnce({ // Company extraction
          success: true,
          data: { id: 'company-1', name: 'Example Corp' }
        });

      render(
        <ContactModal
          mode="create"
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
        />
      );

      // Fill information
      fireEvent.change(screen.getByLabelText(/first name/i), {
        target: { value: 'John' }
      });
      fireEvent.change(screen.getByLabelText(/last name/i), {
        target: { value: 'Doe' }
      });
      
      // Proceed to dedup
      fireEvent.click(screen.getByText('Next: Check for Duplicates'));
      
      await waitFor(() => {
        expect(screen.getByText('Step 2 of 3')).toBeInTheDocument();
        expect(screen.getByText('Duplicate Check')).toBeInTheDocument();
      });

      // Proceed to company
      fireEvent.click(screen.getByText('Next: Company Processing'));
      
      await waitFor(() => {
        expect(screen.getByText('Step 3 of 3')).toBeInTheDocument();
        expect(screen.getByText('Company & Employment')).toBeInTheDocument();
      });
    });
  });

  describe('Update Mode - Information Only', () => {
    it('should show only information step for updating existing contact', async () => {
      const existingContact = {
        id: 'contact-1',
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ value: 'john@example.com', isPrimary: true }]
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

      // Should show only information editing (no steps)
      expect(screen.queryByText('Step')).not.toBeInTheDocument();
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

      fireEvent.click(screen.getByText('Save Changes'));

      await waitFor(() => {
        expect(onSubmit).toHaveBeenCalledWith(
          expect.objectContaining({
            id: 'contact-1',
            firstName: 'John',
            lastName: 'Doe'
          })
        );
      });

      // Should not call deduplication API
      expect(mockApi.invoke).not.toHaveBeenCalledWith(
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
      expect(screen.getByLabelText(/first name/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/last name/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/job title/i)).toBeInTheDocument();
      
      // Contact methods section
      expect(screen.getByText('Email Addresses')).toBeInTheDocument();
      expect(screen.getByText('Phone Numbers')).toBeInTheDocument();
      
      // Notes section
      expect(screen.getByLabelText(/notes/i)).toBeInTheDocument();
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

      // Test create mode validation
      fireEvent.click(screen.getByText('Next: Check for Duplicates'));
      
      await waitFor(() => {
        expect(screen.getByText(/first name is required/i)).toBeInTheDocument();
      });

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

      fireEvent.click(screen.getByText('Save Changes'));
      
      await waitFor(() => {
        expect(screen.getByText(/first name is required/i)).toBeInTheDocument();
      });
    });
  });

  describe('Workflow Navigation', () => {
    it('should allow going back to previous steps in create mode', async () => {
      mockApi.invoke.mockResolvedValue({
        success: true,
        data: { hasDuplicates: false, confidence: 0, possibleDuplicates: [] }
      });

      render(
        <ContactModal
          mode="create"
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
          initialData={{ firstName: 'John', lastName: 'Doe' }}
          initialStep={2}
        />
      );

      // Should be on step 2
      expect(screen.getByText('Step 2 of 3')).toBeInTheDocument();
      
      // Should have back button
      fireEvent.click(screen.getByText('Back'));
      
      await waitFor(() => {
        expect(screen.getByText('Step 1 of 3')).toBeInTheDocument();
        expect(screen.getByDisplayValue('John')).toBeInTheDocument();
      });
    });

    it('should preserve data when navigating between steps', async () => {
      mockApi.invoke.mockResolvedValue({
        success: true,
        data: { hasDuplicates: false, confidence: 0, possibleDuplicates: [] }
      });

      render(
        <ContactModal
          mode="create"
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
        />
      );

      // Fill data in step 1
      fireEvent.change(screen.getByLabelText(/first name/i), {
        target: { value: 'John' }
      });
      fireEvent.change(screen.getByLabelText(/job title/i), {
        target: { value: 'Developer' }
      });

      // Go to step 2
      fireEvent.click(screen.getByText('Next: Check for Duplicates'));
      
      // Go back to step 1
      await waitFor(() => {
        fireEvent.click(screen.getByText('Back'));
      });

      // Data should be preserved
      await waitFor(() => {
        expect(screen.getByDisplayValue('John')).toBeInTheDocument();
        expect(screen.getByDisplayValue('Developer')).toBeInTheDocument();
      });
    });
  });
});