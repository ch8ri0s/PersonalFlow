/**
 * Tests for GlobalConfirmationModal component
 *
 * This component renders a confirmation modal based on Zustand store state.
 * It should be rendered once at the app root level.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, act, cleanup } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { GlobalConfirmationModal } from '../../../src/renderer/src/components/GlobalConfirmationModal';
import { useUIStore } from '../../../src/renderer/src/stores';

// Mock the ConfirmationModal UI component
vi.mock('../../../src/renderer/src/ui', () => ({
  ConfirmationModal: ({
    isOpen,
    onClose,
    onConfirm,
    title,
    message,
    confirmText,
    cancelText,
    variant,
    isLoading,
  }: {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
    title: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    variant?: string;
    isLoading?: boolean;
  }) => {
    if (!isOpen) return null;
    return (
      <div data-testid="confirmation-modal" role="dialog">
        <h2 data-testid="modal-title">{title}</h2>
        <p data-testid="modal-message">{message}</p>
        <span data-testid="modal-variant">{variant}</span>
        <span data-testid="modal-loading">{isLoading ? 'loading' : 'idle'}</span>
        <button data-testid="cancel-button" onClick={onClose}>
          {cancelText || 'Cancel'}
        </button>
        <button data-testid="confirm-button" onClick={onConfirm}>
          {confirmText || 'Confirm'}
        </button>
      </div>
    );
  },
}));

// Helper to reset store to clean state
const resetStore = () => {
  useUIStore.setState({
    confirmationModalOpen: false,
    confirmationModalLoading: false,
    confirmationOptions: null,
  });
};

describe('GlobalConfirmationModal', () => {
  beforeEach(() => {
    // Reset the store to initial state before each test
    resetStore();
    vi.clearAllMocks();
  });

  afterEach(() => {
    // Cleanup rendered components
    cleanup();
    // Reset store again after each test to ensure clean state
    resetStore();
    vi.restoreAllMocks();
  });

  describe('rendering', () => {
    it('should render nothing when no options are set', () => {
      const { container } = render(<GlobalConfirmationModal />);
      expect(container.firstChild).toBeNull();
    });

    it('should render nothing when modal is closed', () => {
      // Set options but keep modal closed
      useUIStore.setState({
        confirmationModalOpen: false,
        confirmationModalLoading: false,
        confirmationOptions: {
          title: 'Test',
          message: 'Test message',
          onConfirm: vi.fn(),
        },
      });

      render(<GlobalConfirmationModal />);
      expect(screen.queryByTestId('confirmation-modal')).not.toBeInTheDocument();
    });

    it('should render modal when open with options', () => {
      act(() => {
        useUIStore.getState().openConfirmation({
          title: 'Delete Item',
          message: 'Are you sure you want to delete this item?',
          onConfirm: vi.fn(),
        });
      });

      render(<GlobalConfirmationModal />);

      expect(screen.getByTestId('confirmation-modal')).toBeInTheDocument();
      expect(screen.getByTestId('modal-title')).toHaveTextContent('Delete Item');
      expect(screen.getByTestId('modal-message')).toHaveTextContent(
        'Are you sure you want to delete this item?'
      );
    });

    it('should pass all options to ConfirmationModal component', () => {
      act(() => {
        useUIStore.getState().openConfirmation({
          title: 'Custom Title',
          message: 'Custom Message',
          confirmText: 'Yes, delete',
          cancelText: 'No, keep',
          variant: 'danger',
          onConfirm: vi.fn(),
        });
      });

      render(<GlobalConfirmationModal />);

      expect(screen.getByTestId('modal-title')).toHaveTextContent('Custom Title');
      expect(screen.getByTestId('modal-message')).toHaveTextContent('Custom Message');
      expect(screen.getByTestId('confirm-button')).toHaveTextContent('Yes, delete');
      expect(screen.getByTestId('cancel-button')).toHaveTextContent('No, keep');
      expect(screen.getByTestId('modal-variant')).toHaveTextContent('danger');
    });
  });

  describe('loading state', () => {
    it('should pass isLoading=false initially', () => {
      act(() => {
        useUIStore.getState().openConfirmation({
          title: 'Test',
          message: 'Test',
          onConfirm: vi.fn(),
        });
      });

      render(<GlobalConfirmationModal />);

      expect(screen.getByTestId('modal-loading')).toHaveTextContent('idle');
    });

    it('should pass isLoading=true during async confirmation', async () => {
      let resolveConfirm: () => void;
      const asyncConfirm = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveConfirm = resolve;
          })
      );

      act(() => {
        useUIStore.getState().openConfirmation({
          title: 'Async Test',
          message: 'Testing async',
          onConfirm: asyncConfirm,
        });
      });

      const { unmount } = render(<GlobalConfirmationModal />);

      // Start confirmation
      await act(async () => {
        fireEvent.click(screen.getByTestId('confirm-button'));
      });

      // Check loading state
      await waitFor(() => {
        expect(screen.getByTestId('modal-loading')).toHaveTextContent('loading');
      });

      // Resolve the promise and wait for completion
      await act(async () => {
        resolveConfirm!();
      });

      // Ensure store is cleaned up properly after this async test
      expect(useUIStore.getState().confirmationModalOpen).toBe(false);

      // Explicitly unmount to clean up subscriptions
      unmount();
    });
  });

  describe('interactions', () => {
    it('should call closeConfirmation when cancel button is clicked', () => {
      const onCancel = vi.fn();

      act(() => {
        useUIStore.getState().openConfirmation({
          title: 'Test',
          message: 'Test',
          onConfirm: vi.fn(),
          onCancel,
        });
      });

      render(<GlobalConfirmationModal />);

      fireEvent.click(screen.getByTestId('cancel-button'));

      expect(onCancel).toHaveBeenCalledTimes(1);
      expect(useUIStore.getState().confirmationModalOpen).toBe(false);
    });

    it('should call handleConfirm when confirm button is clicked', async () => {
      const onConfirm = vi.fn();

      act(() => {
        useUIStore.getState().openConfirmation({
          title: 'Test',
          message: 'Test',
          onConfirm,
        });
      });

      render(<GlobalConfirmationModal />);

      await act(async () => {
        fireEvent.click(screen.getByTestId('confirm-button'));
      });

      expect(onConfirm).toHaveBeenCalledTimes(1);
    });

    it('should close modal after successful confirmation', async () => {
      const onConfirm = vi.fn();

      act(() => {
        useUIStore.getState().openConfirmation({
          title: 'Test',
          message: 'Test',
          onConfirm,
        });
      });

      render(<GlobalConfirmationModal />);

      expect(screen.getByTestId('confirmation-modal')).toBeInTheDocument();

      await act(async () => {
        fireEvent.click(screen.getByTestId('confirm-button'));
      });

      expect(useUIStore.getState().confirmationModalOpen).toBe(false);
    });
  });

  describe('store integration', () => {
    it('should re-render when store state changes', () => {
      const { rerender } = render(<GlobalConfirmationModal />);

      // Initially closed
      expect(screen.queryByTestId('confirmation-modal')).not.toBeInTheDocument();

      // Open via store action
      act(() => {
        useUIStore.getState().openConfirmation({
          title: 'Dynamic Open',
          message: 'Opened dynamically',
          onConfirm: vi.fn(),
        });
      });

      rerender(<GlobalConfirmationModal />);

      expect(screen.getByTestId('confirmation-modal')).toBeInTheDocument();
      expect(screen.getByTestId('modal-title')).toHaveTextContent('Dynamic Open');
    });

    it('should handle rapid open/close cycles', () => {
      render(<GlobalConfirmationModal />);

      for (let i = 0; i < 5; i++) {
        act(() => {
          useUIStore.getState().openConfirmation({
            title: `Modal ${i}`,
            message: `Message ${i}`,
            onConfirm: vi.fn(),
          });
        });

        act(() => {
          useUIStore.getState().closeConfirmation();
        });
      }

      // Should end up closed
      expect(screen.queryByTestId('confirmation-modal')).not.toBeInTheDocument();
    });

    it('should use selectConfirmationModal selector for state access', () => {
      act(() => {
        useUIStore.getState().openConfirmation({
          title: 'Selector Test',
          message: 'Testing selector usage',
          onConfirm: vi.fn(),
        });
      });

      render(<GlobalConfirmationModal />);

      // If the selector works correctly, the modal should render
      expect(screen.getByTestId('modal-title')).toHaveTextContent('Selector Test');
    });
  });

  describe('variant handling', () => {
    it('should handle danger variant', () => {
      act(() => {
        useUIStore.getState().openConfirmation({
          title: 'Delete',
          message: 'Deleting...',
          variant: 'danger',
          onConfirm: vi.fn(),
        });
      });

      render(<GlobalConfirmationModal />);

      expect(screen.getByTestId('modal-variant')).toHaveTextContent('danger');
    });

    it('should handle warning variant', () => {
      act(() => {
        useUIStore.getState().openConfirmation({
          title: 'Warning',
          message: 'Warning...',
          variant: 'warning',
          onConfirm: vi.fn(),
        });
      });

      render(<GlobalConfirmationModal />);

      expect(screen.getByTestId('modal-variant')).toHaveTextContent('warning');
    });

    it('should handle info variant', () => {
      act(() => {
        useUIStore.getState().openConfirmation({
          title: 'Info',
          message: 'Information...',
          variant: 'info',
          onConfirm: vi.fn(),
        });
      });

      render(<GlobalConfirmationModal />);

      expect(screen.getByTestId('modal-variant')).toHaveTextContent('info');
    });
  });

  describe('accessibility', () => {
    it('should render with role="dialog"', () => {
      act(() => {
        useUIStore.getState().openConfirmation({
          title: 'Accessible Modal',
          message: 'This modal is accessible',
          onConfirm: vi.fn(),
        });
      });

      render(<GlobalConfirmationModal />);

      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
  });

  describe('error handling', () => {
    it('should handle onConfirm that returns a rejected promise', async () => {
      const failingConfirm = vi.fn().mockRejectedValue(new Error('Confirmation failed'));

      act(() => {
        useUIStore.getState().openConfirmation({
          title: 'Error Test',
          message: 'This will fail',
          onConfirm: failingConfirm,
        });
      });

      render(<GlobalConfirmationModal />);

      // The store's handleConfirm catches errors internally and keeps modal open
      await act(async () => {
        fireEvent.click(screen.getByTestId('confirm-button'));
      });

      expect(failingConfirm).toHaveBeenCalled();
      // Modal should stay open on error (store catches error)
      expect(useUIStore.getState().confirmationModalOpen).toBe(true);
      expect(useUIStore.getState().confirmationModalLoading).toBe(false);
    });

    it('should handle undefined onCancel gracefully', () => {
      act(() => {
        useUIStore.getState().openConfirmation({
          title: 'No Cancel Handler',
          message: 'No onCancel provided',
          onConfirm: vi.fn(),
          // onCancel is undefined
        });
      });

      render(<GlobalConfirmationModal />);

      // This should not throw
      expect(() => {
        fireEvent.click(screen.getByTestId('cancel-button'));
      }).not.toThrow();
    });
  });
});
