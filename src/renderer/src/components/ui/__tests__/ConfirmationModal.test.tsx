import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ConfirmationModal from '../ConfirmationModal';

describe('ConfirmationModal', () => {
  const defaultProps = {
    isOpen: true,
    onClose: jest.fn(),
    onConfirm: jest.fn(),
    title: 'Test Title',
    message: 'Test message',
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Rendering', () => {
    it('should render when isOpen is true', () => {
      render(<ConfirmationModal {...defaultProps} />);
      
      expect(screen.getByText('Test Title')).toBeInTheDocument();
      expect(screen.getByText('Test message')).toBeInTheDocument();
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('should not render when isOpen is false', () => {
      render(<ConfirmationModal {...defaultProps} isOpen={false} />);
      
      expect(screen.queryByText('Test Title')).not.toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('should render with custom button texts', () => {
      render(
        <ConfirmationModal
          {...defaultProps}
          confirmText="Delete Now"
          cancelText="Keep It"
        />
      );
      
      expect(screen.getByText('Delete Now')).toBeInTheDocument();
      expect(screen.getByText('Keep It')).toBeInTheDocument();
    });

    it('should render warning icon for danger variant', () => {
      render(<ConfirmationModal {...defaultProps} variant="danger" />);
      
      const icon = screen.getByTestId('confirmation-icon');
      expect(icon).toHaveClass('text-red-600');
    });

    it('should render warning icon for warning variant', () => {
      render(<ConfirmationModal {...defaultProps} variant="warning" />);
      
      const icon = screen.getByTestId('confirmation-icon');
      expect(icon).toHaveClass('text-yellow-600');
    });

    it('should render info icon for info variant', () => {
      render(<ConfirmationModal {...defaultProps} variant="info" />);
      
      const icon = screen.getByTestId('confirmation-icon');
      expect(icon).toHaveClass('text-blue-600');
    });
  });

  describe('User Interactions', () => {
    it('should call onClose when cancel button is clicked', async () => {
      const user = userEvent.setup();
      render(<ConfirmationModal {...defaultProps} />);
      
      const cancelButton = screen.getByText('Cancel');
      await user.click(cancelButton);
      
      expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
    });

    it('should call onClose when X button is clicked', async () => {
      const user = userEvent.setup();
      render(<ConfirmationModal {...defaultProps} />);
      
      const closeButton = screen.getByLabelText('Close');
      await user.click(closeButton);
      
      expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
    });

    it('should call onConfirm when confirm button is clicked', async () => {
      const user = userEvent.setup();
      render(<ConfirmationModal {...defaultProps} />);
      
      const confirmButton = screen.getByText('Confirm');
      await user.click(confirmButton);
      
      expect(defaultProps.onConfirm).toHaveBeenCalledTimes(1);
    });

    it('should handle keyboard navigation', async () => {
      const user = userEvent.setup();
      render(<ConfirmationModal {...defaultProps} />);
      
      // Tab should move through focusable elements
      // First tab goes to close button (X)
      await user.tab();
      expect(screen.getByLabelText('Close')).toHaveFocus();
      
      // Second tab goes to cancel button
      await user.tab();
      expect(screen.getByText('Cancel')).toHaveFocus();
      
      // Third tab goes to confirm button
      await user.tab();
      expect(screen.getByText('Confirm')).toHaveFocus();
    });
  });

  describe('Loading State', () => {
    it('should show loading state when isLoading is true', () => {
      render(<ConfirmationModal {...defaultProps} isLoading={true} />);
      
      expect(screen.getByText('Processing...')).toBeInTheDocument();
      expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
    });

    it('should disable buttons when loading', () => {
      render(<ConfirmationModal {...defaultProps} isLoading={true} />);
      
      expect(screen.getByText('Cancel')).toBeDisabled();
      expect(screen.getByText('Processing...')).toBeDisabled();
    });

    it('should not call onClose when cancel is disabled during loading', async () => {
      const user = userEvent.setup();
      render(<ConfirmationModal {...defaultProps} isLoading={true} />);
      
      const cancelButton = screen.getByText('Cancel');
      await user.click(cancelButton);
      
      expect(defaultProps.onClose).not.toHaveBeenCalled();
    });

    it('should not call onConfirm when confirm is disabled during loading', async () => {
      const user = userEvent.setup();
      render(<ConfirmationModal {...defaultProps} isLoading={true} />);
      
      const confirmButton = screen.getByText('Processing...');
      await user.click(confirmButton);
      
      expect(defaultProps.onConfirm).not.toHaveBeenCalled();
    });
  });

  describe('Accessibility', () => {
    it('should have proper ARIA attributes', () => {
      render(<ConfirmationModal {...defaultProps} />);
      
      const dialog = screen.getByRole('dialog');
      expect(dialog).toHaveAttribute('aria-modal', 'true');
      expect(dialog).toHaveAttribute('aria-labelledby');
    });

    it('should support Escape key to close', async () => {
      const user = userEvent.setup();
      render(<ConfirmationModal {...defaultProps} />);
      
      await user.keyboard('{Escape}');
      
      expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
    });

    it('should support Enter key to confirm', async () => {
      const user = userEvent.setup();
      render(<ConfirmationModal {...defaultProps} />);
      
      // Focus the confirm button first
      const confirmButton = screen.getByText('Confirm');
      confirmButton.focus();
      
      await user.keyboard('{Enter}');
      
      expect(defaultProps.onConfirm).toHaveBeenCalledTimes(1);
    });
  });

  describe('Error Handling', () => {
    it('should handle missing props gracefully', () => {
      // Suppress console.error for this test since we're intentionally passing invalid props
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      
      render(
        <ConfirmationModal
          isOpen={true}
          onClose={jest.fn()}
          onConfirm={jest.fn()}
          title=""
          message=""
        />
      );
      
      // Should still render with empty strings
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      
      consoleSpy.mockRestore();
    });

    it('should handle variant prop edge cases', () => {
      // @ts-ignore - Testing runtime behavior with invalid variant
      render(<ConfirmationModal {...defaultProps} variant="invalid" />);
      
      // Should fall back to danger variant styles
      const icon = screen.getByTestId('confirmation-icon');
      expect(icon).toHaveClass('text-red-600');
    });
  });

  describe('Theme Support', () => {
    it('should apply dark theme classes', () => {
      // Mock dark theme by adding dark class to document
      document.documentElement.classList.add('dark');
      
      render(<ConfirmationModal {...defaultProps} variant="danger" />);
      
      const icon = screen.getByTestId('confirmation-icon');
      expect(icon).toHaveClass('dark:text-red-400');
      
      document.documentElement.classList.remove('dark');
    });
  });

  describe('Button Styling by Variant', () => {
    it('should apply danger button styles for danger variant', () => {
      render(<ConfirmationModal {...defaultProps} variant="danger" />);
      
      const confirmButton = screen.getByText('Confirm');
      expect(confirmButton).toHaveClass('bg-red-600', 'hover:bg-red-700');
    });

    it('should apply warning button styles for warning variant', () => {
      render(<ConfirmationModal {...defaultProps} variant="warning" />);
      
      const confirmButton = screen.getByText('Confirm');
      expect(confirmButton).toHaveClass('bg-yellow-600', 'hover:bg-yellow-700');
    });

    it('should apply info button styles for info variant', () => {
      render(<ConfirmationModal {...defaultProps} variant="info" />);
      
      const confirmButton = screen.getByText('Confirm');
      expect(confirmButton).toHaveClass('bg-blue-600', 'hover:bg-blue-700');
    });
  });
});