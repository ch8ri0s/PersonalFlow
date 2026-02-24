/**
 * useContactUndoKeyboard Hook Tests
 * Tests for the keyboard shortcut handler for undo functionality
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useContactUndoKeyboard } from '../../../src/renderer/src/hooks/contacts/useContactUndoKeyboard';

// Mock toast hook
const mockToast = {
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
};

vi.mock('../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => mockToast,
}));

describe('useContactUndoKeyboard', () => {
  let mockCanUndo: ReturnType<typeof vi.fn>;
  let mockUndo: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCanUndo = vi.fn().mockReturnValue(false);
    mockUndo = vi.fn().mockResolvedValue(true);
  });

  afterEach(() => {
    // Clean up any event listeners
    document.body.innerHTML = '';
  });

  const dispatchKeyboardEvent = (options: {
    key: string;
    metaKey?: boolean;
    ctrlKey?: boolean;
    shiftKey?: boolean;
    target?: HTMLElement;
  }) => {
    const event = new KeyboardEvent('keydown', {
      key: options.key,
      metaKey: options.metaKey ?? false,
      ctrlKey: options.ctrlKey ?? false,
      shiftKey: options.shiftKey ?? false,
      bubbles: true,
      cancelable: true,
    });

    // Set target if provided
    if (options.target) {
      Object.defineProperty(event, 'target', {
        value: options.target,
        writable: false,
      });
    }

    document.dispatchEvent(event);
    return event;
  };

  describe('keyboard shortcut detection', () => {
    it('should trigger undo on Cmd+Z (Mac)', async () => {
      // Mock Mac platform
      Object.defineProperty(navigator, 'platform', {
        value: 'MacIntel',
        configurable: true,
      });

      mockCanUndo.mockReturnValue(true);

      renderHook(() =>
        useContactUndoKeyboard({
          canUndo: mockCanUndo,
          undo: mockUndo,
        })
      );

      await act(async () => {
        dispatchKeyboardEvent({ key: 'z', metaKey: true });
      });

      expect(mockUndo).toHaveBeenCalled();
    });

    it('should trigger undo on Ctrl+Z (Windows)', async () => {
      // Mock Windows platform
      Object.defineProperty(navigator, 'platform', {
        value: 'Win32',
        configurable: true,
      });

      mockCanUndo.mockReturnValue(true);

      renderHook(() =>
        useContactUndoKeyboard({
          canUndo: mockCanUndo,
          undo: mockUndo,
        })
      );

      await act(async () => {
        dispatchKeyboardEvent({ key: 'z', ctrlKey: true });
      });

      expect(mockUndo).toHaveBeenCalled();
    });

    it('should not trigger on Cmd+Shift+Z (redo)', async () => {
      Object.defineProperty(navigator, 'platform', {
        value: 'MacIntel',
        configurable: true,
      });

      mockCanUndo.mockReturnValue(true);

      renderHook(() =>
        useContactUndoKeyboard({
          canUndo: mockCanUndo,
          undo: mockUndo,
        })
      );

      await act(async () => {
        dispatchKeyboardEvent({ key: 'z', metaKey: true, shiftKey: true });
      });

      expect(mockUndo).not.toHaveBeenCalled();
    });

    it('should not trigger on plain Z key', async () => {
      mockCanUndo.mockReturnValue(true);

      renderHook(() =>
        useContactUndoKeyboard({
          canUndo: mockCanUndo,
          undo: mockUndo,
        })
      );

      await act(async () => {
        dispatchKeyboardEvent({ key: 'z' });
      });

      expect(mockUndo).not.toHaveBeenCalled();
    });

    it('should not trigger on other keys', async () => {
      mockCanUndo.mockReturnValue(true);

      renderHook(() =>
        useContactUndoKeyboard({
          canUndo: mockCanUndo,
          undo: mockUndo,
        })
      );

      await act(async () => {
        dispatchKeyboardEvent({ key: 'a', metaKey: true });
      });

      expect(mockUndo).not.toHaveBeenCalled();
    });
  });

  describe('undo availability check', () => {
    it('should not trigger undo when canUndo returns false', async () => {
      Object.defineProperty(navigator, 'platform', {
        value: 'MacIntel',
        configurable: true,
      });

      mockCanUndo.mockReturnValue(false);

      renderHook(() =>
        useContactUndoKeyboard({
          canUndo: mockCanUndo,
          undo: mockUndo,
        })
      );

      await act(async () => {
        dispatchKeyboardEvent({ key: 'z', metaKey: true });
      });

      expect(mockUndo).not.toHaveBeenCalled();
    });
  });

  describe('input field exclusion', () => {
    it('should not intercept undo in input elements', async () => {
      Object.defineProperty(navigator, 'platform', {
        value: 'MacIntel',
        configurable: true,
      });

      mockCanUndo.mockReturnValue(true);

      renderHook(() =>
        useContactUndoKeyboard({
          canUndo: mockCanUndo,
          undo: mockUndo,
        })
      );

      // Create and focus an input
      const input = document.createElement('input');
      document.body.appendChild(input);
      input.focus();

      await act(async () => {
        dispatchKeyboardEvent({ key: 'z', metaKey: true, target: input });
      });

      // Should NOT call undo - let browser handle native undo
      expect(mockUndo).not.toHaveBeenCalled();
    });

    it('should not intercept undo in textarea elements', async () => {
      Object.defineProperty(navigator, 'platform', {
        value: 'MacIntel',
        configurable: true,
      });

      mockCanUndo.mockReturnValue(true);

      renderHook(() =>
        useContactUndoKeyboard({
          canUndo: mockCanUndo,
          undo: mockUndo,
        })
      );

      // Create and focus a textarea
      const textarea = document.createElement('textarea');
      document.body.appendChild(textarea);
      textarea.focus();

      await act(async () => {
        dispatchKeyboardEvent({ key: 'z', metaKey: true, target: textarea });
      });

      expect(mockUndo).not.toHaveBeenCalled();
    });
  });

  describe('enabled/disabled state', () => {
    it('should not listen when enabled is false', async () => {
      Object.defineProperty(navigator, 'platform', {
        value: 'MacIntel',
        configurable: true,
      });

      mockCanUndo.mockReturnValue(true);

      renderHook(() =>
        useContactUndoKeyboard({
          canUndo: mockCanUndo,
          undo: mockUndo,
          enabled: false,
        })
      );

      await act(async () => {
        dispatchKeyboardEvent({ key: 'z', metaKey: true });
      });

      expect(mockUndo).not.toHaveBeenCalled();
    });

    it('should listen when enabled is true (default)', async () => {
      Object.defineProperty(navigator, 'platform', {
        value: 'MacIntel',
        configurable: true,
      });

      mockCanUndo.mockReturnValue(true);

      renderHook(() =>
        useContactUndoKeyboard({
          canUndo: mockCanUndo,
          undo: mockUndo,
        })
      );

      await act(async () => {
        dispatchKeyboardEvent({ key: 'z', metaKey: true });
      });

      expect(mockUndo).toHaveBeenCalled();
    });
  });

  describe('toast feedback', () => {
    it('should show warning when undo returns false', async () => {
      Object.defineProperty(navigator, 'platform', {
        value: 'MacIntel',
        configurable: true,
      });

      mockCanUndo.mockReturnValue(true);
      mockUndo.mockResolvedValue(false);

      renderHook(() =>
        useContactUndoKeyboard({
          canUndo: mockCanUndo,
          undo: mockUndo,
        })
      );

      await act(async () => {
        dispatchKeyboardEvent({ key: 'z', metaKey: true });
      });

      expect(mockToast.warning).toHaveBeenCalledWith('Nothing to undo');
    });

    it('should not show warning when undo succeeds', async () => {
      Object.defineProperty(navigator, 'platform', {
        value: 'MacIntel',
        configurable: true,
      });

      mockCanUndo.mockReturnValue(true);
      mockUndo.mockResolvedValue(true);

      renderHook(() =>
        useContactUndoKeyboard({
          canUndo: mockCanUndo,
          undo: mockUndo,
        })
      );

      await act(async () => {
        dispatchKeyboardEvent({ key: 'z', metaKey: true });
      });

      expect(mockToast.warning).not.toHaveBeenCalled();
    });
  });

  describe('cleanup', () => {
    it('should remove event listener on unmount', async () => {
      Object.defineProperty(navigator, 'platform', {
        value: 'MacIntel',
        configurable: true,
      });

      mockCanUndo.mockReturnValue(true);

      const { unmount } = renderHook(() =>
        useContactUndoKeyboard({
          canUndo: mockCanUndo,
          undo: mockUndo,
        })
      );

      unmount();

      await act(async () => {
        dispatchKeyboardEvent({ key: 'z', metaKey: true });
      });

      expect(mockUndo).not.toHaveBeenCalled();
    });
  });
});
