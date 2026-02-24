import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import {
  StreamlinedMergeDialog,
  StreamlinedContactData,
  DuplicateContact,
} from '../../../src/renderer/src/components/contact/StreamlinedMergeDialog';

// Mock the logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  },
}));

// Mock UI components
vi.mock('../../../src/renderer/src/ui', () => ({
  Dialog: ({ children, open }: any) =>
    open ? <div data-testid="dialog">{children}</div> : null,
  DialogContent: ({ children, className }: any) => (
    <div data-testid="dialog-content" className={className}>
      {children}
    </div>
  ),
  DialogHeader: ({ children }: any) => (
    <div data-testid="dialog-header">{children}</div>
  ),
  DialogTitle: ({ children, className }: any) => (
    <div data-testid="dialog-title" className={className}>
      {children}
    </div>
  ),
  DialogDescription: ({ children, className }: any) => (
    <div data-testid="dialog-description" className={className}>
      {children}
    </div>
  ),
  Button: ({ children, onClick, disabled, className, variant }: any) => (
    <button
      onClick={onClick}
      disabled={disabled}
      className={className}
      data-variant={variant}
      aria-disabled={disabled}
    >
      {children}
    </button>
  ),
  RadioGroup: ({ children, value, onValueChange }: any) => (
    <div data-testid="radio-group" data-value={value} onChange={onValueChange}>
      {children}
    </div>
  ),
  RadioGroupItem: ({ value, checked, onClick, className }: any) => (
    <input
      type="radio"
      value={value}
      checked={checked}
      onChange={onClick}
      className={className}
      data-testid={`radio-${value}`}
    />
  ),
  Checkbox: ({ checked, onCheckedChange, id }: any) => (
    <input
      type="checkbox"
      id={id}
      checked={checked}
      onChange={(e) => onCheckedChange(e.target.checked)}
      data-testid={`checkbox-${id}`}
    />
  ),
}));

// Mock cn utility
vi.mock('../../../src/renderer/src/lib/utils', () => ({
  cn: (...classes: any[]) => classes.filter(Boolean).join(' '),
}));

