/**
 * useCommandPalette Hook Tests
 *
 * Story 3.3: Cmd+K Command Palette
 * - AC #1: Cmd+K (or Ctrl+K on Windows) opens command palette
 * - AC #4: Escape closes command palette
 *
 * Story 86.2: the open state lives in `modalSlice.commandPaletteOpen`, so every
 * caller (Classic content-area trigger, Graph-mode palette, ⌘K) reads and
 * writes the same state.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCommandPalette } from '../../../../src/renderer/src/hooks/ui/useCommandPalette';
import {
  selectModalOpen,
  useUIStore,
} from '../../../../src/renderer/src/stores/uiStore';

const sliceOpen = () => useUIStore.getState().commandPaletteOpen;

const pressKey = (init: KeyboardEventInit): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
};

describe('useCommandPalette', () => {
  beforeEach(() => {
    useUIStore.setState({ commandPaletteOpen: false, modalCount: 0 });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('state lives in the slice', () => {
    it('starts closed', () => {
      const { result } = renderHook(() => useCommandPalette());

      expect(result.current.isOpen).toBe(false);
      expect(sliceOpen()).toBe(false);
    });

    it('open() and close() write commandPaletteOpen', () => {
      const { result } = renderHook(() => useCommandPalette());

      act(() => {
        result.current.open();
      });
      expect(sliceOpen()).toBe(true);
      expect(result.current.isOpen).toBe(true);

      act(() => {
        result.current.close();
      });
      expect(sliceOpen()).toBe(false);
      expect(result.current.isOpen).toBe(false);
    });

    it('toggle() flips commandPaletteOpen', () => {
      const { result } = renderHook(() => useCommandPalette());

      act(() => {
        result.current.toggle();
      });
      expect(sliceOpen()).toBe(true);

      act(() => {
        result.current.toggle();
      });
      expect(sliceOpen()).toBe(false);
    });

    it('setOpen() writes the given value', () => {
      const { result } = renderHook(() => useCommandPalette());

      act(() => {
        result.current.setOpen(true);
      });
      expect(sliceOpen()).toBe(true);
      expect(result.current.isOpen).toBe(true);

      act(() => {
        result.current.setOpen(false);
      });
      expect(sliceOpen()).toBe(false);
      expect(result.current.isOpen).toBe(false);
    });

    it('reflects a slice write made elsewhere', () => {
      const { result } = renderHook(() => useCommandPalette());

      act(() => {
        useUIStore.getState().setCommandPaletteOpen(true);
      });

      expect(result.current.isOpen).toBe(true);
    });

    it('two instances share one state (Classic trigger + Graph palette)', () => {
      const classic = renderHook(() => useCommandPalette());
      const graph = renderHook(() => useCommandPalette());

      act(() => {
        classic.result.current.setOpen(true);
      });
      expect(graph.result.current.isOpen).toBe(true);

      act(() => {
        graph.result.current.setOpen(false);
      });
      expect(classic.result.current.isOpen).toBe(false);
      expect(sliceOpen()).toBe(false);
    });

    it('an open palette makes selectModalOpen true', () => {
      const { result } = renderHook(() => useCommandPalette());

      act(() => {
        result.current.open();
      });

      expect(useUIStore.getState().modalCount).toBe(0);
      expect(selectModalOpen(useUIStore.getState())).toBe(true);
    });
  });

  describe('keyboard shortcut (Cmd+K / Ctrl+K)', () => {
    it('toggles the slice on Cmd+K (metaKey)', () => {
      const { result } = renderHook(() => useCommandPalette());

      pressKey({ key: 'k', metaKey: true });

      expect(sliceOpen()).toBe(true);
      expect(result.current.isOpen).toBe(true);
    });

    it('toggles the slice on Ctrl+K (ctrlKey)', () => {
      renderHook(() => useCommandPalette());

      pressKey({ key: 'k', ctrlKey: true });

      expect(sliceOpen()).toBe(true);
    });

    it('closes the palette on a second Cmd+K press', () => {
      renderHook(() => useCommandPalette());

      pressKey({ key: 'k', metaKey: true });
      expect(sliceOpen()).toBe(true);

      pressKey({ key: 'k', metaKey: true });
      expect(sliceOpen()).toBe(false);
    });

    it('closes a palette opened by the trigger', () => {
      const { result } = renderHook(() => useCommandPalette());
      act(() => {
        result.current.setOpen(true);
      });

      pressKey({ key: 'k', metaKey: true });

      expect(sliceOpen()).toBe(false);
    });

    it('does not toggle on K without a modifier key', () => {
      renderHook(() => useCommandPalette());

      pressKey({ key: 'k' });

      expect(sliceOpen()).toBe(false);
    });

    it('does not toggle on Cmd+other key', () => {
      renderHook(() => useCommandPalette());

      pressKey({ key: 'j', metaKey: true });

      expect(sliceOpen()).toBe(false);
    });

    it('prevents default on Cmd+K only', () => {
      renderHook(() => useCommandPalette());

      expect(pressKey({ key: 'k', metaKey: true }).defaultPrevented).toBe(true);
      expect(pressKey({ key: 'j', metaKey: true }).defaultPrevented).toBe(
        false
      );
    });
  });

  describe('cleanup', () => {
    it('stops listening for Cmd+K after unmount', () => {
      const { unmount } = renderHook(() => useCommandPalette());
      unmount();

      pressKey({ key: 'k', metaKey: true });

      expect(sliceOpen()).toBe(false);
    });

    it('removes the keydown listener on unmount', () => {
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
    it('returns stable function references and a stable object', () => {
      const { result, rerender } = renderHook(() => useCommandPalette());

      const first = result.current;
      rerender();
      const second = result.current;

      expect(second).toBe(first);
      expect(second.open).toBe(first.open);
      expect(second.close).toBe(first.close);
      expect(second.toggle).toBe(first.toggle);
      expect(second.setOpen).toBe(first.setOpen);
    });
  });
});
