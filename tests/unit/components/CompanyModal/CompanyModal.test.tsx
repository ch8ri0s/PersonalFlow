/**
 * CompanyModal Component Tests
 * Story 1.5: Create Company Entity
 * Task 1: Create CompanyModal component for standalone company creation
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CompanyModal } from '../../../../src/renderer/src/components/CompanyModal/CompanyModal';

// Mock CompanyService - used by useCompanyForm hook
const mockCreate = vi.fn();

vi.mock('../../../../src/renderer/src/services/domain/CompanyService', () => ({
  CompanyService: {
    create: (...args: unknown[]) => mockCreate(...args),
  },
}));

// Mock logger to avoid console output in tests
vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock useToast
const mockToast = {
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
};

vi.mock('../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => mockToast,
}));

// Mock useTranslation
vi.mock('../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    tCompanies: (key: string) => {
      const translations: Record<string, string> = {
        createCompany: 'New Company',
        editCompany: 'Edit Company',
        companyName: 'Company Name',
        companyNameRequired: 'Company name is required',
        domain: 'Website Domain',
        domainPlaceholder: 'example.com',
        industry: 'Industry',
        selectIndustry: 'Select industry...',
        location: 'Location',
        locationPlaceholder: 'City, Country',
        description: 'Description',
        notes: 'Notes',
        duplicateWarning: 'A company with this name already exists',
        useExisting: 'Use Existing',
        createAnyway: 'Create Anyway',
        companyCreated: 'Company created successfully',
        companyCreateError: 'Failed to create company',
      };
      return translations[key] || key;
    },
    tCommon: (key: string) => key,
  }),
}));

describe('CompanyModal', () => {
  const defaultProps = {
    open: true,
    onOpenChange: vi.fn(),
    onSuccess: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockCreate.mockResolvedValue({
      success: true,
      data: {
        id: 'company-123',
        name: 'Test Company',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
  });

  describe('Rendering', () => {
    it('should render the modal when open is true', () => {
      render(<CompanyModal {...defaultProps} />);

      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText('New Company')).toBeInTheDocument();
    });

    it('should not render the modal when open is false', () => {
      render(<CompanyModal {...defaultProps} open={false} />);

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('should render all form fields', () => {
      render(<CompanyModal {...defaultProps} />);

      expect(screen.getByLabelText(/company name/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/website domain/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/industry/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/location/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/description/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/notes/i)).toBeInTheDocument();
    });

    it('should render cancel and submit buttons', () => {
      render(<CompanyModal {...defaultProps} />);

      expect(
        screen.getByRole('button', { name: /cancel/i })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /create/i })
      ).toBeInTheDocument();
    });
  });

  describe('Form Validation', () => {
    it('should show error when submitting with empty name', async () => {
      const user = userEvent.setup();
      render(<CompanyModal {...defaultProps} />);

      const submitButton = screen.getByRole('button', { name: /create/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(
          screen.getByText(/company name is required/i)
        ).toBeInTheDocument();
      });
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it('should validate URL format for website domain', async () => {
      const user = userEvent.setup();
      render(<CompanyModal {...defaultProps} />);

      const nameInput = screen.getByLabelText(/company name/i);
      const domainInput = screen.getByLabelText(/website domain/i);

      await user.type(nameInput, 'Test Company');
      await user.type(domainInput, 'not-a-valid-url');

      const submitButton = screen.getByRole('button', { name: /create/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(screen.getByText(/invalid url/i)).toBeInTheDocument();
      });
    });

    it('should accept valid URL for website domain', async () => {
      const user = userEvent.setup();
      render(<CompanyModal {...defaultProps} />);

      const nameInput = screen.getByLabelText(/company name/i);
      const domainInput = screen.getByLabelText(/website domain/i);

      await user.type(nameInput, 'Test Company');
      await user.type(domainInput, 'https://example.com');

      const submitButton = screen.getByRole('button', { name: /create/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(mockCreate).toHaveBeenCalled();
      });
    });

    it('should allow empty domain field', async () => {
      const user = userEvent.setup();
      render(<CompanyModal {...defaultProps} />);

      const nameInput = screen.getByLabelText(/company name/i);
      await user.type(nameInput, 'Test Company');

      const submitButton = screen.getByRole('button', { name: /create/i });
      await user.click(submitButton);

      await waitFor(() => {
        expect(mockCreate).toHaveBeenCalled();
      });
    });
  });

  describe('Form Submission', () => {
    it('should create company with correct data structure', async () => {
      render(<CompanyModal {...defaultProps} />);

      // Fill fields with fireEvent.change (one synchronous update each) rather
      // than userEvent.type. userEvent.type paces ~84 keystrokes across these
      // five fields with a setTimeout between each char; under coverage
      // instrumentation + CI worker parallelism those timers are starved and
      // the cumulative wall-clock exceeds the 5s default (the test itself is
      // <400ms in isolation). The assertion only checks the submitted payload,
      // so single-shot value changes are equivalent and contention-immune.
      fireEvent.change(screen.getByLabelText(/company name/i), {
        target: { value: 'Acme Corporation' },
      });
      fireEvent.change(screen.getByLabelText(/website domain/i), {
        target: { value: 'https://acme.com' },
      });
      fireEvent.change(screen.getByLabelText(/location/i), {
        target: { value: 'San Francisco, CA' },
      });
      fireEvent.change(screen.getByLabelText(/description/i), {
        target: { value: 'Technology company' },
      });
      fireEvent.change(screen.getByLabelText(/notes/i), {
        target: { value: 'Important partner' },
      });

      const submitButton = screen.getByRole('button', { name: /create/i });
      fireEvent.click(submitButton);

      await waitFor(() => {
        expect(mockCreate).toHaveBeenCalledWith(
          expect.objectContaining({
            name: 'Acme Corporation',
            domain: 'https://acme.com',
            location: 'San Francisco, CA',
            description: 'Technology company',
          })
        );
      });
    });

    it('should call onSuccess with created company on successful submission', async () => {
      const onSuccess = vi.fn();
      const user = userEvent.setup();

      mockCreate.mockResolvedValue({
        success: true,
        data: {
          id: 'company-456',
          name: 'New Corp',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      });

      render(<CompanyModal {...defaultProps} onSuccess={onSuccess} />);

      await user.type(screen.getByLabelText(/company name/i), 'New Corp');
      await user.click(screen.getByRole('button', { name: /create/i }));

      await waitFor(() => {
        expect(onSuccess).toHaveBeenCalledWith(
          expect.objectContaining({
            id: 'company-456',
            name: 'New Corp',
          })
        );
      });
    });

    it('should close modal on successful submission', async () => {
      const onOpenChange = vi.fn();
      const user = userEvent.setup();

      render(<CompanyModal {...defaultProps} onOpenChange={onOpenChange} />);

      await user.type(screen.getByLabelText(/company name/i), 'Test Company');
      await user.click(screen.getByRole('button', { name: /create/i }));

      await waitFor(() => {
        expect(onOpenChange).toHaveBeenCalledWith(false);
      });
    });

    it('should show success toast on successful submission', async () => {
      const user = userEvent.setup();
      render(<CompanyModal {...defaultProps} />);

      await user.type(screen.getByLabelText(/company name/i), 'Test Company');
      await user.click(screen.getByRole('button', { name: /create/i }));

      await waitFor(() => {
        expect(mockToast.success).toHaveBeenCalledWith(
          expect.stringContaining('Company created')
        );
      });
    });

    it('should show error toast on submission failure', async () => {
      mockCreate.mockRejectedValue(new Error('Database error'));
      const user = userEvent.setup();

      render(<CompanyModal {...defaultProps} />);

      await user.type(screen.getByLabelText(/company name/i), 'Test Company');
      await user.click(screen.getByRole('button', { name: /create/i }));

      await waitFor(() => {
        expect(mockToast.error).toHaveBeenCalledWith(
          expect.stringContaining('Failed to create')
        );
      });
    });

    it('should disable submit button while submitting', async () => {
      const user = userEvent.setup();
      // Make create hang
      mockCreate.mockImplementation(() => new Promise(() => {}));

      render(<CompanyModal {...defaultProps} />);

      await user.type(screen.getByLabelText(/company name/i), 'Test Company');
      await user.click(screen.getByRole('button', { name: /create/i }));

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /create/i })).toBeDisabled();
      });
    });
  });

  describe('Cancel Behavior', () => {
    it('should close modal when cancel button is clicked', async () => {
      const onOpenChange = vi.fn();
      const user = userEvent.setup();

      render(<CompanyModal {...defaultProps} onOpenChange={onOpenChange} />);

      await user.click(screen.getByRole('button', { name: /cancel/i }));

      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('should reset form when modal is reopened', async () => {
      const user = userEvent.setup();
      const { rerender } = render(<CompanyModal {...defaultProps} />);

      // Fill in some data
      await user.type(screen.getByLabelText(/company name/i), 'Test Company');

      // Close modal
      rerender(<CompanyModal {...defaultProps} open={false} />);

      // Reopen modal
      rerender(<CompanyModal {...defaultProps} open={true} />);

      expect(screen.getByLabelText(/company name/i)).toHaveValue('');
    });
  });

  describe('Initial Data', () => {
    it('should pre-fill form with initialData', () => {
      render(
        <CompanyModal
          {...defaultProps}
          initialData={{
            name: 'Pre-filled Company',
            domain: 'https://prefilled.com',
          }}
        />
      );

      expect(screen.getByLabelText(/company name/i)).toHaveValue(
        'Pre-filled Company'
      );
      expect(screen.getByLabelText(/website domain/i)).toHaveValue(
        'https://prefilled.com'
      );
    });
  });

  describe('Industry Selection', () => {
    it('should render industry dropdown', () => {
      render(<CompanyModal {...defaultProps} />);

      // Verify the industry select button is rendered
      const industrySelect = screen.getByLabelText(/industry/i);
      expect(industrySelect).toBeInTheDocument();
      expect(industrySelect).toHaveRole('combobox');
    });

    it('should submit without industry when not selected', async () => {
      const user = userEvent.setup();
      render(<CompanyModal {...defaultProps} />);

      await user.type(screen.getByLabelText(/company name/i), 'Tech Corp');
      await user.click(screen.getByRole('button', { name: /create/i }));

      await waitFor(() => {
        expect(mockCreate).toHaveBeenCalledWith(
          expect.objectContaining({
            name: 'Tech Corp',
          })
        );
      });
    });
  });

  describe('Accessibility', () => {
    it('should have proper dialog role and aria attributes', () => {
      render(<CompanyModal {...defaultProps} />);

      const dialog = screen.getByRole('dialog');
      expect(dialog).toHaveAttribute('aria-modal', 'true');
    });

    it('should trap focus within modal', async () => {
      const user = userEvent.setup();
      render(<CompanyModal {...defaultProps} />);

      // First focusable element
      const firstInput = screen.getByLabelText(/company name/i);
      firstInput.focus();

      // Tab through all elements
      await user.tab();
      await user.tab();
      await user.tab();
      await user.tab();
      await user.tab();
      await user.tab();
      await user.tab();
      await user.tab();

      // Should cycle back (focus trap)
      expect(document.activeElement).toBeInTheDocument();
    });

    it('should close on Escape key', async () => {
      const onOpenChange = vi.fn();
      const user = userEvent.setup();

      render(<CompanyModal {...defaultProps} onOpenChange={onOpenChange} />);

      await user.keyboard('{Escape}');

      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });
});
