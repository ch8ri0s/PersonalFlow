/**
 * EmploymentEditModal Component Tests
 * Story 1.8: Record Employment History with Dates
 *
 * Tests for:
 * - AC #2: Edit existing works_at relationship dates and job title
 * - AC #3: Setting end_date automatically unchecks isCurrent
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EmploymentEditModal } from '../../../../src/renderer/src/components/Employment/EmploymentEditModal';
import type { EmploymentData } from '../../../../src/renderer/src/components/Employment/EmploymentHistoryCard';

// Mock IPC client
const mockContactClient = vi.hoisted(() => ({
  updateEmployment: vi.fn(),
}));

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  contactClient: mockContactClient,
}));

// Mock useToast hook
vi.mock('../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => ({
    success: vi.fn(),
    error: vi.fn(),
  }),
}));

// Mock logger
vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

// Setup mock defaults
beforeEach(() => {
  mockContactClient.updateEmployment.mockReset();
  mockContactClient.updateEmployment.mockResolvedValue({
    success: true,
    data: {},
  });
});

const mockT = (key: string) => {
  const translations: Record<string, string> = {
    'contacts.editEmployment': 'Edit Employment',
    'contacts.company': 'Company',
    'contacts.jobTitle': 'Job Title',
    'contacts.startDate': 'Start Date',
    'contacts.endDate': 'End Date',
    'contacts.currentlyWorking': 'Currently working here',
    'contacts.invalidDateRange': 'End date must be after start date',
    'contacts.employmentUpdated': 'Employment updated',
    'common.cancel': 'Cancel',
    'common.save': 'Save',
    'common.saving': 'Saving...',
  };
  return translations[key] || key;
};

const mockEmployment: EmploymentData = {
  relationId: 'rel-123',
  companyId: 'company-456',
  companyName: 'Acme Corp',
  position: 'Software Engineer',
  startDate: '2023-01-15T00:00:00.000Z',
  endDate: undefined,
  isCurrent: true,
};

const mockOnSuccess = vi.fn();
const mockOnOpenChange = vi.fn();

describe('EmploymentEditModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Rendering', () => {
    it('should render modal with company name (read-only)', () => {
      render(
        <EmploymentEditModal
          open={true}
          onOpenChange={mockOnOpenChange}
          employment={mockEmployment}
          contactId="contact-789"
          onSuccess={mockOnSuccess}
          t={mockT}
        />
      );

      expect(screen.getByText('Acme Corp')).toBeInTheDocument();
      expect(screen.getByText('Edit Employment')).toBeInTheDocument();
    });

    it('should pre-fill form with employment data', () => {
      render(
        <EmploymentEditModal
          open={true}
          onOpenChange={mockOnOpenChange}
          employment={mockEmployment}
          contactId="contact-789"
          onSuccess={mockOnSuccess}
          t={mockT}
        />
      );

      const jobTitleInput = screen.getByTestId('employment-edit-job-title');
      expect(jobTitleInput).toHaveValue('Software Engineer');

      const startDateInput = screen.getByTestId('employment-edit-start-date');
      expect(startDateInput).toHaveValue('2023-01-15');

      const isCurrentCheckbox = screen.getByTestId(
        'employment-edit-is-current'
      );
      expect(isCurrentCheckbox).toBeChecked();
    });

    it('should disable end date input when isCurrent is checked', () => {
      render(
        <EmploymentEditModal
          open={true}
          onOpenChange={mockOnOpenChange}
          employment={mockEmployment}
          contactId="contact-789"
          onSuccess={mockOnSuccess}
          t={mockT}
        />
      );

      const endDateInput = screen.getByTestId('employment-edit-end-date');
      expect(endDateInput).toBeDisabled();
    });
  });

  describe('AC #3: Auto-uncheck isCurrent when end_date is set', () => {
    it('should uncheck isCurrent when end date is entered', async () => {
      const user = userEvent.setup();

      render(
        <EmploymentEditModal
          open={true}
          onOpenChange={mockOnOpenChange}
          employment={mockEmployment}
          contactId="contact-789"
          onSuccess={mockOnSuccess}
          t={mockT}
        />
      );

      // First uncheck isCurrent to enable end date field
      const isCurrentCheckbox = screen.getByTestId(
        'employment-edit-is-current'
      );
      await user.click(isCurrentCheckbox);

      // Verify end date is now enabled
      const endDateInput = screen.getByTestId('employment-edit-end-date');
      expect(endDateInput).not.toBeDisabled();

      // Enter end date
      await user.type(endDateInput, '2024-12-31');

      // isCurrent should now be unchecked
      expect(isCurrentCheckbox).not.toBeChecked();
    });

    it('should clear end date when isCurrent is checked', async () => {
      const user = userEvent.setup();

      const employmentWithEndDate: EmploymentData = {
        ...mockEmployment,
        isCurrent: false,
        endDate: '2024-06-30T00:00:00.000Z',
      };

      render(
        <EmploymentEditModal
          open={true}
          onOpenChange={mockOnOpenChange}
          employment={employmentWithEndDate}
          contactId="contact-789"
          onSuccess={mockOnSuccess}
          t={mockT}
        />
      );

      // Verify end date is shown
      const endDateInput = screen.getByTestId('employment-edit-end-date');
      expect(endDateInput).toHaveValue('2024-06-30');

      // Check isCurrent
      const isCurrentCheckbox = screen.getByTestId(
        'employment-edit-is-current'
      );
      await user.click(isCurrentCheckbox);

      // End date should be cleared
      expect(endDateInput).toHaveValue('');
      expect(endDateInput).toBeDisabled();
    });
  });

  describe('Form submission', () => {
    it('should call updateEmployment with correct data on save', async () => {
      const user = userEvent.setup();

      render(
        <EmploymentEditModal
          open={true}
          onOpenChange={mockOnOpenChange}
          employment={mockEmployment}
          contactId="contact-789"
          onSuccess={mockOnSuccess}
          t={mockT}
        />
      );

      // Update job title
      const jobTitleInput = screen.getByTestId('employment-edit-job-title');
      await user.clear(jobTitleInput);
      await user.type(jobTitleInput, 'Senior Software Engineer');

      // Click save
      const saveButton = screen.getByTestId('employment-edit-save');
      await user.click(saveButton);

      await waitFor(() => {
        expect(mockContactClient.updateEmployment).toHaveBeenCalledWith({
          contactId: 'contact-789',
          relationId: 'rel-123',
          jobTitle: 'Senior Software Engineer',
          startDate: '2023-01-15',
          endDate: undefined,
          isCurrent: true,
        });
      });
    });

    it('should call onSuccess after successful save', async () => {
      const user = userEvent.setup();

      render(
        <EmploymentEditModal
          open={true}
          onOpenChange={mockOnOpenChange}
          employment={mockEmployment}
          contactId="contact-789"
          onSuccess={mockOnSuccess}
          t={mockT}
        />
      );

      const saveButton = screen.getByTestId('employment-edit-save');
      await user.click(saveButton);

      await waitFor(() => {
        expect(mockOnSuccess).toHaveBeenCalled();
      });
    });

    it('should show error when save fails', async () => {
      const user = userEvent.setup();
      mockContactClient.updateEmployment.mockResolvedValue({
        success: false,
        error: 'Network error',
      });

      render(
        <EmploymentEditModal
          open={true}
          onOpenChange={mockOnOpenChange}
          employment={mockEmployment}
          contactId="contact-789"
          onSuccess={mockOnSuccess}
          t={mockT}
        />
      );

      const saveButton = screen.getByTestId('employment-edit-save');
      await user.click(saveButton);

      await waitFor(() => {
        expect(screen.getByTestId('employment-edit-error')).toHaveTextContent(
          'Network error'
        );
      });
    });
  });

  describe('Date validation', () => {
    it('should show error when end date is before start date', async () => {
      const user = userEvent.setup();

      const employmentWithDates: EmploymentData = {
        ...mockEmployment,
        isCurrent: false,
        startDate: '2024-06-01T00:00:00.000Z',
        endDate: '2024-03-01T00:00:00.000Z', // Before start date
      };

      render(
        <EmploymentEditModal
          open={true}
          onOpenChange={mockOnOpenChange}
          employment={employmentWithDates}
          contactId="contact-789"
          onSuccess={mockOnSuccess}
          t={mockT}
        />
      );

      const saveButton = screen.getByTestId('employment-edit-save');
      await user.click(saveButton);

      await waitFor(() => {
        expect(screen.getByTestId('employment-edit-error')).toHaveTextContent(
          'End date must be after start date'
        );
      });

      // Should not call API
      expect(mockContactClient.updateEmployment).not.toHaveBeenCalled();
    });
  });

  describe('Cancel behavior', () => {
    it('should call onOpenChange(false) when cancel is clicked', async () => {
      const user = userEvent.setup();

      render(
        <EmploymentEditModal
          open={true}
          onOpenChange={mockOnOpenChange}
          employment={mockEmployment}
          contactId="contact-789"
          onSuccess={mockOnSuccess}
          t={mockT}
        />
      );

      const cancelButton = screen.getByText('Cancel');
      await user.click(cancelButton);

      expect(mockOnOpenChange).toHaveBeenCalledWith(false);
    });
  });
});
