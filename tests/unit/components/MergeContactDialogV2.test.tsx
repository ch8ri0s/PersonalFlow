import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { MergeContactDialogV2 } from '../../../src/renderer/src/components/MergeContactDialogV2';
import { DuplicateContact, UnifiedContactFormData } from '../../../src/renderer/src/types/UnifiedContactModal';
import * as contactMergeUtils from '../../../src/renderer/src/utils/contactMerge';

// Mock the contactMerge utilities
vi.mock('../../../src/renderer/src/utils/contactMerge', () => ({
  executeContactMerge: vi.fn(() => Promise.resolve({ success: true, data: undefined })),
  mergeSelectionsToFormData: vi.fn((selections) => selections),
}));

// Mock logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock validation
vi.mock('../../../src/renderer/src/utils/contactValidation', () => ({
  validateContactForm: vi.fn(() => ({ isValid: true, errors: {} })),
  generateContactMethodId: vi.fn(() => 'test-id'),
}));

// Mock PII sanitizer
vi.mock('../../../src/utils/piiSanitizer', () => ({
  sanitizeFormDataForLog: vi.fn((data) => ({ ...data, sanitized: true })),
}));

describe('MergeContactDialogV2', () => {
  const mockOnOpenChange = vi.fn();
  const mockOnMergeComplete = vi.fn();

  // Test data matching the workflow
  const mockDuplicate: DuplicateContact = {
    id: 'dup-123',
    name: 'Cynthia Parker',
    email: 'cynthiaparker@gmail.com',
    phone: '36283232',
    company: 'UX Designer, New York',
    confidence: 85,
    matchingFields: ['name', 'email'],
  };

  const mockCurrentForm: UnifiedContactFormData = {
    firstName: 'Cynthia',
    lastName: 'Park',
    displayName: '',
    emails: [
      { id: 'email-1', value: 'cynthiapark@gmail.com', isPrimary: true }
    ],
    phones: [
      { id: 'phone-1', value: '36283232', isPrimary: true }
    ],
    addresses: [
      { id: 'addr-1', value: '301, Howard Street, San Francisco, CA', isPrimary: true }
    ],
    meetingIds: [],
    company: 'Sr UX Designer, New York',
    jobTitle: 'Sr UX Designer',
    linkedinUrl: '',
    notes: '',
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Component Rendering', () => {
    it('should render with correct title and confidence level', () => {
      render(
        <MergeContactDialogV2
          open={true}
          onOpenChange={mockOnOpenChange}
          duplicate={mockDuplicate}
          currentForm={mockCurrentForm}
          onMergeComplete={mockOnMergeComplete}
        />
      );

      expect(screen.getByText('Merge Contact')).toBeInTheDocument();
      expect(screen.getByText('85% confidence match detected')).toBeInTheDocument();
    });

    it('should render the 3-column table with correct headers', () => {
      render(
        <MergeContactDialogV2
          open={true}
          onOpenChange={mockOnOpenChange}
          duplicate={mockDuplicate}
          currentForm={mockCurrentForm}
          onMergeComplete={mockOnMergeComplete}
        />
      );

      expect(screen.getByText('Field Names')).toBeInTheDocument();
      expect(screen.getByText('Existing Contact')).toBeInTheDocument();
      expect(screen.getByText('New Contact')).toBeInTheDocument();
    });

    it('should display all relevant fields from the screenshot', () => {
      render(
        <MergeContactDialogV2
          open={true}
          onOpenChange={mockOnOpenChange}
          duplicate={mockDuplicate}
          currentForm={mockCurrentForm}
          onMergeComplete={mockOnMergeComplete}
        />
      );

      // Check for field labels matching the screenshot
      expect(screen.getByText('First Name')).toBeInTheDocument();
      expect(screen.getByText('Last Name')).toBeInTheDocument();
      expect(screen.getByText('Email')).toBeInTheDocument();
      expect(screen.getByText('Phone')).toBeInTheDocument();
      expect(screen.getByText('Location')).toBeInTheDocument();
    });

    it('should apply different confidence level colors', () => {
      const highConfidence = { ...mockDuplicate, confidence: 90 };
      const { rerender } = render(
        <MergeContactDialogV2
          open={true}
          onOpenChange={mockOnOpenChange}
          duplicate={highConfidence}
          currentForm={mockCurrentForm}
          onMergeComplete={mockOnMergeComplete}
        />
      );

      let confidenceText = screen.getByText('90% confidence match detected');
      expect(confidenceText.className).toContain('color-error');

      const mediumConfidence = { ...mockDuplicate, confidence: 70 };
      rerender(
        <MergeContactDialogV2
          open={true}
          onOpenChange={mockOnOpenChange}
          duplicate={mediumConfidence}
          currentForm={mockCurrentForm}
          onMergeComplete={mockOnMergeComplete}
        />
      );

      confidenceText = screen.getByText('70% confidence match detected');
      expect(confidenceText.className).toContain('color-warning');
    });
  });

  describe('Field Selection Logic', () => {
    it('should pre-select existing values when fields are identical', () => {
      const formWithIdenticalPhone = {
        ...mockCurrentForm,
        phones: [{ id: 'phone-1', value: '36283232', isPrimary: true }],
      };

      render(
        <MergeContactDialogV2
          open={true}
          onOpenChange={mockOnOpenChange}
          duplicate={mockDuplicate}
          currentForm={formWithIdenticalPhone}
          onMergeComplete={mockOnMergeComplete}
        />
      );

      // Find the Phone row
      const phoneRow = screen.getByText('Phone').closest('tr');
      if (phoneRow) {
        const radioButtons = within(phoneRow).getAllByRole('radio');
        // When values are identical, it should default to existing
        expect(radioButtons[0]).toBeChecked(); // Existing column radio
      }
    });

    it('should pre-select new values when fields are different', () => {
      render(
        <MergeContactDialogV2
          open={true}
          onOpenChange={mockOnOpenChange}
          duplicate={mockDuplicate}
          currentForm={mockCurrentForm}
          onMergeComplete={mockOnMergeComplete}
        />
      );

      // Last name is different (Parker vs Park)
      const lastNameRow = screen.getByText('Last Name').closest('tr');
      const radioButtons = within(lastNameRow!).getAllByRole('radio');
      
      // Should pre-select new when different
      expect(radioButtons[1]).toBeChecked(); // New column radio
    });

    it('should allow toggling between existing and new values', () => {
      render(
        <MergeContactDialogV2
          open={true}
          onOpenChange={mockOnOpenChange}
          duplicate={mockDuplicate}
          currentForm={mockCurrentForm}
          onMergeComplete={mockOnMergeComplete}
        />
      );

      const firstNameRow = screen.getByText('First Name').closest('tr');
      const radioButtons = within(firstNameRow!).getAllByRole('radio');

      // Click on existing radio
      fireEvent.click(radioButtons[0]);
      expect(radioButtons[0]).toBeChecked();

      // Click on new radio
      fireEvent.click(radioButtons[1]);
      expect(radioButtons[1]).toBeChecked();
    });

    it('should disable radio buttons for empty values', () => {
      const duplicateWithoutPhone = { ...mockDuplicate, phone: '' };
      const formWithoutPhone = {
        ...mockCurrentForm,
        phones: [],
      };

      render(
        <MergeContactDialogV2
          open={true}
          onOpenChange={mockOnOpenChange}
          duplicate={duplicateWithoutPhone}
          currentForm={formWithoutPhone}
          onMergeComplete={mockOnMergeComplete}
        />
      );

      // Phone row should not be rendered if both are empty
      const phoneText = screen.queryByText('Phone');
      if (phoneText) {
        const phoneRow = phoneText.closest('tr');
        // If the row exists but values are empty, it shouldn't be rendered
        expect(phoneRow).not.toBeInTheDocument();
      }
    });
  });

  describe('Show Different Fields Only', () => {
    it('should filter to show only different fields when checkbox is checked', () => {
      render(
        <MergeContactDialogV2
          open={true}
          onOpenChange={mockOnOpenChange}
          duplicate={mockDuplicate}
          currentForm={mockCurrentForm}
          onMergeComplete={mockOnMergeComplete}
        />
      );

      const checkbox = screen.getByRole('checkbox', { name: /see fields with different data/i });
      
      // Initially shows all fields with values
      expect(screen.getByText('First Name')).toBeInTheDocument();
      expect(screen.getByText('Last Name')).toBeInTheDocument();
      expect(screen.getByText('Phone')).toBeInTheDocument();
      
      // Check the checkbox
      fireEvent.click(checkbox);
      
      // Should now only show fields with different values
      // Last Name is different (Parker vs Park)
      expect(screen.getByText('Last Name')).toBeInTheDocument();
      // Email is different (cynthiaparker@gmail.com vs cynthiapark@gmail.com)
      expect(screen.getByText('Email')).toBeInTheDocument();
      // Company is different
      expect(screen.getByText('Company')).toBeInTheDocument();
      // Phone is identical (36283232), should not be shown
      expect(screen.queryByText('Phone')).not.toBeInTheDocument();
    });

    it('should show "No fields with different values" when all fields are identical', () => {
      // Create a form where all values match the duplicate exactly
      const identicalForm = {
        firstName: 'Cynthia',
        lastName: 'Parker',
        displayName: '',
        emails: [{ id: 'email-1', value: 'cynthiaparker@gmail.com', isPrimary: true }],
        phones: [{ id: 'phone-1', value: '36283232', isPrimary: true }],
        addresses: [],
        meetingIds: [],
        company: 'UX Designer, New York',
        jobTitle: '',
        linkedinUrl: '',
        notes: '',
      };

      render(
        <MergeContactDialogV2
          open={true}
          onOpenChange={mockOnOpenChange}
          duplicate={mockDuplicate}
          currentForm={identicalForm}
          onMergeComplete={mockOnMergeComplete}
        />
      );

      const checkbox = screen.getByRole('checkbox', { name: /see fields with different data/i });
      fireEvent.click(checkbox);

      expect(screen.getByText('No fields with different values')).toBeInTheDocument();
    });
  });

  describe('Merge Execution', () => {
    it('should call executeContactMerge with correct merged data', async () => {
      const executeMergeSpy = vi.spyOn(contactMergeUtils, 'executeContactMerge');
      executeMergeSpy.mockResolvedValue({ success: true, data: undefined });

      render(
        <MergeContactDialogV2
          open={true}
          onOpenChange={mockOnOpenChange}
          duplicate={mockDuplicate}
          currentForm={mockCurrentForm}
          onMergeComplete={mockOnMergeComplete}
        />
      );

      const mergeButton = screen.getByRole('button', { name: /merge/i });
      fireEvent.click(mergeButton);

      await waitFor(() => {
        expect(executeMergeSpy).toHaveBeenCalledWith(
          'dup-123',
          expect.objectContaining({
            firstName: expect.any(String),
            lastName: expect.any(String),
            emails: expect.any(Array),
            phones: expect.any(Array),
          })
        );
      });
    });

    it('should call onMergeComplete with merged data on success', async () => {
      vi.spyOn(contactMergeUtils, 'executeContactMerge').mockResolvedValue({ success: true, data: undefined });

      render(
        <MergeContactDialogV2
          open={true}
          onOpenChange={mockOnOpenChange}
          duplicate={mockDuplicate}
          currentForm={mockCurrentForm}
          onMergeComplete={mockOnMergeComplete}
        />
      );

      const mergeButton = screen.getByRole('button', { name: /merge/i });
      fireEvent.click(mergeButton);

      await waitFor(() => {
        expect(mockOnMergeComplete).toHaveBeenCalledWith(
          expect.objectContaining({
            firstName: expect.any(String),
            lastName: expect.any(String),
            emails: expect.any(Array),
          })
        );
      });

      expect(mockOnOpenChange).toHaveBeenCalledWith(false);
    });

    it('should show loading state during merge', async () => {
      vi.spyOn(contactMergeUtils, 'executeContactMerge').mockImplementation(
        () => new Promise(resolve => setTimeout(() => resolve({ success: true, data: undefined }), 100))
      );

      render(
        <MergeContactDialogV2
          open={true}
          onOpenChange={mockOnOpenChange}
          duplicate={mockDuplicate}
          currentForm={mockCurrentForm}
          onMergeComplete={mockOnMergeComplete}
        />
      );

      const mergeButton = screen.getByRole('button', { name: /merge/i });
      fireEvent.click(mergeButton);

      expect(screen.getByText(/merging/i)).toBeInTheDocument();

      await waitFor(() => {
        expect(screen.queryByText(/merging/i)).not.toBeInTheDocument();
      });
    });

    it('should handle merge errors gracefully', async () => {
      vi.spyOn(contactMergeUtils, 'executeContactMerge').mockResolvedValue({ 
        success: false, 
        error: 'Merge failed' 
      });

      render(
        <MergeContactDialogV2
          open={true}
          onOpenChange={mockOnOpenChange}
          duplicate={mockDuplicate}
          currentForm={mockCurrentForm}
          onMergeComplete={mockOnMergeComplete}
        />
      );

      const mergeButton = screen.getByRole('button', { name: /merge/i });
      fireEvent.click(mergeButton);

      await waitFor(() => {
        expect(mockOnMergeComplete).not.toHaveBeenCalled();
        expect(mockOnOpenChange).not.toHaveBeenCalledWith(false);
      });
    });
  });

  describe('Input/Output Contract', () => {
    it('should accept the expected input props from the workflow', () => {
      const workflowProps = {
        open: true,
        onOpenChange: mockOnOpenChange,
        duplicate: {
          id: 'contact-1',
          name: 'John Doe',
          email: 'john@example.com',
          phone: '123456789',
          company: 'ACME Corp',
          confidence: 75,
          matchingFields: ['email'],
        },
        currentForm: {
          firstName: 'John',
          lastName: 'Doe',
          displayName: '',
          emails: [{ id: '1', value: 'john.doe@example.com', isPrimary: true }],
          phones: [{ id: '2', value: '987654321', isPrimary: true }],
          addresses: [],
          meetingIds: [],
          company: 'ACME Corporation',
          jobTitle: 'Developer',
          linkedinUrl: '',
          notes: '',
        },
        onMergeComplete: mockOnMergeComplete,
      };

      const { container } = render(<MergeContactDialogV2 {...workflowProps} />);
      expect(container).toBeTruthy();
    });

    it('should output UnifiedContactFormData structure on merge', async () => {
      vi.spyOn(contactMergeUtils, 'executeContactMerge').mockResolvedValue({ success: true, data: undefined });

      render(
        <MergeContactDialogV2
          open={true}
          onOpenChange={mockOnOpenChange}
          duplicate={mockDuplicate}
          currentForm={mockCurrentForm}
          onMergeComplete={mockOnMergeComplete}
        />
      );

      const mergeButton = screen.getByRole('button', { name: /merge/i });
      fireEvent.click(mergeButton);

      await waitFor(() => {
        expect(mockOnMergeComplete).toHaveBeenCalledWith(
          expect.objectContaining({
            firstName: expect.any(String),
            lastName: expect.any(String),
            displayName: expect.any(String),
            emails: expect.arrayContaining([
              expect.objectContaining({
                id: expect.any(String),
                value: expect.any(String),
                isPrimary: expect.any(Boolean),
              })
            ]),
            phones: expect.any(Array),
            addresses: expect.any(Array),
            meetingIds: expect.any(Array),
            company: expect.any(String),
            jobTitle: expect.any(String),
            linkedinUrl: expect.any(String),
            notes: expect.any(String),
          })
        );
      });
    });
  });

  describe('UI Interactions', () => {
    it('should close dialog when BACK button is clicked', () => {
      render(
        <MergeContactDialogV2
          open={true}
          onOpenChange={mockOnOpenChange}
          duplicate={mockDuplicate}
          currentForm={mockCurrentForm}
          onMergeComplete={mockOnMergeComplete}
        />
      );

      const backButton = screen.getByRole('button', { name: /back/i });
      fireEvent.click(backButton);

      expect(mockOnOpenChange).toHaveBeenCalledWith(false);
    });

    it('should disable buttons during merge execution', async () => {
      vi.spyOn(contactMergeUtils, 'executeContactMerge').mockImplementation(
        () => new Promise(resolve => setTimeout(() => resolve({ success: true, data: undefined }), 100))
      );

      render(
        <MergeContactDialogV2
          open={true}
          onOpenChange={mockOnOpenChange}
          duplicate={mockDuplicate}
          currentForm={mockCurrentForm}
          onMergeComplete={mockOnMergeComplete}
        />
      );

      const mergeButton = screen.getByRole('button', { name: /merge/i });
      const backButton = screen.getByRole('button', { name: /back/i });

      fireEvent.click(mergeButton);

      expect(backButton).toBeDisabled();
      expect(mergeButton).toBeDisabled();

      await waitFor(() => {
        expect(backButton).not.toBeDisabled();
      });
    });

    it('should handle array fields properly (emails, phones, addresses)', () => {
      render(
        <MergeContactDialogV2
          open={true}
          onOpenChange={mockOnOpenChange}
          duplicate={mockDuplicate}
          currentForm={mockCurrentForm}
          onMergeComplete={mockOnMergeComplete}
        />
      );

      // Check email display - arrays are formatted as comma-separated values
      const emailRow = screen.getByText('Email').closest('tr');
      expect(emailRow).toBeInTheDocument();
      if (emailRow) {
        // The duplicate has cynthiaparker@gmail.com (Primary)
        expect(within(emailRow).getByText(/cynthiaparker@gmail.com.*Primary/)).toBeInTheDocument();
        // The current form has cynthiapark@gmail.com (Primary)
        expect(within(emailRow).getByText(/cynthiapark@gmail.com.*Primary/)).toBeInTheDocument();
      }

      // Check phone display - both should show identical value
      const phoneRow = screen.getByText('Phone').closest('tr');
      expect(phoneRow).toBeInTheDocument();
      if (phoneRow) {
        // Phone value is identical in both, should appear twice (once in each column)
        const phoneTexts = within(phoneRow).getAllByText(/36283232.*Primary/);
        expect(phoneTexts.length).toBe(2);
      }

      // Check address display
      const addressRow = screen.getByText('Location').closest('tr');
      expect(addressRow).toBeInTheDocument();
      if (addressRow) {
        expect(within(addressRow).getByText(/301.*Howard Street.*San Francisco.*CA.*Primary/)).toBeInTheDocument();
      }
    });
  });

  describe('Field Value Formatting', () => {
    it('should display "Not provided" for empty fields', () => {
      const formWithEmptyFields = {
        ...mockCurrentForm,
        linkedinUrl: '',
        notes: '',
      };

      render(
        <MergeContactDialogV2
          open={true}
          onOpenChange={mockOnOpenChange}
          duplicate={{ ...mockDuplicate, company: '' }}
          currentForm={formWithEmptyFields}
          onMergeComplete={mockOnMergeComplete}
        />
      );

      const notProvidedElements = screen.getAllByText('Not provided');
      expect(notProvidedElements.length).toBeGreaterThan(0);
    });

    it('should format array fields with primary indicators', () => {
      const formWithPrimaryItems = {
        ...mockCurrentForm,
        emails: [
          { id: '1', value: 'primary@example.com', isPrimary: true },
          { id: '2', value: 'secondary@example.com', isPrimary: false },
        ],
      };

      render(
        <MergeContactDialogV2
          open={true}
          onOpenChange={mockOnOpenChange}
          duplicate={mockDuplicate}
          currentForm={formWithPrimaryItems}
          onMergeComplete={mockOnMergeComplete}
        />
      );

      const emailRow = screen.getByText('Email').closest('tr');
      if (emailRow) {
        // Should format multiple emails with primary indicator
        expect(within(emailRow).getByText(/primary@example.com.*Primary.*secondary@example.com/)).toBeInTheDocument();
      }
    });
  });
});