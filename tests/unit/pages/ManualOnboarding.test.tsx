/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { spyOnNavigateClassic } from '../renderer/components/helpers/shellStore';
import { workflowCreateContactSchema } from '../../../src/electron/validation/workflowSchemas';

const mockNavigate = vi.fn();
// Exits into shell routes go through the store's navigateClassic, so a
// stored Graph mode lands in Classic (Story 86.7).
let mockNavigateClassic: ReturnType<typeof spyOnNavigateClassic>;
const mockCompleteOnboarding = vi.fn().mockResolvedValue(undefined);
const mockUpdateStep = vi.fn().mockResolvedValue(undefined);

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}));

vi.mock('../../../src/renderer/src/hooks/app/useOnboarding', () => ({
  useOnboarding: () => ({
    isCompleted: false,
    currentStep: 0,
    loading: false,
    completeOnboarding: mockCompleteOnboarding,
    updateStep: mockUpdateStep,
  }),
}));

// Import after mocks are set up
const { ManualOnboarding } =
  await import('../../../src/renderer/src/pages/onboarding/ManualOnboarding');

// Helper to find form fields by label (uses exact: false to handle required * marker)
const getField = (labelText: string) =>
  screen.getByLabelText(labelText, { exact: false });

describe('ManualOnboarding page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockNavigateClassic = spyOnNavigateClassic();
    // workflowContactClient calls window.kg.invoke('kg:workflow:createContact', ...)
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: true,
      data: { id: 'mock-contact-id' },
    });
  });

  describe('AC1: Simplified contact form with essential fields', () => {
    it('renders the form title', () => {
      render(<ManualOnboarding />);
      expect(screen.getByText('Add Your First Contact')).toBeInTheDocument();
    });

    it('renders the subtitle', () => {
      render(<ManualOnboarding />);
      expect(
        screen.getByText(
          /Enter the details of someone you'd like to keep in touch with/
        )
      ).toBeInTheDocument();
    });

    it('renders First Name field', () => {
      render(<ManualOnboarding />);
      expect(getField('First Name')).toBeInTheDocument();
    });

    it('renders Last Name field', () => {
      render(<ManualOnboarding />);
      expect(getField('Last Name')).toBeInTheDocument();
    });

    it('renders Email field', () => {
      render(<ManualOnboarding />);
      expect(getField('Email')).toBeInTheDocument();
    });

    it('renders Company field', () => {
      render(<ManualOnboarding />);
      expect(getField('Company')).toBeInTheDocument();
    });

    it('renders Job Title field', () => {
      render(<ManualOnboarding />);
      expect(getField('Job Title')).toBeInTheDocument();
    });

    it('renders the Save Contact button', () => {
      render(<ManualOnboarding />);
      expect(
        screen.getByRole('button', { name: /Save Contact/i })
      ).toBeInTheDocument();
    });

    it('calls updateStep(1) on mount', () => {
      render(<ManualOnboarding />);
      expect(mockUpdateStep).toHaveBeenCalledWith(1);
    });
  });

  describe('AC2: First contact creation via workflow:create-contact', () => {
    it('submits form with correct data to workflow.createContact', async () => {
      const user = userEvent.setup();
      render(<ManualOnboarding />);

      await user.type(getField('First Name'), 'John');
      await user.type(getField('Last Name'), 'Doe');
      await user.type(getField('Email'), 'john@example.com');

      await user.click(screen.getByRole('button', { name: /Save Contact/i }));

      // workflowContactClient transforms params to snake_case
      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith(
          'kg:workflow:createContact',
          {
            contact_data: {
              first_name: 'John',
              last_name: 'Doe',
              email: 'john@example.com',
              company: undefined,
              job_title: undefined,
            },
          }
        );
      });
    });

    it('produces an IPC payload that satisfies the workflowCreateContactSchema', async () => {
      // Defence-in-depth: not only does ManualOnboarding call the right
      // channel with the right shape (covered above), the captured payload
      // must also round-trip through the actual main-process Zod schema with
      // a NON-EMPTY contact_data. This is the assertion that catches drift
      // like the data-vs-contact_data mismatch fixed in 6e7fcd38 — Zod's
      // `.strip()` would silently drop the wrong outer key and the schema's
      // `.default({})` would mask the omission with an empty object.
      const user = userEvent.setup();
      render(<ManualOnboarding />);

      await user.type(getField('First Name'), 'Alice');
      await user.type(getField('Last Name'), 'Anders');
      await user.type(getField('Email'), 'alice@example.com');
      await user.type(getField('Company'), 'Acme Corp');
      await user.type(getField('Job Title'), 'CEO');

      await user.click(screen.getByRole('button', { name: /Save Contact/i }));

      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith(
          'kg:workflow:createContact',
          expect.any(Object)
        );
      });

      const invokeMock = window.kg.invoke as ReturnType<typeof vi.fn>;
      const createCall = invokeMock.mock.calls.find(
        ([channel]) => channel === 'kg:workflow:createContact'
      );
      expect(createCall).toBeDefined();
      const [, capturedPayload] = createCall!;

      const parseResult =
        workflowCreateContactSchema.safeParse(capturedPayload);
      expect(parseResult.success).toBe(true);
      if (!parseResult.success) return;

      // contact_data MUST be non-empty post-parse — this is the
      // bug-class-defeating assertion.
      expect(Object.keys(parseResult.data.contact_data).length).toBeGreaterThan(
        0
      );
      expect(parseResult.data.contact_data.first_name).toBe('Alice');
      expect(parseResult.data.contact_data.last_name).toBe('Anders');
      expect(parseResult.data.contact_data.email).toBe('alice@example.com');
      expect(parseResult.data.contact_data.company).toBe('Acme Corp');
      expect(parseResult.data.contact_data.job_title).toBe('CEO');
    });
  });

  describe('AC3: Company auto-creation when company name provided', () => {
    it('includes company name in the createContact call', async () => {
      const user = userEvent.setup();
      render(<ManualOnboarding />);

      await user.type(getField('First Name'), 'Jane');
      await user.type(getField('Company'), 'Acme Corp');
      await user.type(getField('Job Title'), 'CEO');

      await user.click(screen.getByRole('button', { name: /Save Contact/i }));

      // workflowContactClient transforms params to snake_case
      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith(
          'kg:workflow:createContact',
          {
            contact_data: expect.objectContaining({
              first_name: 'Jane',
              company: 'Acme Corp',
              job_title: 'CEO',
            }),
          }
        );
      });
    });
  });

  describe('AC4: Add more or continue flow after creation', () => {
    it('shows success state after contact creation', async () => {
      const user = userEvent.setup();
      render(<ManualOnboarding />);

      await user.type(getField('First Name'), 'John');
      await user.click(screen.getByRole('button', { name: /Save Contact/i }));

      await waitFor(() => {
        expect(screen.getByText('Contact Created!')).toBeInTheDocument();
      });
    });

    it('shows Add Another and Continue buttons in success state', async () => {
      const user = userEvent.setup();
      render(<ManualOnboarding />);

      await user.type(getField('First Name'), 'John');
      await user.click(screen.getByRole('button', { name: /Save Contact/i }));

      await waitFor(() => {
        expect(
          screen.getByRole('button', { name: /Add Another Contact/i })
        ).toBeInTheDocument();
        expect(
          screen.getByRole('button', { name: /Continue to App/i })
        ).toBeInTheDocument();
      });
    });

    it('resets form when Add Another is clicked', async () => {
      const user = userEvent.setup();
      render(<ManualOnboarding />);

      await user.type(getField('First Name'), 'John');
      await user.click(screen.getByRole('button', { name: /Save Contact/i }));

      await waitFor(() => {
        expect(screen.getByText('Contact Created!')).toBeInTheDocument();
      });

      await user.click(
        screen.getByRole('button', { name: /Add Another Contact/i })
      );

      // Form should be visible again with empty fields
      await waitFor(() => {
        const firstNameInput = getField('First Name') as HTMLInputElement;
        expect(firstNameInput.value).toBe('');
      });
    });

    it('navigates to completion page when Continue is clicked', async () => {
      const user = userEvent.setup();
      render(<ManualOnboarding />);

      await user.type(getField('First Name'), 'John');
      await user.click(screen.getByRole('button', { name: /Save Contact/i }));

      await waitFor(() => {
        expect(screen.getByText('Contact Created!')).toBeInTheDocument();
      });

      await user.click(
        screen.getByRole('button', { name: /Continue to App/i })
      );

      expect(mockNavigate).toHaveBeenCalledWith(
        '/onboarding/complete?path=manual&contacts=1'
      );
    });

    it('increments contacts counter when adding multiple contacts', async () => {
      const user = userEvent.setup();
      render(<ManualOnboarding />);

      // Create first contact
      await user.type(getField('First Name'), 'John');
      await user.click(screen.getByRole('button', { name: /Save Contact/i }));

      await waitFor(() => {
        expect(screen.getByText('Contact Created!')).toBeInTheDocument();
      });

      // Add another
      await user.click(
        screen.getByRole('button', { name: /Add Another Contact/i })
      );

      // Create second contact
      await waitFor(() => {
        expect(getField('First Name')).toBeInTheDocument();
      });

      await user.type(getField('First Name'), 'Jane');
      await user.click(screen.getByRole('button', { name: /Save Contact/i }));

      await waitFor(() => {
        expect(screen.getByText('Contact Created!')).toBeInTheDocument();
      });

      // Continue should have contacts=2
      await user.click(
        screen.getByRole('button', { name: /Continue to App/i })
      );

      expect(mockNavigate).toHaveBeenCalledWith(
        '/onboarding/complete?path=manual&contacts=2'
      );
    });
  });

  describe('AC5: Validation and error handling', () => {
    it('shows validation error when first name is empty', async () => {
      const user = userEvent.setup();
      render(<ManualOnboarding />);

      await user.click(screen.getByRole('button', { name: /Save Contact/i }));

      await waitFor(() => {
        expect(screen.getByText('First name is required')).toBeInTheDocument();
      });

      // Should NOT have called createContact
      expect(window.kg.invoke).not.toHaveBeenCalled();
    });

    it('shows validation error for invalid email format', async () => {
      const user = userEvent.setup();
      render(<ManualOnboarding />);

      await user.type(getField('First Name'), 'John');
      await user.type(getField('Email'), 'not-an-email');

      await user.click(screen.getByRole('button', { name: /Save Contact/i }));

      await waitFor(() => {
        expect(
          screen.getByText('Please enter a valid email address')
        ).toBeInTheDocument();
      });

      expect(window.kg.invoke).not.toHaveBeenCalled();
    });

    it('allows empty email (not required)', async () => {
      const user = userEvent.setup();
      render(<ManualOnboarding />);

      await user.type(getField('First Name'), 'John');

      await user.click(screen.getByRole('button', { name: /Save Contact/i }));

      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalled();
      });
    });
  });

  describe('Error handling', () => {
    it('shows error state when IPC call fails', async () => {
      (window.kg.invoke as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        success: false,
        error: 'Something went wrong',
      });

      const user = userEvent.setup();
      render(<ManualOnboarding />);

      await user.type(getField('First Name'), 'John');
      await user.click(screen.getByRole('button', { name: /Save Contact/i }));

      await waitFor(() => {
        expect(screen.getByText('Something Went Wrong')).toBeInTheDocument();
      });
    });

    it('shows error state when IPC call throws', async () => {
      // workflowContactClient proxy catches rejections and returns { success: false }
      (window.kg.invoke as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error('Network error')
      );

      const user = userEvent.setup();
      render(<ManualOnboarding />);

      await user.type(getField('First Name'), 'John');
      await user.click(screen.getByRole('button', { name: /Save Contact/i }));

      await waitFor(() => {
        expect(screen.getByText('Something Went Wrong')).toBeInTheDocument();
      });
    });

    it('returns to form on retry so user can edit and resubmit', async () => {
      (window.kg.invoke as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce({
          success: false,
          error: 'Something went wrong',
        })
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'mock-contact-id' },
        });

      const user = userEvent.setup();
      render(<ManualOnboarding />);

      await user.type(getField('First Name'), 'John');

      await user.click(screen.getByRole('button', { name: /Save Contact/i }));

      await waitFor(() => {
        expect(screen.getByText('Something Went Wrong')).toBeInTheDocument();
      });

      // Click retry — returns to form
      await user.click(screen.getByRole('button', { name: /Try Again/i }));

      await waitFor(() => {
        expect(getField('First Name')).toBeInTheDocument();
      });

      // Form still has the data, user can edit and resubmit
      expect(getField('First Name')).toHaveValue('John');

      await user.click(screen.getByRole('button', { name: /Save Contact/i }));

      await waitFor(() => {
        expect(screen.getByText('Contact Created!')).toBeInTheDocument();
      });
    });
  });

  describe('Navigation', () => {
    it('renders back to welcome link', () => {
      render(<ManualOnboarding />);
      expect(screen.getByText('Back to Welcome')).toBeInTheDocument();
    });

    it('navigates back to welcome when link is clicked', async () => {
      const user = userEvent.setup();
      render(<ManualOnboarding />);

      await user.click(screen.getByText('Back to Welcome'));

      expect(mockNavigate).toHaveBeenCalledWith('/welcome');
    });

    it('renders skip for now link', () => {
      render(<ManualOnboarding />);
      expect(screen.getByText('Skip for now')).toBeInTheDocument();
    });

    it('skips onboarding and navigates to dashboard', async () => {
      const user = userEvent.setup();
      render(<ManualOnboarding />);

      await user.click(screen.getByText('Skip for now'));

      await waitFor(() => {
        expect(mockCompleteOnboarding).toHaveBeenCalled();
      });
      expect(mockNavigateClassic).toHaveBeenCalledWith('/dashboard');
    });
  });
});
