/**
 * MergeFieldSelector Unit Tests
 *
 * Tests for the field-by-field merge selection component.
 *
 * @see /src/renderer/src/components/ContactModal/steps/DeduplicationStep/components/MergeFieldSelector.tsx
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MergeFieldSelector } from '../../../../src/renderer/src/components/ContactModal/steps/DeduplicationStep/components/MergeFieldSelector';
import type {
  ContactData,
  DuplicateContact,
  MergeSelections,
} from '../../../../src/renderer/src/components/ContactModal/steps/DeduplicationStep/types';

// Mock framer-motion to avoid animation issues in tests
vi.mock('framer-motion', () => ({
  motion: {
    div: ({
      children,
      ...props
    }: React.PropsWithChildren<Record<string, unknown>>) => (
      <div {...props}>{children}</div>
    ),
  },
}));

// Mock react-i18next
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const translations: Record<string, string> = {
        'contacts.chooseDataToKeep': 'Choose which data to keep',
        'contacts.selectFieldValues':
          'Select the field values you want to keep for the merged contact',
        'contacts.currentContact': 'Current Contact',
        'contacts.newData': 'New Data',
        'contacts.confirmMerge': 'Confirm Merge',
        'common.cancel': 'Cancel',
      };
      return translations[key] || key;
    },
  }),
}));

describe('MergeFieldSelector Component', () => {
  const defaultContactData: ContactData = {
    firstName: 'John',
    lastName: 'Doe',
    emails: [{ value: 'john.new@example.com', isPrimary: true }],
    phones: [{ value: '+1234567890', isPrimary: true }],
    company: 'New Corp',
    jobTitle: 'Senior Developer',
  };

  const defaultExistingContact: DuplicateContact = {
    id: 'existing-123',
    firstName: 'Jonathan',
    lastName: 'Doe',
    email: 'jonathan@example.com',
    phone: '+0987654321',
    company: 'Old Corp',
    jobTitle: 'Developer',
    confidence: 85,
    matchReason: 'email_match',
    analysisMethod: 'vector',
  };

  const defaultMergeSelections: MergeSelections = {
    firstName: 'new',
    lastName: 'new',
    company: 'new',
    jobTitle: 'new',
    phone: 'new',
  };

  let mockOnSelectionChange: ReturnType<typeof vi.fn>;
  let mockOnConfirm: ReturnType<typeof vi.fn>;
  let mockOnCancel: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockOnSelectionChange = vi.fn();
    mockOnConfirm = vi.fn();
    mockOnCancel = vi.fn();
  });

  const renderComponent = (props?: {
    contactData?: Partial<ContactData>;
    existingContact?: Partial<DuplicateContact>;
    mergeSelections?: Partial<MergeSelections>;
  }) => {
    return render(
      <MergeFieldSelector
        contactData={{ ...defaultContactData, ...props?.contactData }}
        existingContact={{
          ...defaultExistingContact,
          ...props?.existingContact,
        }}
        mergeSelections={{
          ...defaultMergeSelections,
          ...props?.mergeSelections,
        }}
        onSelectionChange={mockOnSelectionChange}
        onConfirm={mockOnConfirm}
        onCancel={mockOnCancel}
      />
    );
  };

  describe('Rendering', () => {
    it('should render merge details view with correct test id', () => {
      renderComponent();
      expect(screen.getByTestId('merge-details-view')).toBeInTheDocument();
    });

    it('should display header text', () => {
      renderComponent();
      expect(screen.getByText('Choose which data to keep')).toBeInTheDocument();
      expect(
        screen.getByText(
          'Select the field values you want to keep for the merged contact'
        )
      ).toBeInTheDocument();
    });

    it('should display confirm and cancel buttons', () => {
      renderComponent();
      expect(screen.getByTestId('confirm-merge-button')).toBeInTheDocument();
      expect(screen.getByTestId('cancel-merge-button')).toBeInTheDocument();
      expect(screen.getByText('Confirm Merge')).toBeInTheDocument();
      expect(screen.getByText('Cancel')).toBeInTheDocument();
    });
  });

  describe('Name Field Display', () => {
    it('should always display name field', () => {
      renderComponent();
      expect(screen.getByText('Name')).toBeInTheDocument();
    });

    it('should display existing contact full name', () => {
      renderComponent();
      expect(screen.getByText('Jonathan Doe')).toBeInTheDocument();
    });

    it('should display new contact full name', () => {
      renderComponent();
      expect(screen.getByText('John Doe')).toBeInTheDocument();
    });

    it('should handle missing first name with "Unknown"', () => {
      renderComponent({
        existingContact: { firstName: undefined, lastName: 'Smith' },
      });
      expect(screen.getByText('Unknown Smith')).toBeInTheDocument();
    });

    it('should handle missing last name with "Contact"', () => {
      renderComponent({
        existingContact: { firstName: 'Jane', lastName: undefined },
      });
      expect(screen.getByText('Jane Contact')).toBeInTheDocument();
    });
  });

  describe('Company Field Display', () => {
    it('should display company field when both have company', () => {
      renderComponent();
      expect(screen.getByText('Company')).toBeInTheDocument();
      expect(screen.getByText('Old Corp')).toBeInTheDocument();
      expect(screen.getByText('New Corp')).toBeInTheDocument();
    });

    it('should display company field when only existing has company', () => {
      renderComponent({
        contactData: { company: undefined },
      });
      expect(screen.getByText('Company')).toBeInTheDocument();
      expect(screen.getByText('Old Corp')).toBeInTheDocument();
    });

    it('should display company field when only new has company', () => {
      renderComponent({
        existingContact: { company: undefined },
      });
      expect(screen.getByText('Company')).toBeInTheDocument();
      expect(screen.getByText('New Corp')).toBeInTheDocument();
    });

    it('should not display company field when neither has company', () => {
      renderComponent({
        contactData: { company: undefined },
        existingContact: { company: undefined },
      });
      expect(screen.queryByText('Company')).not.toBeInTheDocument();
    });

    it('should handle company as object with name property', () => {
      renderComponent({
        contactData: { company: { name: 'Object Corp' } as unknown as string },
      });
      expect(screen.getByText('Object Corp')).toBeInTheDocument();
    });

    it('should use companyName fallback when company is undefined', () => {
      renderComponent({
        contactData: {
          company: undefined,
          companyName: 'Fallback Corp',
        } as ContactData,
      });
      expect(screen.getByText('Fallback Corp')).toBeInTheDocument();
    });
  });

  describe('Job Title Field Display', () => {
    it('should display job title field when both have job title', () => {
      renderComponent();
      expect(screen.getByText('Job Title')).toBeInTheDocument();
      expect(screen.getByText('Developer')).toBeInTheDocument();
      expect(screen.getByText('Senior Developer')).toBeInTheDocument();
    });

    it('should not display job title field when neither has job title', () => {
      renderComponent({
        contactData: { jobTitle: undefined },
        existingContact: { jobTitle: undefined },
      });
      expect(screen.queryByText('Job Title')).not.toBeInTheDocument();
    });
  });

  describe('Phone Field Display', () => {
    it('should display phone field when both have phone', () => {
      renderComponent();
      expect(screen.getByText('Phone')).toBeInTheDocument();
      expect(screen.getByText('+0987654321')).toBeInTheDocument();
      expect(screen.getByText('+1234567890')).toBeInTheDocument();
    });

    it('should not display phone field when neither has phone', () => {
      renderComponent({
        contactData: { phones: [] },
        existingContact: { phone: undefined },
      });
      expect(screen.queryByText('Phone')).not.toBeInTheDocument();
    });

    it('should handle empty phones array', () => {
      renderComponent({
        contactData: { phones: [] },
      });
      // Phone field should still show if existing has phone
      expect(screen.getByText('Phone')).toBeInTheDocument();
    });
  });

  describe('Selection State Display', () => {
    it('should show check icon for selected existing value', () => {
      renderComponent({
        mergeSelections: { firstName: 'existing', lastName: 'existing' },
      });
      // The existing name should have the check icon (aria-checked=true)
      const existingOption = screen.getByRole('radio', {
        name: /keep existing name/i,
      });
      expect(existingOption).toHaveAttribute('aria-checked', 'true');
    });

    it('should show check icon for selected new value', () => {
      renderComponent({
        mergeSelections: { firstName: 'new', lastName: 'new' },
      });
      const newOption = screen.getByRole('radio', { name: /keep new name/i });
      expect(newOption).toHaveAttribute('aria-checked', 'true');
    });

    it('should display em-dash for missing values', () => {
      renderComponent({
        existingContact: { phone: undefined },
      });
      // The em-dash (—) should be displayed for missing phone
      expect(screen.getByText('—')).toBeInTheDocument();
    });
  });

  describe('User Interactions - Selection Changes', () => {
    it('should call onSelectionChange when clicking existing name option', async () => {
      const user = userEvent.setup();
      renderComponent();

      const existingNameOption = screen.getByRole('radio', {
        name: /keep existing name/i,
      });
      await user.click(existingNameOption);

      // Name field updates both firstName and lastName
      expect(mockOnSelectionChange).toHaveBeenCalledWith(
        'firstName',
        'existing'
      );
      expect(mockOnSelectionChange).toHaveBeenCalledWith(
        'lastName',
        'existing'
      );
    });

    it('should call onSelectionChange when clicking new name option', async () => {
      const user = userEvent.setup();
      renderComponent({
        mergeSelections: { firstName: 'existing', lastName: 'existing' },
      });

      const newNameOption = screen.getByRole('radio', {
        name: /keep new name/i,
      });
      await user.click(newNameOption);

      expect(mockOnSelectionChange).toHaveBeenCalledWith('firstName', 'new');
      expect(mockOnSelectionChange).toHaveBeenCalledWith('lastName', 'new');
    });

    it('should call onSelectionChange when clicking existing company option', async () => {
      const user = userEvent.setup();
      renderComponent();

      const existingCompanyOption = screen.getByRole('radio', {
        name: /keep existing company/i,
      });
      await user.click(existingCompanyOption);

      expect(mockOnSelectionChange).toHaveBeenCalledWith('company', 'existing');
    });

    it('should call onSelectionChange when clicking new company option', async () => {
      const user = userEvent.setup();
      renderComponent({
        mergeSelections: { company: 'existing' },
      });

      const newCompanyOption = screen.getByRole('radio', {
        name: /keep new company/i,
      });
      await user.click(newCompanyOption);

      expect(mockOnSelectionChange).toHaveBeenCalledWith('company', 'new');
    });

    it('should call onSelectionChange when clicking job title option', async () => {
      const user = userEvent.setup();
      renderComponent();

      const existingJobTitleOption = screen.getByRole('radio', {
        name: /keep existing job title/i,
      });
      await user.click(existingJobTitleOption);

      expect(mockOnSelectionChange).toHaveBeenCalledWith(
        'jobTitle',
        'existing'
      );
    });

    it('should call onSelectionChange when clicking phone option', async () => {
      const user = userEvent.setup();
      renderComponent();

      const existingPhoneOption = screen.getByRole('radio', {
        name: /keep existing phone/i,
      });
      await user.click(existingPhoneOption);

      expect(mockOnSelectionChange).toHaveBeenCalledWith('phone', 'existing');
    });
  });

  describe('User Interactions - Confirm and Cancel', () => {
    it('should call onConfirm when clicking confirm button', async () => {
      const user = userEvent.setup();
      renderComponent();

      const confirmButton = screen.getByTestId('confirm-merge-button');
      await user.click(confirmButton);

      expect(mockOnConfirm).toHaveBeenCalledTimes(1);
    });

    it('should call onCancel when clicking cancel button', async () => {
      const user = userEvent.setup();
      renderComponent();

      const cancelButton = screen.getByTestId('cancel-merge-button');
      await user.click(cancelButton);

      expect(mockOnCancel).toHaveBeenCalledTimes(1);
    });
  });

  describe('Accessibility', () => {
    it('should have proper radiogroup role for each field', () => {
      renderComponent();
      const radiogroups = screen.getAllByRole('radiogroup');
      expect(radiogroups.length).toBeGreaterThanOrEqual(1);
    });

    it('should have proper radio role for options', () => {
      renderComponent();
      const radios = screen.getAllByRole('radio');
      expect(radios.length).toBeGreaterThanOrEqual(2);
    });

    it('should have aria-checked attribute on radio options', () => {
      renderComponent();
      const radios = screen.getAllByRole('radio');
      radios.forEach((radio) => {
        expect(radio).toHaveAttribute('aria-checked');
      });
    });

    it('should have descriptive aria-label on options', () => {
      renderComponent();
      expect(
        screen.getByRole('radio', { name: /keep existing name/i })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('radio', { name: /keep new name/i })
      ).toBeInTheDocument();
    });

    it('should have aria-labelledby linking radiogroup to label', () => {
      renderComponent();
      const radiogroups = screen.getAllByRole('radiogroup');
      radiogroups.forEach((group) => {
        expect(group).toHaveAttribute('aria-labelledby');
      });
    });
  });

  describe('Edge Cases', () => {
    it('should handle all fields missing except name', () => {
      renderComponent({
        contactData: {
          firstName: 'John',
          lastName: 'Doe',
          emails: [],
          phones: [],
          company: undefined,
          jobTitle: undefined,
        },
        existingContact: {
          id: 'test',
          firstName: 'Jane',
          lastName: 'Doe',
          company: undefined,
          jobTitle: undefined,
          phone: undefined,
          confidence: 90,
          matchReason: 'name_match',
          analysisMethod: 'fuzzy',
        },
      });

      expect(screen.getByText('Name')).toBeInTheDocument();
      expect(screen.queryByText('Company')).not.toBeInTheDocument();
      expect(screen.queryByText('Job Title')).not.toBeInTheDocument();
      expect(screen.queryByText('Phone')).not.toBeInTheDocument();
    });

    it('should handle very long field values with truncation', () => {
      const longCompanyName = 'A'.repeat(100);
      renderComponent({
        existingContact: { company: longCompanyName },
      });

      // The long name should be rendered (CSS handles truncation)
      expect(screen.getByText(longCompanyName)).toBeInTheDocument();
    });

    it('should handle special characters in field values', () => {
      renderComponent({
        existingContact: {
          company: "O'Reilly & Associates™",
          jobTitle: '<script>alert("xss")</script>',
        },
      });

      expect(screen.getByText("O'Reilly & Associates™")).toBeInTheDocument();
      // React escapes HTML, so the script tag should be displayed as text
      expect(
        screen.getByText('<script>alert("xss")</script>')
      ).toBeInTheDocument();
    });

    it('should handle unicode characters', () => {
      renderComponent({
        existingContact: {
          firstName: '日本語',
          lastName: 'テスト',
          company: 'Société Générale',
        },
      });

      expect(screen.getByText('日本語 テスト')).toBeInTheDocument();
      expect(screen.getByText('Société Générale')).toBeInTheDocument();
    });
  });

  describe('Labels and Translations', () => {
    it('should display "Current Contact" label for existing values', () => {
      renderComponent();
      expect(screen.getAllByText('Current Contact').length).toBeGreaterThan(0);
    });

    it('should display "New Data" label for new values', () => {
      renderComponent();
      expect(screen.getAllByText('New Data').length).toBeGreaterThan(0);
    });
  });
});