describe('StreamlinedMergeDialog', () => {
  let mockOnOpenChange: ReturnType<typeof vi.fn>;
  let mockOnMergeComplete: ReturnType<typeof vi.fn>;
  let mockOnSkip: ReturnType<typeof vi.fn>;

  const mockDuplicate: DuplicateContact = {
    id: 'duplicate-1',
    name: 'John Doe',
    confidence: 95,
    first_name: 'John',
    last_name: 'Doe',
    email: 'john.doe@company.com',
    phone: '+1-555-1234',
    company: 'ACME Corp',
    job_title: 'Software Engineer',
  };

  const mockNewContactData: StreamlinedContactData = {
    firstName: 'John',
    lastName: 'Doe',
    emails: [{ value: 'john.d@newcompany.com', isPrimary: true }],
    phones: [{ value: '+1-555-5678', isPrimary: true }],
    company: 'New Company',
    jobTitle: 'Senior Developer',
  };

  beforeEach(() => {
    mockOnOpenChange = vi.fn();
    mockOnMergeComplete = vi.fn();
    mockOnSkip = vi.fn();
  });

  const renderComponent = (props: Partial<any> = {}) => {
    return render(
      <StreamlinedMergeDialog
        open={true}
        onOpenChange={mockOnOpenChange}
        duplicate={mockDuplicate}
        newContactData={mockNewContactData}
        onMergeComplete={mockOnMergeComplete}
        onSkip={mockOnSkip}
        {...props}
      />
    );
  };

  describe('Component Rendering', () => {
    it('should render with correct title and description', () => {
      renderComponent();

      expect(screen.getByTestId('dialog-title')).toHaveTextContent(
        'Merge Contacts'
      );
      expect(screen.getByTestId('dialog-description')).toHaveTextContent(
        'Step 2 of 2- Choose data from the listed fields to combine the records into a single master record.'
      );
    });

    it('should render table headers', () => {
      renderComponent();

      expect(screen.getByText('Field Names')).toBeInTheDocument();
      expect(screen.getByText('Primary')).toBeInTheDocument();
      expect(screen.getByText('Secondary')).toBeInTheDocument();
    });

    it('should render all three action buttons', () => {
      renderComponent();

      expect(screen.getByRole('button', { name: /BACK/i })).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /CREATE ANYWAY/i })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /MERGE/i })
      ).toBeInTheDocument();
    });

    it('should render the checkbox for filtering different fields', () => {
      renderComponent();

      expect(
        screen.getByTestId('checkbox-showDifferentOnly')
      ).toBeInTheDocument();
      expect(
        screen.getByText('See fields with different data (Hide Similar Fields)')
      ).toBeInTheDocument();
    });
  });

  describe('Field Display', () => {
    it('should display contact fields with proper values', () => {
      renderComponent();

      // Check for field labels
      expect(screen.getByText('Name')).toBeInTheDocument();
      expect(screen.getByText('Email ID')).toBeInTheDocument();
      expect(screen.getByText('Phone')).toBeInTheDocument();
      expect(screen.getByText('Experience')).toBeInTheDocument();
    });

    it('should show primary contact data', () => {
      renderComponent();

      // Primary contact should show duplicate data with "(Primary)" suffix
      expect(
        screen.getByText('john.doe@company.com (Primary)')
      ).toBeInTheDocument();
      expect(screen.getByText('+1-555-1234 (Primary)')).toBeInTheDocument();
    });

    it('should show secondary contact data', () => {
      renderComponent();

      // Secondary contact should show new contact data with "(Primary)" suffix
      expect(
        screen.getByText('john.d@newcompany.com (Primary)')
      ).toBeInTheDocument();
      expect(screen.getByText('+1-555-5678 (Primary)')).toBeInTheDocument();
    });

    it('should handle empty field values gracefully', () => {
      const emptyDuplicate: DuplicateContact = {
        id: 'empty-1',
        name: 'Empty Contact',
        confidence: 80,
        first_name: 'Empty',
        last_name: 'Contact',
      };

      renderComponent({ duplicate: emptyDuplicate });

      // Should show "No value" for empty fields - emails and phones would be empty for primary side
      // Experience field would also be empty since no company/jobTitle provided
      expect(screen.getAllByText('No value')).toHaveLength(3); // Email, Phone, Experience for primary side
    });
  });

  describe('Field Selection', () => {
    it('should default to primary selections', () => {
      renderComponent();

      // All radio buttons for primary should be checked by default
      const primaryRadios = screen.getAllByTestId(/radio-primary/);
      primaryRadios.forEach((radio) => {
        expect(radio).toBeChecked();
      });
    });

    it('should allow changing field selections', async () => {
      renderComponent();

      // Find and click a secondary radio button
      const secondaryEmailRadio = screen.getAllByTestId('radio-secondary')[0];
      fireEvent.click(secondaryEmailRadio);

      await waitFor(() => {
        expect(secondaryEmailRadio).toBeChecked();
      });
    });

    it('should toggle show different fields only', async () => {
      renderComponent();

      const checkbox = screen.getByTestId('checkbox-showDifferentOnly');

      // Initially should be unchecked (show all fields)
      expect(checkbox).not.toBeChecked();

      // Click to show only different fields
      fireEvent.click(checkbox);

      await waitFor(() => {
        expect(checkbox).toBeChecked();
      });
    });
  });

  describe('Action Buttons', () => {
    it('should call onOpenChange when BACK button is clicked', async () => {
      renderComponent();

      const backButton = screen.getByRole('button', { name: /BACK/i });
      fireEvent.click(backButton);

      await waitFor(() => {
        expect(mockOnOpenChange).toHaveBeenCalledWith(false);
      });
    });

    it('should call onSkip when CREATE ANYWAY button is clicked', async () => {
      renderComponent();

      const createAnywayButton = screen.getByRole('button', {
        name: /CREATE ANYWAY/i,
      });
      fireEvent.click(createAnywayButton);

      await waitFor(() => {
        expect(mockOnSkip).toHaveBeenCalled();
      });
    });

    it('should call onMergeComplete when MERGE button is clicked', async () => {
      renderComponent();

      const mergeButton = screen.getByRole('button', { name: /MERGE/i });
      fireEvent.click(mergeButton);

      await waitFor(() => {
        expect(mockOnMergeComplete).toHaveBeenCalled();
      });
    });

    it('should call merge complete and reset state', async () => {
      renderComponent();

      const mergeButton = screen.getByRole('button', { name: /MERGE/i });
      fireEvent.click(mergeButton);

      // Should call onMergeComplete
      await waitFor(() => {
        expect(mockOnMergeComplete).toHaveBeenCalled();
      });

      // Buttons should be enabled again after merge completes (component doesn't await onMergeComplete)
      expect(screen.getByRole('button', { name: /BACK/i })).not.toBeDisabled();
      expect(
        screen.getByRole('button', { name: /CREATE ANYWAY/i })
      ).not.toBeDisabled();
      expect(screen.getByRole('button', { name: /MERGE/i })).not.toBeDisabled();
    });

    it('should maintain merge button text after execution', async () => {
      renderComponent();

      const mergeButton = screen.getByRole('button', { name: /MERGE/i });
      fireEvent.click(mergeButton);

      // Should still show MERGE text after execution completes (component doesn't await onMergeComplete)
      await waitFor(() => {
        expect(mockOnMergeComplete).toHaveBeenCalled();
      });

      expect(
        screen.getByRole('button', { name: /MERGE/i })
      ).toBeInTheDocument();
    });
  });

  describe('Data Processing', () => {
    it('should merge data correctly based on field selections', async () => {
      renderComponent();

      // Select secondary email
      const secondaryEmailRadio = screen.getAllByTestId('radio-secondary')[1]; // Email field
      fireEvent.click(secondaryEmailRadio);

      // Click merge
      const mergeButton = screen.getByRole('button', { name: /MERGE/i });
      fireEvent.click(mergeButton);

      await waitFor(() => {
        expect(mockOnMergeComplete).toHaveBeenCalledWith(
          expect.objectContaining({
            firstName: mockNewContactData.firstName,
            lastName: mockNewContactData.lastName,
            emails: mockNewContactData.emails, // Should use secondary (new) emails
          })
        );
      });
    });

    it('should handle experience field merging correctly', async () => {
      renderComponent();

      // Select primary experience field
      const primaryExperienceRadio = screen
        .getAllByTestId('radio-primary')
        .find((radio) => radio.closest('[data-testid*="experience"]') !== null);

      if (primaryExperienceRadio) {
        fireEvent.click(primaryExperienceRadio);
      }

      const mergeButton = screen.getByRole('button', { name: /MERGE/i });
      fireEvent.click(mergeButton);

      await waitFor(() => {
        expect(mockOnMergeComplete).toHaveBeenCalledWith(
          expect.objectContaining({
            jobTitle: expect.any(String),
            company: expect.any(String),
          })
        );
      });
    });
  });

  describe('Dialog Behavior', () => {
    it('should not render when open is false', () => {
      renderComponent({ open: false });

      expect(screen.queryByTestId('dialog')).not.toBeInTheDocument();
    });

    it('should render when open is true', () => {
      renderComponent({ open: true });

      expect(screen.getByTestId('dialog')).toBeInTheDocument();
    });
  });

  describe('Error Handling', () => {
    it('should handle merge errors gracefully', async () => {
      // Mock console.error to prevent test noise
      const consoleSpy = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {});

      // Make onMergeComplete throw an error
      mockOnMergeComplete.mockImplementation(() => {
        throw new Error('Merge failed');
      });

      renderComponent();

      const mergeButton = screen.getByRole('button', { name: /MERGE/i });
      fireEvent.click(mergeButton);

      // Should not crash and should still show the dialog
      await waitFor(() => {
        expect(screen.getByTestId('dialog')).toBeInTheDocument();
      });

      consoleSpy.mockRestore();
    });
  });

  describe('Accessibility', () => {
    it('should have proper ARIA labels and roles', () => {
      renderComponent();

      // Check for dialog role
      expect(screen.getByTestId('dialog')).toBeInTheDocument();

      // Check for proper button roles
      expect(screen.getByRole('button', { name: /BACK/i })).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /CREATE ANYWAY/i })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /MERGE/i })
      ).toBeInTheDocument();

      // Check for proper checkbox
      expect(screen.getByRole('checkbox')).toBeInTheDocument();
    });

    it('should have proper form labels', () => {
      renderComponent();

      // Label should be associated with checkbox
      const label = screen.getByText(
        'See fields with different data (Hide Similar Fields)'
      );
      expect(label).toHaveAttribute('for', 'showDifferentOnly');
    });
  });
});
