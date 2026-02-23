// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useGraphModeKeyboard } from '../useGraphModeKeyboard';
import { useUIStore } from '../../../stores/uiStore';

/**
 * useGraphModeKeyboard hook tests
 *
 * Tests keyboard shortcut handling for graph mode:
 * - Escape: close overlays in priority order (search > nodeDetail > filter)
 * - F: toggle filter panel
 * - Backspace: clear center entity
 * - Input guard: keys other than Escape are ignored while in editable elements
 */

// Helper to fire a keyboard event on the window
const fireKey = (
  key: string,
  options: Partial<KeyboardEvent> = {}
): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...options,
  });
  window.dispatchEvent(event);
  return event;
};

// Helper to fire a keyboard event with an input element as the target
const fireKeyOnInput = (
  key: string,
  options: Partial<KeyboardEvent> = {}
): void => {
  const input = document.createElement('input');
  document.body.appendChild(input);
  input.focus();

  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...options,
  });

  // Override the target to be the input element
  Object.defineProperty(event, 'target', { value: input, writable: false });
  window.dispatchEvent(event);

  document.body.removeChild(input);
};

// Reset the store to a known state before each test
const resetStore = () => {
  useUIStore.setState({
    viewMode: 'graph',
    lastClassicRoute: '/contacts',
    graphMode: {
      centerEntityId: null,
      selectedNodeId: null,
      zoom: 1,
      searchOverlayOpen: false,
      filterPanelOpen: false,
      nodeDetailOpen: false,
      degrees: 2,
      selectedRelations: [],
    },
  });
};

