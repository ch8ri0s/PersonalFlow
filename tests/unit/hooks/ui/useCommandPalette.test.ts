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
 *
 * Story 86.4: ⌘K moved to the shell's `useShellShortcuts`; this hook only
 * reads and writes the slice.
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

  describe('no keyboard listener (Story 86.4)', () => {
    // ⌘K is the shell's (`useShellShortcuts`); its cases moved to
    // useShellShortcuts.test.ts.
    it('registers no keydown listener', () => {
      const addEventListenerSpy = vi.spyOn(window, 'addEventListener');

      renderHook(() => useCommandPalette());

      expect(
        addEventListenerSpy.mock.calls.filter(([type]) => type === 'keydown')
      ).toHaveLength(0);
    });

    it('does not toggle the slice on Cmd+K', () => {
      renderHook(() => useCommandPalette());

      const event = pressKey({ key: 'k', metaKey: true });

      expect(sliceOpen()).toBe(false);
      expect(event.defaultPrevented).toBe(false);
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
