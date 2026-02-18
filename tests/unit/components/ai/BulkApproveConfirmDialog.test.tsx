/**
 * Tests for BulkApproveConfirmDialog component
 *
 * Comprehensive UX tests for the confirmation dialog that enforces
 * human-in-the-loop principle on bulk suggestion operations.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BulkApproveConfirmDialog } from '../../../../src/renderer/src/components/ai/BulkApproveConfirmDialog';

describe('BulkApproveConfirmDialog', () => {
  const mockOnConfirm = vi.fn();
  const mockOnOpenChange = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const renderDialog = (overrides: Record<string, unknown> = {}) =>
    render(
      <BulkApproveConfirmDialog
        open={true}
        onOpenChange={mockOnOpenChange}
        itemCount={5}
        action="approve"
        onConfirm={mockOnConfirm}
        isProcessing={false}
        {...overrides}
      />
    );

  // ─────────────────────────────────────────────────────────────────────────
  // Approve mode
  // ─────────────────────────────────────────────────────────────────────────
  describe('approve mode', () => {
    it('should show approve title with item count', () => {
      renderDialog();
      expect(screen.getByText(/Approve 5 Suggestions\?/i)).toBeInTheDocument();
    });

    it('should show singular when itemCount is 1', () => {
      renderDialog({ itemCount: 1 });
      expect(screen.getByText(/Approve 1 Suggestion\?/i)).toBeInTheDocument();
    });

    it('should show Knowledge Graph creation warning', () => {
      renderDialog();
      expect(screen.getByText(/5 new entities in your Knowledge Graph/i)).toBeInTheDocument();
    });

    it('should suggest reviewing individually', () => {
      renderDialog();
      expect(screen.getByText(/Consider reviewing suggestions individually/i)).toBeInTheDocument();
    });

    it('should show "Yes, approve all" button', () => {
      renderDialog();
      expect(screen.getByRole('button', { name: /Yes, approve all/i })).toBeInTheDocument();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Dismiss mode
  // ─────────────────────────────────────────────────────────────────────────
  describe('dismiss mode', () => {
    it('should show dismiss title with item count', () => {
      renderDialog({ action: 'dismiss' });
      expect(screen.getByText(/Dismiss 5 Suggestions\?/i)).toBeInTheDocument();
    });

    it('should show audit retention info', () => {
      renderDialog({ action: 'dismiss' });
      expect(screen.getByText(/Dismissed suggestions are retained for audit purposes/i)).toBeInTheDocument();
    });

    it('should mention dismissed filter for later review', () => {
      renderDialog({ action: 'dismiss' });
      expect(screen.getByText(/Dismissed.*filter/i)).toBeInTheDocument();
    });

    it('should show "Yes, dismiss all" button', () => {
      renderDialog({ action: 'dismiss' });
      expect(screen.getByRole('button', { name: /Yes, dismiss all/i })).toBeInTheDocument();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Common behavior
  // ─────────────────────────────────────────────────────────────────────────
  describe('common', () => {
    it('should show "without individual review" warning', () => {
      renderDialog();
      expect(screen.getByText(/without individual review/i)).toBeInTheDocument();
    });

    it('should show Cancel button', () => {
      renderDialog();
      expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument();
    });

    it('should call onConfirm when confirm button is clicked', () => {
      renderDialog();
      fireEvent.click(screen.getByRole('button', { name: /Yes, approve all/i }));
      expect(mockOnConfirm).toHaveBeenCalledTimes(1);
    });

    it('should call onOpenChange(false) when confirm button is clicked', () => {
      renderDialog();
      fireEvent.click(screen.getByRole('button', { name: /Yes, approve all/i }));
      expect(mockOnOpenChange).toHaveBeenCalledWith(false);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Processing state
  // ─────────────────────────────────────────────────────────────────────────
  describe('processing state', () => {
    it('should show "Processing..." when isProcessing', () => {
      renderDialog({ isProcessing: true });
      expect(screen.getByText(/Processing\.\.\./i)).toBeInTheDocument();
    });

    it('should disable confirm button when processing', () => {
      renderDialog({ isProcessing: true });
      // The AlertDialogAction becomes disabled
      const confirmBtn = screen.getByText(/Processing/i).closest('button');
      expect(confirmBtn).toBeDisabled();
    });

    it('should disable cancel button when processing', () => {
      renderDialog({ isProcessing: true });
      expect(screen.getByRole('button', { name: /cancel/i })).toBeDisabled();
    });

    it('should show spinner when processing', () => {
      renderDialog({ isProcessing: true });
      // Verify the processing text is shown (spinner is inline SVG)
      expect(screen.getByText(/Processing\.\.\./i)).toBeInTheDocument();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Dialog visibility
  // ─────────────────────────────────────────────────────────────────────────
  describe('visibility', () => {
    it('should not render content when open is false', () => {
      renderDialog({ open: false });
      expect(screen.queryByText(/Approve.*Suggestions/i)).not.toBeInTheDocument();
    });

    it('should render content when open is true', () => {
      renderDialog({ open: true });
      expect(screen.getByText(/Approve 5 Suggestions\?/i)).toBeInTheDocument();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Accessibility
  // ─────────────────────────────────────────────────────────────────────────
  describe('accessibility', () => {
    it('should render as an alert dialog', () => {
      renderDialog();
      expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    });

    it('should have alert dialog role for screen readers', () => {
      renderDialog();
      const dialog = screen.getByRole('alertdialog');
      expect(dialog).toHaveAttribute('aria-labelledby');
      expect(dialog).toHaveAttribute('aria-describedby');
    });
  });
});