describe('useGraphModeKeyboard', () => {
  beforeEach(() => {
    resetStore();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  // ---------------------------------------------------------------------------
  // Escape key - priority order
  // ---------------------------------------------------------------------------

  describe('Escape key', () => {
    it('should close search overlay first when it is open', () => {
      useUIStore.getState().openGraphSearch();
      useUIStore.getState().toggleGraphFilter();
      useUIStore.getState().openNodeDetail('node-1');

      const { unmount } = renderHook(() => useGraphModeKeyboard());

      act(() => {
        fireKey('Escape');
      });

      const gm = useUIStore.getState().graphMode;
      // Search should be closed, others should remain open
      expect(gm.searchOverlayOpen).toBe(false);
      expect(gm.filterPanelOpen).toBe(true);
      expect(gm.nodeDetailOpen).toBe(true);

      unmount();
    });

    it('should close node detail when search is closed but node detail is open', () => {
      useUIStore.getState().openNodeDetail('node-1');
      useUIStore.getState().toggleGraphFilter();

      const { unmount } = renderHook(() => useGraphModeKeyboard());

      act(() => {
        fireKey('Escape');
      });

      const gm = useUIStore.getState().graphMode;
      expect(gm.searchOverlayOpen).toBe(false);
      expect(gm.nodeDetailOpen).toBe(false);
      expect(gm.selectedNodeId).toBeNull();
      // Filter should remain open (lower priority)
      expect(gm.filterPanelOpen).toBe(true);

      unmount();
    });

    it('should toggle filter panel closed when only filter is open', () => {
      useUIStore.getState().toggleGraphFilter();

      const { unmount } = renderHook(() => useGraphModeKeyboard());

      act(() => {
        fireKey('Escape');
      });

      expect(useUIStore.getState().graphMode.filterPanelOpen).toBe(false);

      unmount();
    });

    it('should call closeAllGraphOverlays when no specific overlay is open', () => {
      const { unmount } = renderHook(() => useGraphModeKeyboard());

      // No overlays are open; Escape should still call closeAllGraphOverlays (no-op but safe)
      act(() => {
        fireKey('Escape');
      });

      const gm = useUIStore.getState().graphMode;
      expect(gm.searchOverlayOpen).toBe(false);
      expect(gm.filterPanelOpen).toBe(false);
      expect(gm.nodeDetailOpen).toBe(false);

      unmount();
    });

    it('should still handle Escape when typing in an input element', () => {
      useUIStore.getState().openGraphSearch();

      const { unmount } = renderHook(() => useGraphModeKeyboard());

      act(() => {
        fireKeyOnInput('Escape');
      });

      expect(useUIStore.getState().graphMode.searchOverlayOpen).toBe(false);

      unmount();
    });
  });

  // ---------------------------------------------------------------------------
  // F key - toggle filter
  // ---------------------------------------------------------------------------

  describe('F key', () => {
    it('should not toggle filter panel for lowercase f (F key shortcut removed)', () => {
      const { unmount } = renderHook(() => useGraphModeKeyboard());

      act(() => {
        fireKey('f');
      });

      expect(useUIStore.getState().graphMode.filterPanelOpen).toBe(false);

      unmount();
    });

    it('should not change filter panel state when already open (F key shortcut removed)', () => {
      useUIStore.getState().toggleGraphFilter();

      const { unmount } = renderHook(() => useGraphModeKeyboard());

      act(() => {
        fireKey('f');
      });

      expect(useUIStore.getState().graphMode.filterPanelOpen).toBe(true);

      unmount();
    });

    it('should not toggle filter for uppercase F (F key shortcut removed)', () => {
      const { unmount } = renderHook(() => useGraphModeKeyboard());

      act(() => {
        fireKey('F');
      });

      expect(useUIStore.getState().graphMode.filterPanelOpen).toBe(false);

      unmount();
    });

    it('should not toggle filter when metaKey is held (Cmd+F)', () => {
      const { unmount } = renderHook(() => useGraphModeKeyboard());

      act(() => {
        fireKey('f', { metaKey: true });
      });

      expect(useUIStore.getState().graphMode.filterPanelOpen).toBe(false);

      unmount();
    });

    it('should not toggle filter when ctrlKey is held (Ctrl+F)', () => {
      const { unmount } = renderHook(() => useGraphModeKeyboard());

      act(() => {
        fireKey('f', { ctrlKey: true });
      });

      expect(useUIStore.getState().graphMode.filterPanelOpen).toBe(false);

      unmount();
    });

    it('should not toggle filter when altKey is held (Alt+F)', () => {
      const { unmount } = renderHook(() => useGraphModeKeyboard());

      act(() => {
        fireKey('f', { altKey: true });
      });

      expect(useUIStore.getState().graphMode.filterPanelOpen).toBe(false);

      unmount();
    });

    it('should not toggle filter when typing in an input', () => {
      const { unmount } = renderHook(() => useGraphModeKeyboard());

      act(() => {
        fireKeyOnInput('f');
      });

      expect(useUIStore.getState().graphMode.filterPanelOpen).toBe(false);

      unmount();
    });
  });

  // ---------------------------------------------------------------------------
  // Backspace key - clear center entity
  // ---------------------------------------------------------------------------

  describe('Backspace key', () => {
    it('should clear center entity', () => {
      useUIStore.getState().setGraphCenterEntity('entity-1');

      const { unmount } = renderHook(() => useGraphModeKeyboard());

      act(() => {
        fireKey('Backspace');
      });

      expect(useUIStore.getState().graphMode.centerEntityId).toBeNull();

      unmount();
    });

    it('should be safe to press when centerEntityId is already null', () => {
      const { unmount } = renderHook(() => useGraphModeKeyboard());

      act(() => {
        fireKey('Backspace');
      });

      expect(useUIStore.getState().graphMode.centerEntityId).toBeNull();

      unmount();
    });

    it('should not clear center entity when metaKey is held', () => {
      useUIStore.getState().setGraphCenterEntity('entity-1');

      const { unmount } = renderHook(() => useGraphModeKeyboard());

      act(() => {
        fireKey('Backspace', { metaKey: true });
      });

      expect(useUIStore.getState().graphMode.centerEntityId).toBe('entity-1');

      unmount();
    });

    it('should not clear center entity when ctrlKey is held', () => {
      useUIStore.getState().setGraphCenterEntity('entity-1');

      const { unmount } = renderHook(() => useGraphModeKeyboard());

      act(() => {
        fireKey('Backspace', { ctrlKey: true });
      });

      expect(useUIStore.getState().graphMode.centerEntityId).toBe('entity-1');

      unmount();
    });

    it('should not clear center entity when typing in an input', () => {
      useUIStore.getState().setGraphCenterEntity('entity-1');

      const { unmount } = renderHook(() => useGraphModeKeyboard());

      act(() => {
        fireKeyOnInput('Backspace');
      });

      expect(useUIStore.getState().graphMode.centerEntityId).toBe('entity-1');

      unmount();
    });
  });

  // ---------------------------------------------------------------------------
  // Input guard (editable elements)
  // ---------------------------------------------------------------------------

  describe('input guard', () => {
    it('should ignore F key when an input element is focused', () => {
      const { unmount } = renderHook(() => useGraphModeKeyboard());

      act(() => {
        fireKeyOnInput('f');
      });

      expect(useUIStore.getState().graphMode.filterPanelOpen).toBe(false);

      unmount();
    });

    it('should ignore Backspace when an input element is focused', () => {
      useUIStore.getState().setGraphCenterEntity('entity-1');

      const { unmount } = renderHook(() => useGraphModeKeyboard());

      act(() => {
        fireKeyOnInput('Backspace');
      });

      expect(useUIStore.getState().graphMode.centerEntityId).toBe('entity-1');

      unmount();
    });

    it('should still handle Escape when an input element is focused', () => {
      useUIStore.getState().toggleGraphFilter();

      const { unmount } = renderHook(() => useGraphModeKeyboard());

      act(() => {
        fireKeyOnInput('Escape');
      });

      expect(useUIStore.getState().graphMode.filterPanelOpen).toBe(false);

      unmount();
    });

    it('should ignore F key when a textarea element is focused', () => {
      const { unmount } = renderHook(() => useGraphModeKeyboard());

      const textarea = document.createElement('textarea');
      document.body.appendChild(textarea);
      textarea.focus();

      const event = new KeyboardEvent('keydown', {
        key: 'f',
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperty(event, 'target', {
        value: textarea,
        writable: false,
      });

      act(() => {
        window.dispatchEvent(event);
      });

      expect(useUIStore.getState().graphMode.filterPanelOpen).toBe(false);

      document.body.removeChild(textarea);
      unmount();
    });

    it('should ignore F key when a contentEditable element is focused', () => {
      const { unmount } = renderHook(() => useGraphModeKeyboard());

      const div = document.createElement('div');
      div.contentEditable = 'true';
      document.body.appendChild(div);
      div.focus();

      const event = new KeyboardEvent('keydown', {
        key: 'f',
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperty(event, 'target', {
        value: div,
        writable: false,
      });

      act(() => {
        window.dispatchEvent(event);
      });

      expect(useUIStore.getState().graphMode.filterPanelOpen).toBe(false);

      document.body.removeChild(div);
      unmount();
    });
  });

  // ---------------------------------------------------------------------------
  // Cleanup
  // ---------------------------------------------------------------------------

  describe('cleanup', () => {
    it('should remove event listener on unmount', () => {
      const removeSpy = vi.spyOn(window, 'removeEventListener');

      const { unmount } = renderHook(() => useGraphModeKeyboard());
      unmount();

      expect(removeSpy).toHaveBeenCalledWith(
        'keydown',
        expect.any(Function)
      );

      removeSpy.mockRestore();
    });
  });

  // ---------------------------------------------------------------------------
  // Unhandled keys
  // ---------------------------------------------------------------------------

  describe('unhandled keys', () => {
    it('should not affect store state when pressing an unbound key', () => {
      useUIStore.getState().setGraphCenterEntity('entity-1');
      useUIStore.getState().toggleGraphFilter();

      const stateBefore = useUIStore.getState().graphMode;

      const { unmount } = renderHook(() => useGraphModeKeyboard());

      act(() => {
        fireKey('a');
        fireKey('Enter');
        fireKey('Tab');
      });

      const stateAfter = useUIStore.getState().graphMode;
      expect(stateAfter.centerEntityId).toBe(stateBefore.centerEntityId);
      expect(stateAfter.filterPanelOpen).toBe(stateBefore.filterPanelOpen);

      unmount();
    });
  });
});
