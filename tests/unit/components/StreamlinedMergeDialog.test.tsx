import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { StreamlinedMergeDialog } from '../../../src/renderer/src/components/contact/StreamlinedMergeDialog';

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

interface DatabaseContact {
  id: string;
  name: string;
  confidence: number;
  first_name?: string;
  last_name?: string;
  job_title?: string;
  company?: string;
  notes?: string;
  email?: string;
  phone?: string;
  linkedin?: string;
  emails?: Array<{ email: string; is_primary?: boolean }>;
  phones?: Array<{ phone: string; is_primary?: boolean; type?: string }>;
}

interface StreamlinedContactData {
  firstName: string;
  lastName: string;
  emails?: Array<{ value: string; isPrimary: boolean; type?: string }>;
  phones?: Array<{ value: string; isPrimary: boolean; type?: string }>;
  company?: string;
  companyName?: string;
  jobTitle?: string;
  notes?: string;
  linkedInUrl?: string;
}

describe('StreamlinedMergeDialog', () => {
  let mockOnOpenChange: ReturnType<typeof vi.fn>;
  let mockOnMergeComplete: ReturnType<typeof vi.fn>;
  let mockOnSkip: ReturnType<typeof vi.fn>;

  const mockDuplicate: DatabaseContact = {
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
        'Step 2 of 2 - Choose data from the listed fields to combine the records into a single master record.'
      );
    });

    it('should render table headers', () => {
      renderComponent();

      expect(screen.getByText('Field')).toBeInTheDocument();
      expect(screen.getByText('Existing Contact')).toBeInTheDocument();
      expect(screen.getByText('New Contact')).toBeInTheDocument();
    });

    it('should render all three action buttons', () => {
      renderComponent();

      expect(screen.getByRole('button', { name: /back/i })).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /create anyway/i })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /merge/i })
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

      // Primary contact should show duplicate data with "(primary)" suffix
      expect(
        screen.getByText('john.doe@company.com (primary)')
      ).toBeInTheDocument();
      expect(screen.getByText('+1-555-1234 (primary)')).toBeInTheDocument();
    });

    it('should show secondary contact data', () => {
      renderComponent();

      // Secondary contact should show new contact data with "(primary)" suffix
      expect(
        screen.getByText('john.d@newcompany.com (primary)')
      ).toBeInTheDocument();
      expect(screen.getByText('+1-555-5678 (primary)')).toBeInTheDocument();
    });

    it('should handle empty field values gracefully', () => {
      const emptyDuplicate: DatabaseContact = {
        id: 'empty-1',
        name: 'Empty Contact',
        confidence: 80,
        first_name: 'Empty',
        last_name: 'Contact',
      };

      renderComponent({ duplicate: emptyDuplicate });

      // Should show "(empty)" for empty fields - emails and phones would be empty for primary side
      // Experience field would also be empty since no company/jobTitle provided
      expect(screen.getAllByText('(empty)')).toHaveLength(3); // Email, Phone, Experience for primary side
    });
  });

  describe('Field Selection', () => {
    it('should default to primary selections', () => {
      renderComponent();

      // All radio buttons for existing contact (left/primary) should be checked by default
      const radioGroups = screen.getAllByRole('radiogroup');
      radioGroups.forEach((group) => {
        const radios = group.querySelectorAll('input[type="radio"]');
        // First radio in each row is the primary/existing contact radio
        if (radios.length >= 2) {
          expect(radios[0]).toBeChecked();
        }
      });
    });

    it('should allow changing field selections', async () => {
      renderComponent();

      // Find the second radio (new contact) in the first radiogroup row
      const radioGroups = screen.getAllByRole('radiogroup');
      const secondaryRadio = radioGroups[0].querySelectorAll(
        'input[type="radio"]'
      )[1];
      fireEvent.click(secondaryRadio);

      await waitFor(() => {
        expect(secondaryRadio).toBeChecked();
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
    it('should call onOpenChange when Back button is clicked', async () => {
      renderComponent();

      const backButton = screen.getByRole('button', { name: /back/i });
      fireEvent.click(backButton);

      await waitFor(() => {
        expect(mockOnOpenChange).toHaveBeenCalledWith(false);
      });
    });

    it('should call onSkip when Create Anyway button is clicked', async () => {
      renderComponent();

      const createAnywayButton = screen.getByRole('button', {
        name: /create anyway/i,
      });
      fireEvent.click(createAnywayButton);

      await waitFor(() => {
        expect(mockOnSkip).toHaveBeenCalled();
      });
    });

    it('should call onMergeComplete when Merge button is clicked', async () => {
      renderComponent();

      const mergeButton = screen.getByRole('button', { name: /merge/i });
      fireEvent.click(mergeButton);

      await waitFor(() => {
        expect(mockOnMergeComplete).toHaveBeenCalled();
      });
    });

    it('should call merge complete and reset state', async () => {
      renderComponent();

      const mergeButton = screen.getByRole('button', { name: /merge/i });
      fireEvent.click(mergeButton);

      // Should call onMergeComplete
      await waitFor(() => {
        expect(mockOnMergeComplete).toHaveBeenCalled();
      });

      // Buttons should be enabled again after merge completes (component doesn't await onMergeComplete)
      expect(screen.getByRole('button', { name: /back/i })).not.toBeDisabled();
      expect(
        screen.getByRole('button', { name: /create anyway/i })
      ).not.toBeDisabled();
      expect(screen.getByRole('button', { name: /merge/i })).not.toBeDisabled();
    });

    it('should maintain merge button text after execution', async () => {
      renderComponent();

      const mergeButton = screen.getByRole('button', { name: /merge/i });
      fireEvent.click(mergeButton);

      // Should still show Merge text after execution completes (component doesn't await onMergeComplete)
      await waitFor(() => {
        expect(mockOnMergeComplete).toHaveBeenCalled();
      });

      expect(
        screen.getByRole('button', { name: /merge/i })
      ).toBeInTheDocument();
    });
  });

  describe('Data Processing', () => {
    it('should merge data correctly based on field selections', async () => {
      renderComponent();

      // Find the email row's secondary (new contact) radio and click it
      const radioGroups = screen.getAllByRole('radiogroup');
      // radioGroups[1] is the Email ID row (0=Name, 1=Email, 2=Phone, 3=Experience)
      const secondaryEmailRadio = radioGroups[1].querySelectorAll(
        'input[type="radio"]'
      )[1];
      fireEvent.click(secondaryEmailRadio);

      // Click merge
      const mergeButton = screen.getByRole('button', { name: /merge/i });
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

      // Experience is the 4th radiogroup (index 3)
      // By default, primary is selected; just click merge
      const mergeButton = screen.getByRole('button', { name: /merge/i });
      fireEvent.click(mergeButton);

      await waitFor(() => {
        expect(mockOnMergeComplete).toHaveBeenCalledWith(
          expect.objectContaining({
            jobTitle: expect.any(String),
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

      const mergeButton = screen.getByRole('button', { name: /merge/i });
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

      // Check for dialog
      expect(screen.getByTestId('dialog')).toBeInTheDocument();

      // Check for proper button roles
      expect(screen.getByRole('button', { name: /back/i })).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /create anyway/i })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /merge/i })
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

    it('should have radiogroup roles for each field row', () => {
      renderComponent();

      const radioGroups = screen.getAllByRole('radiogroup');
      expect(radioGroups.length).toBeGreaterThan(0);
    });

    it('should show diff indicators for different fields', () => {
      renderComponent();

      // Email, Phone, and Experience fields should have diff indicators since the data differs
      const diffIndicators = screen.getAllByRole('img', {
        name: /values differ/i,
      });
      expect(diffIndicators.length).toBeGreaterThan(0);
    });
  });
});
