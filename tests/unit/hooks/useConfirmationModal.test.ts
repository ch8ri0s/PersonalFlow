/**
 * Tests for useConfirmationModal hook
 *
 * This hook provides a simple interface for triggering confirmation modals
 * via the Zustand uiStore. It's a drop-in replacement for the old context-based hook.
 */
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useConfirmationModal } from '../../../src/renderer/src/hooks/ui/useConfirmationModal';
import { useUIStore, selectConfirmationModal } from '../../../src/renderer/src/stores';

describe('useConfirmationModal', () => {
  beforeEach(() => {
    // Reset the store to initial state before each test
    // Note: closeConfirmation calls onCancel if options exist, so we reset directly
    useUIStore.setState({
      confirmationModalOpen: false,
      confirmationModalLoading: false,
      confirmationOptions: null,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('initialization', () => {
    it('should return an object with confirm function', () => {
      const { result } = renderHook(() => useConfirmationModal());

      expect(result.current).toHaveProperty('confirm');
      expect(typeof result.current.confirm).toBe('function');
    });

    it('should return a stable confirm function reference', () => {
      const { result, rerender } = renderHook(() => useConfirmationModal());

      const firstRef = result.current.confirm;
      rerender();
      const secondRef = result.current.confirm;

      expect(firstRef).toBe(secondRef);
    });
  });

  describe('confirm function', () => {
    it('should open confirmation modal with provided options', () => {
      const { result } = renderHook(() => useConfirmationModal());

      const onConfirm = vi.fn();
      act(() => {
        result.current.confirm({
          title: 'Delete Item',
          message: 'Are you sure?',
          confirmText: 'Delete',
          cancelText: 'Cancel',
          variant: 'danger',
          onConfirm,
        });
      });

      const state = useUIStore.getState();
      expect(state.confirmationModalOpen).toBe(true);
      expect(state.confirmationOptions?.title).toBe('Delete Item');
      expect(state.confirmationOptions?.message).toBe('Are you sure?');
      expect(state.confirmationOptions?.confirmText).toBe('Delete');
      expect(state.confirmationOptions?.cancelText).toBe('Cancel');
      expect(state.confirmationOptions?.variant).toBe('danger');
      expect(state.confirmationOptions?.onConfirm).toBe(onConfirm);
    });

    it('should handle all variant types', () => {
      const { result } = renderHook(() => useConfirmationModal());
      const variants = ['danger', 'warning', 'info'] as const;

      variants.forEach((variant) => {
        // Reset before each variant test
        useUIStore.setState({
          confirmationModalOpen: false,
          confirmationModalLoading: false,
          confirmationOptions: null,
        });

        act(() => {
          result.current.confirm({
            title: 'Test',
            message: 'Test message',
            variant,
            onConfirm: vi.fn(),
          });
        });

        expect(useUIStore.getState().confirmationOptions?.variant).toBe(
          variant
        );
      });
    });

    it('should pass onCancel callback when provided', () => {
      const { result } = renderHook(() => useConfirmationModal());

      const onCancel = vi.fn();
      act(() => {
        result.current.confirm({
          title: 'Test',
          message: 'Test',
          onConfirm: vi.fn(),
          onCancel,
        });
      });

      expect(useUIStore.getState().confirmationOptions?.onCancel).toBe(
        onCancel
      );
    });

    it('should work without optional callbacks', () => {
      const { result } = renderHook(() => useConfirmationModal());

      act(() => {
        result.current.confirm({
          title: 'Minimal Test',
          message: 'Minimal message',
          onConfirm: vi.fn(),
        });
      });

      const state = useUIStore.getState();
      expect(state.confirmationModalOpen).toBe(true);
      expect(state.confirmationOptions?.title).toBe('Minimal Test');
      expect(state.confirmationOptions?.onCancel).toBeUndefined();
    });
  });

  describe('integration with store', () => {
    it('should open modal via openConfirmation store action', () => {
      const { result } = renderHook(() => useConfirmationModal());

      // Verify modal starts closed
      expect(useUIStore.getState().confirmationModalOpen).toBe(false);

      act(() => {
        result.current.confirm({
          title: 'Integration Test',
          message: 'Testing store integration',
          onConfirm: vi.fn(),
        });
      });

      // Verify modal is now open
      expect(useUIStore.getState().confirmationModalOpen).toBe(true);
    });

    it('should be closable via closeConfirmation store action', () => {
      const { result } = renderHook(() => useConfirmationModal());

      act(() => {
        result.current.confirm({
          title: 'Test',
          message: 'Test',
          onConfirm: vi.fn(),
        });
      });

      expect(useUIStore.getState().confirmationModalOpen).toBe(true);

      act(() => {
        useUIStore.getState().closeConfirmation();
      });

      expect(useUIStore.getState().confirmationModalOpen).toBe(false);
    });

    it('should allow multiple sequential confirms', () => {
      const { result } = renderHook(() => useConfirmationModal());

      const onConfirm1 = vi.fn();
      const onConfirm2 = vi.fn();

      // First confirmation
      act(() => {
        result.current.confirm({
          title: 'First',
          message: 'First message',
          onConfirm: onConfirm1,
        });
      });

      expect(useUIStore.getState().confirmationOptions?.title).toBe(
        'First'
      );

      // Close it
      act(() => {
        useUIStore.getState().closeConfirmation();
      });

      // Second confirmation
      act(() => {
        result.current.confirm({
          title: 'Second',
          message: 'Second message',
          onConfirm: onConfirm2,
        });
      });

      expect(useUIStore.getState().confirmationOptions?.title).toBe(
        'Second'
      );
      expect(useUIStore.getState().confirmationOptions?.onConfirm).toBe(
        onConfirm2
      );
    });
  });

  describe('handleConfirm store action', () => {
    it('should call onConfirm callback when handleConfirm is invoked', async () => {
      const { result } = renderHook(() => useConfirmationModal());

      const onConfirm = vi.fn();
      act(() => {
        result.current.confirm({
          title: 'Test',
          message: 'Test',
          onConfirm,
        });
      });

      await act(async () => {
        await useUIStore.getState().handleConfirm();
      });

      expect(onConfirm).toHaveBeenCalledTimes(1);
    });

    it('should close modal after successful onConfirm', async () => {
      const { result } = renderHook(() => useConfirmationModal());

      const onConfirm = vi.fn();
      act(() => {
        result.current.confirm({
          title: 'Test',
          message: 'Test',
          onConfirm,
        });
      });

      expect(useUIStore.getState().confirmationModalOpen).toBe(true);

      await act(async () => {
        await useUIStore.getState().handleConfirm();
      });

      expect(useUIStore.getState().confirmationModalOpen).toBe(false);
    });

    it('should handle async onConfirm callbacks', async () => {
      const { result } = renderHook(() => useConfirmationModal());

      let resolved = false;
      const asyncOnConfirm = vi.fn(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        resolved = true;
      });

      act(() => {
        result.current.confirm({
          title: 'Async Test',
          message: 'Testing async callback',
          onConfirm: asyncOnConfirm,
        });
      });

      await act(async () => {
        await useUIStore.getState().handleConfirm();
      });

      expect(asyncOnConfirm).toHaveBeenCalledTimes(1);
      expect(resolved).toBe(true);
    });

    it('should set isLoading during async onConfirm', async () => {
      const { result } = renderHook(() => useConfirmationModal());

      let checkLoadingDuringExecution = false;
      const asyncOnConfirm = vi.fn(async () => {
        // Check loading state during execution
        checkLoadingDuringExecution =
          useUIStore.getState().confirmationModalLoading;
        await new Promise((resolve) => setTimeout(resolve, 10));
      });

      act(() => {
        result.current.confirm({
          title: 'Loading Test',
          message: 'Testing loading state',
          onConfirm: asyncOnConfirm,
        });
      });

      expect(useUIStore.getState().confirmationModalLoading).toBe(false);

      await act(async () => {
        await useUIStore.getState().handleConfirm();
      });

      expect(checkLoadingDuringExecution).toBe(true);
      expect(useUIStore.getState().confirmationModalLoading).toBe(false);
    });
  });

  describe('closeConfirmation action', () => {
    it('should call onCancel when closing', () => {
      const { result } = renderHook(() => useConfirmationModal());

      const onCancel = vi.fn();
      act(() => {
        result.current.confirm({
          title: 'Test',
          message: 'Test',
          onConfirm: vi.fn(),
          onCancel,
        });
      });

      act(() => {
        useUIStore.getState().closeConfirmation();
      });

      expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it('should not throw if onCancel is not provided', () => {
      const { result } = renderHook(() => useConfirmationModal());

      act(() => {
        result.current.confirm({
          title: 'Test',
          message: 'Test',
          onConfirm: vi.fn(),
          // No onCancel provided
        });
      });

      expect(() => {
        act(() => {
          useUIStore.getState().closeConfirmation();
        });
      }).not.toThrow();
    });

    it('should clear options after closing', () => {
      const { result } = renderHook(() => useConfirmationModal());

      act(() => {
        result.current.confirm({
          title: 'Test',
          message: 'Test',
          onConfirm: vi.fn(),
        });
      });

      expect(useUIStore.getState().confirmationOptions).not.toBeNull();

      act(() => {
        useUIStore.getState().closeConfirmation();
      });

      expect(useUIStore.getState().confirmationOptions).toBeNull();
    });
  });

  describe('edge cases', () => {
    it('should handle empty strings in options', () => {
      const { result } = renderHook(() => useConfirmationModal());

      act(() => {
        result.current.confirm({
          title: '',
          message: '',
          confirmText: '',
          cancelText: '',
          onConfirm: vi.fn(),
        });
      });

      const state = useUIStore.getState();
      expect(state.confirmationModalOpen).toBe(true);
      expect(state.confirmationOptions?.title).toBe('');
      expect(state.confirmationOptions?.message).toBe('');
    });

    it('should handle very long text in options', () => {
      const { result } = renderHook(() => useConfirmationModal());

      const longText = 'A'.repeat(10000);
      act(() => {
        result.current.confirm({
          title: longText,
          message: longText,
          onConfirm: vi.fn(),
        });
      });

      const state = useUIStore.getState();
      expect(state.confirmationOptions?.title).toBe(longText);
      expect(state.confirmationOptions?.message).toBe(longText);
    });

    it('should handle special characters in text', () => {
      const { result } = renderHook(() => useConfirmationModal());

      const specialText = '<script>alert("XSS")</script> & "quotes" \'single\'';
      act(() => {
        result.current.confirm({
          title: specialText,
          message: specialText,
          onConfirm: vi.fn(),
        });
      });

      const state = useUIStore.getState();
      expect(state.confirmationOptions?.title).toBe(specialText);
      expect(state.confirmationOptions?.message).toBe(specialText);
    });

    it('should handle onConfirm that throws an error', async () => {
      const { result } = renderHook(() => useConfirmationModal());

      const onConfirm = vi.fn(() => {
        throw new Error('Test error');
      });

      act(() => {
        result.current.confirm({
          title: 'Error Test',
          message: 'Testing error handling',
          onConfirm,
        });
      });

      // handleConfirm catches errors and keeps modal open
      await act(async () => {
        await useUIStore.getState().handleConfirm();
      });

      // Modal should stay open on error (store catches error)
      expect(useUIStore.getState().confirmationModalOpen).toBe(true);
      expect(useUIStore.getState().confirmationModalLoading).toBe(false);

      // Modal should still be closable manually
      act(() => {
        useUIStore.getState().closeConfirmation();
      });

      expect(useUIStore.getState().confirmationModalOpen).toBe(false);
    });

    it('should handle rapid successive confirms', () => {
      const { result } = renderHook(() => useConfirmationModal());

      // Rapidly open multiple modals
      for (let i = 0; i < 10; i++) {
        act(() => {
          result.current.confirm({
            title: `Modal ${i}`,
            message: `Message ${i}`,
            onConfirm: vi.fn(),
          });
        });
      }

      // Only the last one should be shown
      const state = useUIStore.getState();
      expect(state.confirmationOptions?.title).toBe('Modal 9');
    });
  });

  describe('selectConfirmationModal selector', () => {
    it('should provide isOpen, isLoading, and options', () => {
      const { result } = renderHook(() => useConfirmationModal());

      act(() => {
        result.current.confirm({
          title: 'Selector Test',
          message: 'Testing selector',
          onConfirm: vi.fn(),
        });
      });

      // Test the selector function which transforms flat properties to nested structure
      const state = selectConfirmationModal(useUIStore.getState());
      expect(state).toHaveProperty('isOpen');
      expect(state).toHaveProperty('isLoading');
      expect(state).toHaveProperty('options');
    });
  });
});
