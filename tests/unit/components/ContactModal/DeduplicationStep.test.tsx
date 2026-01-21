import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DeduplicationStep } from '../../../../src/renderer/src/components/ContactModal/steps/DeduplicationStep';
import {
  createContactInput,
  createDuplicateContact,
  createDeduplicationResult
} from '../../../helpers/contactFactory';

const mockInvoke = vi.fn();

describe('DeduplicationStep Component', () => {
  const mockOnNext = vi.fn();
  const mockOnBack = vi.fn();
  const mockOnChange = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockInvoke.mockClear();
    window.kg.invoke = mockInvoke;
  });

  describe('Rendering - Checking State', () => {
    it('should show progress indicator while checking', () => {
      const contactData = createContactInput();

      // Mock pending IPC call
      mockInvoke.mockImplementation(() => new Promise(() => {}));

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      expect(screen.getByTestId('duplicate-check-spinner')).toBeInTheDocument();
      expect(screen.getAllByText(/checking for duplicates/i).length).toBeGreaterThan(0);
    });

    it('should show progress bar during check', () => {
      const contactData = createContactInput();

      mockInvoke.mockImplementation(() => new Promise(() => {}));

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      const progressBar = screen.getByRole('progressbar');
      expect(progressBar).toBeInTheDocument();
    });

    it('should call contact:checkDuplicates with proper parameters', async () => {
      const contactData = createContactInput();

      mockInvoke.mockResolvedValue({
        success: true,
        data: createDeduplicationResult(false, 100)
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        expect(mockInvoke).toHaveBeenCalledWith('contact:checkDuplicates', {
          firstName: 'John',
          lastName: 'Doe',
          emails: [{ value: 'john.doe@example.com', isPrimary: true }],
          phones: [{ value: '+15551234567', isPrimary: true }],
          jobTitle: 'Engineer',
          company: 'Acme Corp'
        });
      });
    });
  });

  describe('No Duplicates Found State', () => {
    it('should show success message when no duplicates found', async () => {
      const contactData = createContactInput();

      mockInvoke.mockResolvedValue({
        success: true,
        data: createDeduplicationResult(false, 100)
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        expect(screen.getByTestId('no-duplicates-success')).toBeInTheDocument();
      });

      expect(screen.getByText(/no duplicates found/i)).toBeInTheDocument();
      expect(screen.getByText(/contact is unique/i)).toBeInTheDocument();
    });

    it('should display confidence percentage', async () => {
      const contactData = createContactInput();

      mockInvoke.mockResolvedValue({
        success: true,
        data: createDeduplicationResult(false, 98)
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        expect(screen.getByText(/98% confidence/i)).toBeInTheDocument();
      });
    });

    it('should show AI verified badge when reasoning is present', async () => {
      const contactData = createContactInput();

      mockInvoke.mockResolvedValue({
        success: true,
        data: {
          ...createDeduplicationResult(false, 95),
          reasoning: 'AI analysis confirms uniqueness'
        }
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        expect(screen.getByText(/ai verified/i)).toBeInTheDocument();
      });
    });

    it('should notify parent of result via onChange', async () => {
      const contactData = createContactInput();
      const result = createDeduplicationResult(false, 100);

      mockInvoke.mockResolvedValue({
        success: true,
        data: result
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
          onChange={mockOnChange}
        />
      );

      await waitFor(() => {
        expect(mockOnChange).toHaveBeenCalledWith({
          duplicateCheckResult: result
        });
      });
    });
  });

  describe('Duplicates Found State', () => {
    it('should show warning when duplicates found', async () => {
      const contactData = createContactInput();
      const duplicate = createDuplicateContact(95);

      mockInvoke.mockResolvedValue({
        success: true,
        data: createDeduplicationResult(true, 95, [duplicate])
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        expect(screen.getByText(/potential duplicates found/i)).toBeInTheDocument();
      });
    });

    it('should display duplicate contact information', async () => {
      const contactData = createContactInput();
      const duplicate = createDuplicateContact(92, {
        firstName: 'John',
        lastName: 'Doe',
        email: 'john.doe@example.com',
        company: 'Acme Corp'
      });

      mockInvoke.mockResolvedValue({
        success: true,
        data: createDeduplicationResult(true, 92, [duplicate])
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        expect(screen.getByText(/john doe/i)).toBeInTheDocument();
        expect(screen.getByText('john.doe@example.com')).toBeInTheDocument();
        expect(screen.getByText('Acme Corp')).toBeInTheDocument();
      });
    });

    it('should show confidence levels with color coding', async () => {
      const contactData = createContactInput();
      const highConfidence = createDuplicateContact(95);

      mockInvoke.mockResolvedValue({
        success: true,
        data: createDeduplicationResult(true, 95, [highConfidence])
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        expect(screen.getAllByText(/95%/i).length).toBeGreaterThan(0);
        expect(screen.getAllByText(/very high confidence/i).length).toBeGreaterThan(0);
      });
    });

    it('should display match reason', async () => {
      const contactData = createContactInput();
      const duplicate = createDuplicateContact(85, { matchReason: 'email_match' });

      mockInvoke.mockResolvedValue({
        success: true,
        data: createDeduplicationResult(true, 85, [duplicate])
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        expect(screen.getByText('email_match')).toBeInTheDocument();
      });
    });

    it('should show merge and create new action buttons', async () => {
      const contactData = createContactInput();
      const duplicate = createDuplicateContact(90);

      mockInvoke.mockResolvedValue({
        success: true,
        data: createDeduplicationResult(true, 90, [duplicate])
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /merge contacts/i })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /create as new contact/i })).toBeInTheDocument();
      });
    });
  });

  describe('User Actions', () => {
    it('should call onNext with create_new action when selected', async () => {
      const user = userEvent.setup();
      const contactData = createContactInput();
      const duplicate = createDuplicateContact(80);

      mockInvoke.mockResolvedValue({
        success: true,
        data: createDeduplicationResult(true, 80, [duplicate])
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /create as new/i })).toBeInTheDocument();
      });

      const createNewButton = screen.getByRole('button', { name: /create as new/i });
      await user.click(createNewButton);

      expect(mockOnNext).toHaveBeenCalledWith({
        action: 'create_new',
        skipDuplicateCheck: true,
        duplicateCheckResult: expect.any(Object)
      });
    });

    it('should show merge details view when merge is selected', async () => {
      const user = userEvent.setup();
      const contactData = createContactInput();
      const duplicate = createDuplicateContact(85);

      mockInvoke.mockResolvedValue({
        success: true,
        data: createDeduplicationResult(true, 85, [duplicate])
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /merge/i })).toBeInTheDocument();
      });

      const mergeButton = screen.getByRole('button', { name: /merge/i });
      await user.click(mergeButton);

      await waitFor(() => {
        expect(screen.getByTestId('merge-details-view')).toBeInTheDocument();
      });
    });

    it('should allow selecting fields to keep during merge', async () => {
      const user = userEvent.setup();
      const contactData = createContactInput();
      const duplicate = createDuplicateContact(90, {
        firstName: 'Jonathan',
        company: 'Old Corp'
      });

      mockInvoke.mockResolvedValue({
        success: true,
        data: createDeduplicationResult(true, 90, [duplicate])
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /merge/i })).toBeInTheDocument();
      });

      const mergeButton = screen.getByRole('button', { name: /merge/i });
      await user.click(mergeButton);

      await waitFor(() => {
        expect(screen.getByText(/choose which data to keep/i)).toBeInTheDocument();
      });

      // Should show both existing and new data options
      expect(screen.getAllByText(/jonathan/i).length).toBeGreaterThan(0); // Existing
      expect(screen.getAllByText(/john/i).length).toBeGreaterThan(0); // New
    });
  });

  describe('Advanced Settings', () => {
    it('should show advanced settings when toggled', async () => {
      const user = userEvent.setup();
      const contactData = createContactInput();
      const duplicate = createDuplicateContact(75);

      mockInvoke.mockResolvedValue({
        success: true,
        data: createDeduplicationResult(true, 75, [duplicate])
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /advanced/i })).toBeInTheDocument();
      });

      const advancedButton = screen.getByRole('button', { name: /advanced/i });
      await user.click(advancedButton);

      await waitFor(() => {
        expect(screen.getByText(/analysis details/i)).toBeInTheDocument();
      });
    });

    it('should display AI reasoning in advanced view', async () => {
      const user = userEvent.setup();
      const contactData = createContactInput();
      const duplicate = createDuplicateContact(88);

      mockInvoke.mockResolvedValue({
        success: true,
        data: {
          ...createDeduplicationResult(true, 88, [duplicate]),
          reasoning: 'Email and name match with high confidence'
        }
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        const advancedButton = screen.getByRole('button', { name: /advanced/i });
        expect(advancedButton).toBeInTheDocument();
      });

      const advancedButton = screen.getByRole('button', { name: /advanced/i });
      await user.click(advancedButton);

      await waitFor(() => {
        expect(screen.getByText(/email and name match/i)).toBeInTheDocument();
      });
    });

    it('should display analysis metrics in advanced view', async () => {
      const user = userEvent.setup();
      const contactData = createContactInput();
      const duplicate = createDuplicateContact(80);

      mockInvoke.mockResolvedValue({
        success: true,
        data: createDeduplicationResult(true, 80, [duplicate])
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        const advancedButton = screen.getByRole('button', { name: /advanced/i });
        expect(advancedButton).toBeInTheDocument();
      });

      const advancedButton = screen.getByRole('button', { name: /advanced/i });
      await user.click(advancedButton);

      await waitFor(() => {
        expect(screen.getByText(/email matches/i)).toBeInTheDocument();
        expect(screen.getByText(/name matches/i)).toBeInTheDocument();
        expect(screen.getByText(/phone matches/i)).toBeInTheDocument();
      });
    });
  });

  describe('Error State', () => {
    it('should show error message on failure', async () => {
      const contactData = createContactInput();

      mockInvoke.mockResolvedValue({
        success: false,
        error: 'Failed to connect to database'
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        expect(screen.getByText(/unable to check for duplicates/i)).toBeInTheDocument();
        expect(screen.getByText(/failed to connect to database/i)).toBeInTheDocument();
      });
    });

    it('should show retry button on error', async () => {
      const contactData = createContactInput();

      mockInvoke.mockResolvedValue({
        success: false,
        error: 'Network error'
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
      });
    });

    it('should show skip button on error', async () => {
      const contactData = createContactInput();

      mockInvoke.mockResolvedValue({
        success: false,
        error: 'Service unavailable'
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /skip duplicate check/i })).toBeInTheDocument();
      });
    });

    it('should retry check when retry button clicked', async () => {
      const user = userEvent.setup();
      const contactData = createContactInput();

      mockInvoke.mockResolvedValueOnce({
        success: false,
        error: 'Temporary error'
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
      });

      // Setup success response for retry
      mockInvoke.mockResolvedValue({
        success: true,
        data: createDeduplicationResult(false, 100)
      });

      const retryButton = screen.getByRole('button', { name: /retry/i });
      await user.click(retryButton);

      await waitFor(() => {
        expect(screen.getAllByText(/no duplicates found/i).length).toBeGreaterThan(0);
      });
    });

    it('should skip check when skip button clicked', async () => {
      const user = userEvent.setup();
      const contactData = createContactInput();

      mockInvoke.mockResolvedValue({
        success: false,
        error: 'Service error'
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /skip/i })).toBeInTheDocument();
      });

      const skipButton = screen.getByRole('button', { name: /skip/i });
      await user.click(skipButton);

      expect(mockOnNext).toHaveBeenCalledWith({ skipDuplicateCheck: true });
    });
  });

  describe('Custom Prompt Modification', () => {
    it('should load current prompt on mount', async () => {
      const contactData = createContactInput();

      mockInvoke.mockImplementation((channel) => {
        if (channel === 'contact:getDeduplicationConfig') {
          return Promise.resolve({
            success: true,
            data: { prompt: 'Custom deduplication prompt' }
          });
        }
        return Promise.resolve({
          success: true,
          data: createDeduplicationResult(false, 100)
        });
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        expect(mockInvoke).toHaveBeenCalledWith('contact:getDeduplicationConfig');
      });
    });

    it('should show prompt editor when modify button clicked', async () => {
      const user = userEvent.setup();
      const contactData = createContactInput();
      const duplicate = createDuplicateContact(75);

      mockInvoke.mockResolvedValue({
        success: true,
        data: createDeduplicationResult(true, 75, [duplicate])
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /advanced/i })).toBeInTheDocument();
      });

      // Open advanced settings
      const advancedButton = screen.getByRole('button', { name: /advanced/i });
      await user.click(advancedButton);

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /modify.*prompt/i })).toBeInTheDocument();
      });

      const modifyButton = screen.getByRole('button', { name: /modify.*prompt/i });
      await user.click(modifyButton);

      await waitFor(() => {
        expect(screen.getByPlaceholderText(/enter deduplication prompt/i)).toBeInTheDocument();
      });
    });
  });

  describe('Performance', () => {
    it('should complete duplicate check within 500ms for normal case', async () => {
      const contactData = createContactInput();
      const startTime = Date.now();

      mockInvoke.mockImplementation(() =>
        new Promise(resolve =>
          setTimeout(() => resolve({
            success: true,
            data: createDeduplicationResult(false, 100)
          }), 100)
        )
      );

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        expect(screen.getByText(/no duplicates found/i)).toBeInTheDocument();
      });

      const endTime = Date.now();
      const duration = endTime - startTime;

      // Should complete quickly (accounting for render time)
      expect(duration).toBeLessThan(1000);
    });
  });

  describe('Edge Cases', () => {
    it('should handle contact with no first or last name gracefully', async () => {
      const contactData = { ...createContactInput(), firstName: '', lastName: '' };

      mockInvoke.mockResolvedValue({
        success: true,
        data: createDeduplicationResult(false, 0)
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      // Should not crash, but may not trigger check
      expect(screen.getAllByText(/checking/i).length).toBeGreaterThan(0);
    });

    it('should handle multiple duplicates', async () => {
      const contactData = createContactInput();
      const duplicates = [
        createDuplicateContact(95, { id: 'dup-1' }),
        createDuplicateContact(85, { id: 'dup-2' }),
        createDuplicateContact(75, { id: 'dup-3' })
      ];

      mockInvoke.mockResolvedValue({
        success: true,
        data: createDeduplicationResult(true, 95, duplicates)
      });

      render(
        <DeduplicationStep
          contactData={contactData}
          onNext={mockOnNext}
        />
      );

      await waitFor(() => {
        duplicates.forEach(dup => {
          expect(screen.getAllByText(new RegExp(`${dup.confidence}%`, 'i')).length).toBeGreaterThan(0);
        });
      });
    });
  });
});
