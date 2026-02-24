/**
 * useCommandPalette Hook Tests
 *
 * Story 3.3: Cmd+K Command Palette
 * - AC #1: Cmd+K (or Ctrl+K on Windows) opens command palette
 * - AC #4: Escape closes command palette
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCommandPalette } from '../../../../src/renderer/src/hooks/ui/useCommandPalette';

describe('useCommandPalette', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('initial state', () => {
    it('should start with closed state by default', () => {
      const { result } = renderHook(() => useCommandPalette());

      expect(result.current.isOpen).toBe(false);
    });

    it('should start with open state when initialOpen is true', () => {
      const { result } = renderHook(() =>
        useCommandPalette({ initialOpen: true })
      );

      expect(result.current.isOpen).toBe(true);
    });
  });

  describe('open/close/toggle functions', () => {
    it('should open the palette when open() is called', () => {
      const { result } = renderHook(() => useCommandPalette());

      act(() => {
        result.current.open();
      });

      expect(result.current.isOpen).toBe(true);
    });

    it('should close the palette when close() is called', () => {
      const { result } = renderHook(() =>
        useCommandPalette({ initialOpen: true })
      );

      act(() => {
        result.current.close();
      });

      expect(result.current.isOpen).toBe(false);
    });

    it('should toggle the palette state when toggle() is called', () => {
      const { result } = renderHook(() => useCommandPalette());

      expect(result.current.isOpen).toBe(false);

      act(() => {
        result.current.toggle();
      });
      expect(result.current.isOpen).toBe(true);

      act(() => {
        result.current.toggle();
      });
      expect(result.current.isOpen).toBe(false);
    });

    it('should set open state directly with setOpen()', () => {
      const { result } = renderHook(() => useCommandPalette());

      act(() => {
        result.current.setOpen(true);
      });
      expect(result.current.isOpen).toBe(true);

      act(() => {
        result.current.setOpen(false);
      });
      expect(result.current.isOpen).toBe(false);
    });
  });

  describe('callbacks', () => {
    it('should call onOpen callback when palette opens', () => {
      const onOpen = vi.fn();
      const { result } = renderHook(() => useCommandPalette({ onOpen }));

      act(() => {
        result.current.open();
      });

      expect(onOpen).toHaveBeenCalledTimes(1);
    });

    it('should call onClose callback when palette closes', () => {
      const onClose = vi.fn();
      const { result } = renderHook(() =>
        useCommandPalette({ initialOpen: true, onClose })
      );

      act(() => {
        result.current.close();
      });

      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('should call appropriate callback when toggle() changes state', () => {
      const onOpen = vi.fn();
      const onClose = vi.fn();
      const { result } = renderHook(() =>
        useCommandPalette({ onOpen, onClose })
      );

      act(() => {
        result.current.toggle();
      });
      expect(onOpen).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(0);

      act(() => {
        result.current.toggle();
      });
      expect(onOpen).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('should call appropriate callback when setOpen() changes state', () => {
      const onOpen = vi.fn();
      const onClose = vi.fn();
      const { result } = renderHook(() =>
        useCommandPalette({ onOpen, onClose })
      );

      act(() => {
        result.current.setOpen(true);
      });
      expect(onOpen).toHaveBeenCalledTimes(1);

      act(() => {
        result.current.setOpen(false);
      });
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  describe('keyboard shortcut (Cmd+K / Ctrl+K)', () => {
    it('should toggle palette on Cmd+K (metaKey)', () => {
      const { result } = renderHook(() => useCommandPalette());

      expect(result.current.isOpen).toBe(false);

      act(() => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'k',
            metaKey: true,
            bubbles: true,
          })
        );
      });

      expect(result.current.isOpen).toBe(true);
    });

    it('should toggle palette on Ctrl+K (ctrlKey)', () => {
      const { result } = renderHook(() => useCommandPalette());

      expect(result.current.isOpen).toBe(false);

      act(() => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'k',
            ctrlKey: true,
            bubbles: true,
          })
        );
      });

      expect(result.current.isOpen).toBe(true);
    });

    it('should close palette on second Cmd+K press', () => {
      const { result } = renderHook(() => useCommandPalette());

      act(() => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'k',
            metaKey: true,
            bubbles: true,
          })
        );
      });
      expect(result.current.isOpen).toBe(true);

      act(() => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'k',
            metaKey: true,
            bubbles: true,
          })
        );
      });
      expect(result.current.isOpen).toBe(false);
    });

    it('should not toggle on K without modifier key', () => {
      const { result } = renderHook(() => useCommandPalette());

      act(() => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'k',
            bubbles: true,
          })
        );
      });

      expect(result.current.isOpen).toBe(false);
    });

    it('should not toggle on Cmd+other key', () => {
      const { result } = renderHook(() => useCommandPalette());

      act(() => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'j',
            metaKey: true,
            bubbles: true,
          })
        );
      });

      expect(result.current.isOpen).toBe(false);
    });

    it('should prevent default on Cmd+K', () => {
      renderHook(() => useCommandPalette());

      const event = new KeyboardEvent('keydown', {
        key: 'k',
        metaKey: true,
        bubbles: true,
        cancelable: true,
      });
      const preventDefaultSpy = vi.spyOn(event, 'preventDefault');

      act(() => {
        window.dispatchEvent(event);
      });

      expect(preventDefaultSpy).toHaveBeenCalled();
    });
  });

  describe('cleanup', () => {
    it('should remove event listener on unmount', () => {
      const removeEventListenerSpy = vi.spyOn(window, 'removeEventListener');

      const { unmount } = renderHook(() => useCommandPalette());
      unmount();

      expect(removeEventListenerSpy).toHaveBeenCalledWith(
        'keydown',
        expect.any(Function)
      );
    });
  });

  describe('memoization', () => {
    it('should return stable function references', () => {
      const { result, rerender } = renderHook(() => useCommandPalette());

      const { open: open1, close: close1, toggle: toggle1 } = result.current;

      rerender();

      const { open: open2, close: close2, toggle: toggle2 } = result.current;

      expect(open1).toBe(open2);
      expect(close1).toBe(close2);
      expect(toggle1).toBe(toggle2);
    });
  });
});
