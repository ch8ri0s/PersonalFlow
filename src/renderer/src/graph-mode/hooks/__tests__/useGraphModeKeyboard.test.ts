// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useGraphModeKeyboard } from '../useGraphModeKeyboard';
import { useUIStore } from '../../../stores/uiStore';

/**
 * useGraphModeKeyboard hook tests
 *
 * Tests keyboard shortcut handling for graph mode:
 * - Backspace: clear center entity (`preventDefault` only when consumed)
 * - Escape: not bound here — the graph's one handler (`useGraphEscape`)
 *   owns it (Story 86.10)
 * - Input guard: keys are ignored while in editable elements
 *
 * Store probes are live `graphMode` members (`searchOverlayOpen`,
 * `nodeDetailOpen`, `centerEntityId`) — the retired filter panel state
 * (Story 61.6f) is gone and must not be reintroduced as a canary.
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
    graphMode: {
      centerEntityId: null,
      selectedNodeId: null,
      zoom: 1,
      searchOverlayOpen: false,
      nodeDetailOpen: false,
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
  // Escape key - owned by the graph's one handler (Story 86.10)
  // ---------------------------------------------------------------------------

  describe('Escape key', () => {
    it('is not handled here: overlays stay open and the event is not consumed', () => {
      useUIStore.getState().openGraphSearch();
      useUIStore.getState().openNodeDetail('node-1');

      const { unmount } = renderHook(() => useGraphModeKeyboard());

      let event: KeyboardEvent | undefined;
      act(() => {
        event = fireKey('Escape');
      });

      const gm = useUIStore.getState().graphMode;
      expect(gm.searchOverlayOpen).toBe(true);
      expect(gm.nodeDetailOpen).toBe(true);
      expect(event?.defaultPrevented).toBe(false);

      unmount();
    });
  });

  // ---------------------------------------------------------------------------
  // Backspace key - clear center entity
  // ---------------------------------------------------------------------------

  describe('Backspace key', () => {
    it('should clear center entity and consume the key', () => {
      useUIStore.getState().setGraphCenterEntity('entity-1');

      const { unmount } = renderHook(() => useGraphModeKeyboard());

      let event: KeyboardEvent | undefined;
      act(() => {
        event = fireKey('Backspace');
      });

      expect(useUIStore.getState().graphMode.centerEntityId).toBeNull();
      expect(event?.defaultPrevented).toBe(true);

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

      let event: KeyboardEvent | undefined;
      act(() => {
        event = fireKey('Backspace', { metaKey: true });
      });

      expect(useUIStore.getState().graphMode.centerEntityId).toBe('entity-1');
      // Not consumed, so not prevented.
      expect(event?.defaultPrevented).toBe(false);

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
    it('should ignore Backspace when an input element is focused', () => {
      useUIStore.getState().setGraphCenterEntity('entity-1');

      const { unmount } = renderHook(() => useGraphModeKeyboard());

      act(() => {
        fireKeyOnInput('Backspace');
      });

      expect(useUIStore.getState().graphMode.centerEntityId).toBe('entity-1');

      unmount();
    });

    it('should ignore Backspace when a textarea element is focused', () => {
      useUIStore.getState().setGraphCenterEntity('entity-1');

      const { unmount } = renderHook(() => useGraphModeKeyboard());

      const textarea = document.createElement('textarea');
      document.body.appendChild(textarea);
      textarea.focus();

      const event = new KeyboardEvent('keydown', {
        key: 'Backspace',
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

      expect(useUIStore.getState().graphMode.centerEntityId).toBe('entity-1');

      document.body.removeChild(textarea);
      unmount();
    });

    it('should ignore Backspace when a contentEditable element is focused', () => {
      useUIStore.getState().setGraphCenterEntity('entity-1');

      const { unmount } = renderHook(() => useGraphModeKeyboard());

      const div = document.createElement('div');
      div.contentEditable = 'true';
      document.body.appendChild(div);
      div.focus();

      const event = new KeyboardEvent('keydown', {
        key: 'Backspace',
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

      expect(useUIStore.getState().graphMode.centerEntityId).toBe('entity-1');

      document.body.removeChild(div);
      unmount();
    });
  });

  // ---------------------------------------------------------------------------
  // Shared text-entry check (Story 86.2 — isTextEntryTarget)
  // ---------------------------------------------------------------------------

  describe('shared text-entry check', () => {
    /** Fire a key whose target is the `[data-target]` element of the markup. */
    const fireKeyInside = (key: string, html: string): void => {
      const host = document.createElement('div');
      host.innerHTML = html;
      document.body.appendChild(host);
      const target = host.querySelector('[data-target]');

      const event = new KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperty(event, 'target', { value: target });
      window.dispatchEvent(event);

      document.body.removeChild(host);
    };

    it.each([
      ['a combobox', '<div role="combobox" data-target></div>'],
      ['a select', '<select data-target><option>a</option></select>'],
      [
        'a span inside a ProseMirror editor',
        '<div class="ProseMirror"><p><span data-target>hi</span></p></div>',
      ],
    ])('ignores Backspace in %s', (_label, html) => {
      useUIStore.getState().setGraphCenterEntity('entity-1');
      const { unmount } = renderHook(() => useGraphModeKeyboard());

      act(() => {
        fireKeyInside('Backspace', html);
      });

      expect(useUIStore.getState().graphMode.centerEntityId).toBe('entity-1');
      unmount();
    });

    it('still handles Backspace on a non-text target such as a button', () => {
      useUIStore.getState().setGraphCenterEntity('entity-1');
      const { unmount } = renderHook(() => useGraphModeKeyboard());

      act(() => {
        fireKeyInside('Backspace', '<button data-target>Go</button>');
      });

      expect(useUIStore.getState().graphMode.centerEntityId).toBeNull();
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

      expect(removeSpy).toHaveBeenCalledWith('keydown', expect.any(Function));

      removeSpy.mockRestore();
    });
  });

  // ---------------------------------------------------------------------------
  // Unhandled keys
  // ---------------------------------------------------------------------------

  describe('unhandled keys', () => {
    it('should not affect store state when pressing an unbound key', () => {
      useUIStore.getState().setGraphCenterEntity('entity-1');
      useUIStore.getState().openGraphSearch();

      const stateBefore = useUIStore.getState().graphMode;

      const { unmount } = renderHook(() => useGraphModeKeyboard());

      const events: KeyboardEvent[] = [];
      act(() => {
        events.push(
          fireKey('a'),
          fireKey('f'),
          fireKey('Enter'),
          fireKey('Tab')
        );
      });

      expect(events.some((event) => event.defaultPrevented)).toBe(false);
      const stateAfter = useUIStore.getState().graphMode;
      expect(stateAfter.centerEntityId).toBe(stateBefore.centerEntityId);
      expect(stateAfter.searchOverlayOpen).toBe(stateBefore.searchOverlayOpen);
      expect(stateAfter.nodeDetailOpen).toBe(stateBefore.nodeDetailOpen);

      unmount();
    });
  });
});
