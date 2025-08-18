import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { UnifiedAddContactModal } from '../../../../src/renderer/src/components/UnifiedAddContactModal';

// Mock the window.api
const mockApi = {
  invoke: vi.fn(),
};

(global as any).window = {
  api: mockApi,
};

describe('UnifiedAddContactModal - Workflow Steps', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Step 1: Information Collection', () => {
    it('should display information step as the initial step', async () => {
      render(
        <UnifiedAddContactModal
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
        />
      );

      // Should show step indicator
      expect(screen.getByText('Step 1 of 3')).toBeInTheDocument();
      expect(screen.getByText('Information')).toBeInTheDocument();
      
      // Should show basic info fields
      expect(screen.getByLabelText(/first name/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/last name/i)).toBeInTheDocument();
      
      // Should show "Next: Check for Duplicates" button
      expect(screen.getByText('Next: Check for Duplicates')).toBeInTheDocument();
    });

    it('should validate required fields before proceeding to dedup step', async () => {
      render(
        <UnifiedAddContactModal
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
        />
      );

      const nextButton = screen.getByText('Next: Check for Duplicates');
      fireEvent.click(nextButton);

      // Should show validation errors
      await waitFor(() => {
        expect(screen.getByText(/first name is required/i)).toBeInTheDocument();
      });

      // Should not proceed to next step
      expect(screen.getByText('Step 1 of 3')).toBeInTheDocument();
    });

    it('should proceed to dedup step when valid information is provided', async () => {
      render(
        <UnifiedAddContactModal
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
        />
      );

      // Fill required fields
      fireEvent.change(screen.getByLabelText(/first name/i), {
        target: { value: 'John' }
      });
      fireEvent.change(screen.getByLabelText(/last name/i), {
        target: { value: 'Doe' }
      });

      const nextButton = screen.getByText('Next: Check for Duplicates');
      fireEvent.click(nextButton);

      // Should proceed to step 2
      await waitFor(() => {
        expect(screen.getByText('Step 2 of 3')).toBeInTheDocument();
        expect(screen.getByText('Deduplication')).toBeInTheDocument();
      });
    });
  });

  describe('Step 2: Deduplication', () => {
    it('should show deduplication step when no duplicates found', async () => {
      mockApi.invoke.mockResolvedValue({
        success: true,
        data: {
          hasDuplicates: false,
          confidence: 0,
          possibleDuplicates: []
        }
      });

      render(
        <UnifiedAddContactModal
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
          initialStep={2}
          initialData={{ firstName: 'John', lastName: 'Doe' }}
        />
      );

      await waitFor(() => {
        expect(screen.getByText('Step 2 of 3')).toBeInTheDocument();
        expect(screen.getByText('No duplicates found')).toBeInTheDocument();
        expect(screen.getByText('Next: Company Processing')).toBeInTheDocument();
      });
    });

    it('should show potential duplicates when found', async () => {
      mockApi.invoke.mockResolvedValue({
        success: true,
        data: {
          hasDuplicates: true,
          confidence: 85,
          possibleDuplicates: [
            { id: '1', firstName: 'John', lastName: 'Doe', email: 'john@example.com' }
          ]
        }
      });

      render(
        <UnifiedAddContactModal
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
          initialStep={2}
          initialData={{ firstName: 'John', lastName: 'Doe' }}
        />
      );

      await waitFor(() => {
        expect(screen.getByText('Potential duplicates found')).toBeInTheDocument();
        expect(screen.getByText('john@example.com')).toBeInTheDocument();
        expect(screen.getByText('Merge with existing')).toBeInTheDocument();
        expect(screen.getByText('Create as new contact')).toBeInTheDocument();
      });
    });
  });

  describe('Step 3: Company Processing', () => {
    it('should show company step with extracted company from email', async () => {
      mockApi.invoke.mockResolvedValue({
        success: true,
        data: {
          id: 'company-1',
          name: 'Example Corp',
          domain: 'example.com'
        }
      });

      render(
        <UnifiedAddContactModal
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
          initialStep={3}
          initialData={{ 
            firstName: 'John', 
            lastName: 'Doe',
            emails: [{ value: 'john@example.com', isPrimary: true }]
          }}
        />
      );

      await waitFor(() => {
        expect(screen.getByText('Step 3 of 3')).toBeInTheDocument();
        expect(screen.getByText('Company')).toBeInTheDocument();
        expect(screen.getByText('Example Corp')).toBeInTheDocument();
        expect(screen.getByLabelText(/current position/i)).toBeInTheDocument();
        expect(screen.getByText('Create Contact')).toBeInTheDocument();
      });
    });

    it('should allow manual company creation when no company found', async () => {
      mockApi.invoke.mockResolvedValue({
        success: true,
        data: null
      });

      render(
        <UnifiedAddContactModal
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
          initialStep={3}
          initialData={{ 
            firstName: 'John', 
            lastName: 'Doe',
            emails: [{ value: 'john@personal.email', isPrimary: true }]
          }}
        />
      );

      await waitFor(() => {
        expect(screen.getByText('No company found')).toBeInTheDocument();
        expect(screen.getByText('Add Company')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('Add Company'));
      
      expect(screen.getByLabelText(/company name/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/industry/i)).toBeInTheDocument();
    });
  });

  describe('Complete Workflow', () => {
    it('should create contact with relationships when workflow is completed', async () => {
      const onSubmit = vi.fn();
      mockApi.invoke.mockResolvedValue({ success: true, data: { id: 'contact-1' } });

      render(
        <UnifiedAddContactModal
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={onSubmit}
          initialStep={3}
          initialData={{ 
            firstName: 'John', 
            lastName: 'Doe',
            emails: [{ value: 'john@example.com', isPrimary: true }],
            companyId: 'company-1',
            currentPosition: 'Developer'
          }}
        />
      );

      const createButton = screen.getByText('Create Contact');
      fireEvent.click(createButton);

      await waitFor(() => {
        expect(onSubmit).toHaveBeenCalledWith(
          expect.objectContaining({
            firstName: 'John',
            lastName: 'Doe',
            companyId: 'company-1',
            employment: expect.objectContaining({
              role: 'Developer',
              is_primary: true
            })
          })
        );
      });
    });
  });
});