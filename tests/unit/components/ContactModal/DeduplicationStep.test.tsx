import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { DeduplicationStep } from '../../../../src/renderer/src/components/ContactModal/steps/DeduplicationStep';

// Mock framer-motion
vi.mock('framer-motion', () => ({
  motion: {
    div: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  },
  AnimatePresence: ({ children }: any) => children,
}));

const mockApi = {
  invoke: vi.fn(),
};

(global as any).window = {
  api: mockApi,
};

describe('DeduplicationStep - UX Transitions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('No Duplicates Found - Transition Animation', () => {
    it('should show loading state while checking for duplicates', async () => {
      // Mock a delayed response
      mockApi.invoke.mockImplementation(() => 
        new Promise(resolve => 
          setTimeout(() => resolve({
            success: true,
            data: { hasDuplicates: false, confidence: 0, possibleDuplicates: [] }
          }), 100)
        )
      );

      render(
        <DeduplicationStep
          contactData={{ firstName: 'John', lastName: 'Doe' }}
          onNext={vi.fn()}
          onBack={vi.fn()}
        />
      );

      // Should show loading state
      expect(screen.getByText('Checking for duplicates...')).toBeInTheDocument();
      expect(screen.getByRole('progressbar')).toBeInTheDocument();
      
      // Should show spinning animation
      expect(screen.getByTestId('duplicate-check-spinner')).toBeInTheDocument();
    });

    it('should show success animation when no duplicates found', async () => {
      mockApi.invoke.mockResolvedValue({
        success: true,
        data: { hasDuplicates: false, confidence: 0, possibleDuplicates: [] }
      });

      const onNext = vi.fn();

      render(
        <DeduplicationStep
          contactData={{ firstName: 'John', lastName: 'Doe' }}
          onNext={onNext}
          onBack={vi.fn()}
        />
      );

      await waitFor(() => {
        // Should show success state with animation
        expect(screen.getByTestId('no-duplicates-success')).toBeInTheDocument();
        expect(screen.getByText('✓ No duplicates found')).toBeInTheDocument();
        expect(screen.getByText('Contact is unique')).toBeInTheDocument();
      });

      // Should auto-advance after animation
      await waitFor(() => {
        expect(onNext).toHaveBeenCalled();
      }, { timeout: 3000 });
    });

    it('should show transition animation with progress indicator', async () => {
      mockApi.invoke.mockResolvedValue({
        success: true,
        data: { hasDuplicates: false, confidence: 0, possibleDuplicates: [] }
      });

      render(
        <DeduplicationStep
          contactData={{ firstName: 'John', lastName: 'Doe' }}
          onNext={vi.fn()}
          onBack={vi.fn()}
        />
      );

      await waitFor(() => {
        // Should show transition with progress
        expect(screen.getByTestId('transition-progress')).toBeInTheDocument();
        expect(screen.getByText('Proceeding to company processing...')).toBeInTheDocument();
      });
    });
  });

  describe('Duplicates Found - Merge Screen', () => {
    it('should show merge interface when duplicates are detected', async () => {
      const duplicateContacts = [
        {
          id: 'contact-1',
          firstName: 'John',
          lastName: 'Doe', 
          email: 'john@example.com',
          company: 'Example Corp',
          confidence: 92
        },
        {
          id: 'contact-2',
          firstName: 'Johnny',
          lastName: 'Doe',
          email: 'j.doe@example.com', 
          company: 'Example Corp',
          confidence: 78
        }
      ];

      mockApi.invoke.mockResolvedValue({
        success: true,
        data: {
          hasDuplicates: true,
          confidence: 92,
          possibleDuplicates: duplicateContacts
        }
      });

      render(
        <DeduplicationStep
          contactData={{ firstName: 'John', lastName: 'Doe', email: 'john.doe@example.com' }}
          onNext={vi.fn()}
          onBack={vi.fn()}
        />
      );

      await waitFor(() => {
        // Should show merge interface
        expect(screen.getByText('Potential duplicates found')).toBeInTheDocument();
        expect(screen.getByText('92% match confidence')).toBeInTheDocument();
        
        // Should show duplicate contact cards
        expect(screen.getByText('john@example.com')).toBeInTheDocument();
        expect(screen.getByText('j.doe@example.com')).toBeInTheDocument();
        expect(screen.getByText('Example Corp')).toBeInTheDocument();
      });
    });

    it('should allow user to choose merge or create new', async () => {
      const duplicateContact = {
        id: 'contact-1',
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
        company: 'Example Corp',
        confidence: 88
      };

      mockApi.invoke.mockResolvedValue({
        success: true,
        data: {
          hasDuplicates: true,
          confidence: 88,
          possibleDuplicates: [duplicateContact]
        }
      });

      const onNext = vi.fn();

      render(
        <DeduplicationStep
          contactData={{ firstName: 'John', lastName: 'Doe' }}
          onNext={onNext}
          onBack={vi.fn()}
        />
      );

      await waitFor(() => {
        expect(screen.getByText('Merge with existing contact')).toBeInTheDocument();
        expect(screen.getByText('Create as new contact')).toBeInTheDocument();
      });

      // Test merge option
      fireEvent.click(screen.getByText('Merge with existing contact'));
      
      await waitFor(() => {
        expect(screen.getByTestId('merge-details-view')).toBeInTheDocument();
        expect(screen.getByText('Select data to keep')).toBeInTheDocument();
      });

      // Test create new option
      fireEvent.click(screen.getByText('Create as new contact'));
      
      await waitFor(() => {
        expect(onNext).toHaveBeenCalledWith({ 
          action: 'create_new',
          skipDuplicateCheck: true 
        });
      });
    });

    it('should show detailed merge interface with field comparison', async () => {
      const existingContact = {
        id: 'contact-1',
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@oldcompany.com',
        company: 'Old Company',
        jobTitle: 'Senior Developer',
        phone: '+1234567890'
      };

      const newContactData = {
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@newcompany.com',
        company: 'New Company',
        jobTitle: 'Lead Developer'
      };

      mockApi.invoke.mockResolvedValue({
        success: true,
        data: {
          hasDuplicates: true,
          confidence: 95,
          possibleDuplicates: [existingContact]
        }
      });

      render(
        <DeduplicationStep
          contactData={newContactData}
          onNext={vi.fn()}
          onBack={vi.fn()}
        />
      );

      await waitFor(() => {
        fireEvent.click(screen.getByText('Merge with existing contact'));
      });

      await waitFor(() => {
        // Should show field-by-field comparison
        expect(screen.getByText('Email Address')).toBeInTheDocument();
        expect(screen.getByText('john@oldcompany.com')).toBeInTheDocument();
        expect(screen.getByText('john@newcompany.com')).toBeInTheDocument();
        
        expect(screen.getByText('Company')).toBeInTheDocument();
        expect(screen.getByText('Old Company')).toBeInTheDocument();
        expect(screen.getByText('New Company')).toBeInTheDocument();
        
        expect(screen.getByText('Job Title')).toBeInTheDocument();
        expect(screen.getByText('Senior Developer')).toBeInTheDocument();
        expect(screen.getByText('Lead Developer')).toBeInTheDocument();
        
        // Should allow selecting preferred values
        expect(screen.getAllByRole('radio')).toHaveLength(6); // 3 fields × 2 options each
      });
    });

    it('should handle merge completion and proceed to next step', async () => {
      mockApi.invoke
        .mockResolvedValueOnce({ // Initial duplicate check
          success: true,
          data: {
            hasDuplicates: true,
            confidence: 90,
            possibleDuplicates: [{ id: 'contact-1', firstName: 'John', lastName: 'Doe' }]
          }
        })
        .mockResolvedValueOnce({ // Merge operation
          success: true,
          data: { id: 'contact-1', firstName: 'John', lastName: 'Doe' }
        });

      const onNext = vi.fn();

      render(
        <DeduplicationStep
          contactData={{ firstName: 'John', lastName: 'Doe' }}
          onNext={onNext}
          onBack={vi.fn()}
        />
      );

      await waitFor(() => {
        fireEvent.click(screen.getByText('Merge with existing contact'));
      });

      await waitFor(() => {
        fireEvent.click(screen.getByText('Complete Merge'));
      });

      await waitFor(() => {
        expect(onNext).toHaveBeenCalledWith({
          action: 'merged',
          contactId: 'contact-1',
          skipCompanyStep: true // If merged, skip company processing
        });
      });
    });
  });

  describe('Error States', () => {
    it('should handle duplicate check API errors gracefully', async () => {
      mockApi.invoke.mockRejectedValue(new Error('Network error'));

      const onNext = vi.fn();

      render(
        <DeduplicationStep
          contactData={{ firstName: 'John', lastName: 'Doe' }}
          onNext={onNext}
          onBack={vi.fn()}
        />
      );

      await waitFor(() => {
        expect(screen.getByText('Unable to check for duplicates')).toBeInTheDocument();
        expect(screen.getByText('Network error')).toBeInTheDocument();
        expect(screen.getByText('Skip duplicate check')).toBeInTheDocument();
        expect(screen.getByText('Retry')).toBeInTheDocument();
      });

      // Should allow skipping the check
      fireEvent.click(screen.getByText('Skip duplicate check'));
      
      await waitFor(() => {
        expect(onNext).toHaveBeenCalledWith({ skipDuplicateCheck: true });
      });
    });
  });
});