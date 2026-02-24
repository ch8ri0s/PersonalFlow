import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import {
  useKeyPress,
  UseKeyPressOptions,
} from '../../../src/renderer/src/hooks/ui/useKeyPress';

describe('useKeyPress', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  const dispatchKeyEvent = (
    key: string,
    options: Partial<KeyboardEventInit> = {}
  ) => {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      ...options,
    });
    document.dispatchEvent(event);
    return event;
  };

  describe('initialization', () => {
    it('should not call handler on mount', () => {
      const handler = vi.fn();

      renderHook(() => useKeyPress('Enter', handler));

      expect(handler).not.toHaveBeenCalled();
    });

    it('should set up keydown event listener on mount', () => {
      const addEventListenerSpy = vi.spyOn(document, 'addEventListener');
      const handler = vi.fn();

      renderHook(() => useKeyPress('Enter', handler));

      expect(addEventListenerSpy).toHaveBeenCalledWith(
        'keydown',
        expect.any(Function)
      );

      addEventListenerSpy.mockRestore();
    });
  });

  describe('basic key detection', () => {
    it('should call handler when target key is pressed', () => {
      const handler = vi.fn();

      renderHook(() => useKeyPress('Enter', handler));

      act(() => {
        dispatchKeyEvent('Enter');
      });

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith(expect.any(KeyboardEvent));
    });

    it('should not call handler when different key is pressed', () => {
      const handler = vi.fn();

      renderHook(() => useKeyPress('Enter', handler));

      act(() => {
        dispatchKeyEvent('Escape');
      });

      expect(handler).not.toHaveBeenCalled();
    });

    it('should handle Escape key', () => {
      const handler = vi.fn();

      renderHook(() => useKeyPress('Escape', handler));

      act(() => {
        dispatchKeyEvent('Escape');
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('should handle single character keys', () => {
      const handler = vi.fn();

      renderHook(() => useKeyPress('k', handler));

      act(() => {
        dispatchKeyEvent('k');
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('should handle multiple key presses', () => {
      const handler = vi.fn();

      renderHook(() => useKeyPress('Enter', handler));

      act(() => {
        dispatchKeyEvent('Enter');
        dispatchKeyEvent('Enter');
        dispatchKeyEvent('Enter');
      });

      expect(handler).toHaveBeenCalledTimes(3);
    });
  });

  describe('case-insensitive matching', () => {
    it('should match lowercase target with lowercase event', () => {
      const handler = vi.fn();

      renderHook(() => useKeyPress('k', handler));

      act(() => {
        dispatchKeyEvent('k');
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('should match lowercase target with uppercase event', () => {
      const handler = vi.fn();

      renderHook(() => useKeyPress('k', handler));

      act(() => {
        dispatchKeyEvent('K');
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('should match uppercase target with lowercase event', () => {
      const handler = vi.fn();

      renderHook(() => useKeyPress('K', handler));

      act(() => {
        dispatchKeyEvent('k');
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('should match uppercase target with uppercase event', () => {
      const handler = vi.fn();

      renderHook(() => useKeyPress('K', handler));

      act(() => {
        dispatchKeyEvent('K');
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });
  });

  describe('modifier keys', () => {
    describe('ctrl modifier', () => {
      it('should call handler when ctrl is required and pressed', () => {
        const handler = vi.fn();

        renderHook(() => useKeyPress('s', handler, { ctrl: true }));

        act(() => {
          dispatchKeyEvent('s', { ctrlKey: true });
        });

        expect(handler).toHaveBeenCalledTimes(1);
      });

      it('should not call handler when ctrl is required but not pressed', () => {
        const handler = vi.fn();

        renderHook(() => useKeyPress('s', handler, { ctrl: true }));

        act(() => {
          dispatchKeyEvent('s', { ctrlKey: false });
        });

        expect(handler).not.toHaveBeenCalled();
      });

      it('should not call handler when ctrl is not required but pressed', () => {
        const handler = vi.fn();

        renderHook(() => useKeyPress('s', handler, { ctrl: false }));

        act(() => {
          dispatchKeyEvent('s', { ctrlKey: true });
        });

        expect(handler).not.toHaveBeenCalled();
      });
    });

    describe('alt modifier', () => {
      it('should call handler when alt is required and pressed', () => {
        const handler = vi.fn();

        renderHook(() => useKeyPress('x', handler, { alt: true }));

        act(() => {
          dispatchKeyEvent('x', { altKey: true });
        });

        expect(handler).toHaveBeenCalledTimes(1);
      });

      it('should not call handler when alt is required but not pressed', () => {
        const handler = vi.fn();

        renderHook(() => useKeyPress('x', handler, { alt: true }));

        act(() => {
          dispatchKeyEvent('x', { altKey: false });
        });

        expect(handler).not.toHaveBeenCalled();
      });
    });

    describe('shift modifier', () => {
      it('should call handler when shift is required and pressed', () => {
        const handler = vi.fn();

        renderHook(() => useKeyPress('z', handler, { shift: true }));

        act(() => {
          dispatchKeyEvent('z', { shiftKey: true });
        });

        expect(handler).toHaveBeenCalledTimes(1);
      });

      it('should not call handler when shift is required but not pressed', () => {
        const handler = vi.fn();

        renderHook(() => useKeyPress('z', handler, { shift: true }));

        act(() => {
          dispatchKeyEvent('z', { shiftKey: false });
        });

        expect(handler).not.toHaveBeenCalled();
      });
    });

    describe('meta modifier', () => {
      it('should call handler when meta is required and pressed', () => {
        const handler = vi.fn();

        renderHook(() => useKeyPress('c', handler, { meta: true }));

        act(() => {
          dispatchKeyEvent('c', { metaKey: true });
        });

        expect(handler).toHaveBeenCalledTimes(1);
      });

      it('should not call handler when meta is required but not pressed', () => {
        const handler = vi.fn();

        renderHook(() => useKeyPress('c', handler, { meta: true }));

        act(() => {
          dispatchKeyEvent('c', { metaKey: false });
        });

        expect(handler).not.toHaveBeenCalled();
      });
    });

    describe('ctrlOrMeta modifier (cross-platform)', () => {
      it('should call handler when ctrlOrMeta is set and ctrl is pressed', () => {
        const handler = vi.fn();

        renderHook(() => useKeyPress('k', handler, { ctrlOrMeta: true }));

        act(() => {
          dispatchKeyEvent('k', { ctrlKey: true, metaKey: false });
        });

        expect(handler).toHaveBeenCalledTimes(1);
      });

      it('should call handler when ctrlOrMeta is set and meta is pressed', () => {
        const handler = vi.fn();

        renderHook(() => useKeyPress('k', handler, { ctrlOrMeta: true }));

        act(() => {
          dispatchKeyEvent('k', { ctrlKey: false, metaKey: true });
        });

        expect(handler).toHaveBeenCalledTimes(1);
      });

      it('should call handler when ctrlOrMeta is set and both are pressed', () => {
        const handler = vi.fn();

        renderHook(() => useKeyPress('k', handler, { ctrlOrMeta: true }));

        act(() => {
          dispatchKeyEvent('k', { ctrlKey: true, metaKey: true });
        });

        expect(handler).toHaveBeenCalledTimes(1);
      });

      it('should not call handler when ctrlOrMeta is set but neither is pressed', () => {
        const handler = vi.fn();

        renderHook(() => useKeyPress('k', handler, { ctrlOrMeta: true }));

        act(() => {
          dispatchKeyEvent('k', { ctrlKey: false, metaKey: false });
        });

        expect(handler).not.toHaveBeenCalled();
      });
    });

    describe('multiple modifiers', () => {
      it('should require all specified modifiers', () => {
        const handler = vi.fn();

        renderHook(() =>
          useKeyPress('s', handler, { ctrl: true, shift: true })
        );

        // Only ctrl
        act(() => {
          dispatchKeyEvent('s', { ctrlKey: true, shiftKey: false });
        });
        expect(handler).not.toHaveBeenCalled();

        // Only shift
        act(() => {
          dispatchKeyEvent('s', { ctrlKey: false, shiftKey: true });
        });
        expect(handler).not.toHaveBeenCalled();

        // Both ctrl and shift
        act(() => {
          dispatchKeyEvent('s', { ctrlKey: true, shiftKey: true });
        });
        expect(handler).toHaveBeenCalledTimes(1);
      });

      it('should handle ctrl+alt+shift combination', () => {
        const handler = vi.fn();

        renderHook(() =>
          useKeyPress('z', handler, { ctrl: true, alt: true, shift: true })
        );

        act(() => {
          dispatchKeyEvent('z', {
            ctrlKey: true,
            altKey: true,
            shiftKey: true,
          });
        });

        expect(handler).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('preventDefault option', () => {
    it('should call preventDefault when option is true', () => {
      const handler = vi.fn();

      renderHook(() => useKeyPress('s', handler, { preventDefault: true }));

      let capturedEvent: KeyboardEvent | null = null;
      act(() => {
        capturedEvent = dispatchKeyEvent('s');
      });

      expect(handler).toHaveBeenCalledTimes(1);
      // Note: In JSDOM, we can check if preventDefault was called via the spy
      const passedEvent = handler.mock.calls[0][0] as KeyboardEvent;
      expect(passedEvent.defaultPrevented).toBe(true);
    });

    it('should not call preventDefault when option is false', () => {
      const handler = vi.fn();

      renderHook(() => useKeyPress('s', handler, { preventDefault: false }));

      act(() => {
        dispatchKeyEvent('s');
      });

      expect(handler).toHaveBeenCalledTimes(1);
      const passedEvent = handler.mock.calls[0][0] as KeyboardEvent;
      expect(passedEvent.defaultPrevented).toBe(false);
    });

    it('should default preventDefault to false', () => {
      const handler = vi.fn();

      renderHook(() => useKeyPress('s', handler));

      act(() => {
        dispatchKeyEvent('s');
      });

      expect(handler).toHaveBeenCalledTimes(1);
      const passedEvent = handler.mock.calls[0][0] as KeyboardEvent;
      expect(passedEvent.defaultPrevented).toBe(false);
    });
  });

  describe('enabled option', () => {
    it('should not listen when enabled is false', () => {
      const handler = vi.fn();

      renderHook(() => useKeyPress('Enter', handler, { enabled: false }));

      act(() => {
        dispatchKeyEvent('Enter');
      });

      expect(handler).not.toHaveBeenCalled();
    });

    it('should default enabled to true', () => {
      const handler = vi.fn();

      renderHook(() => useKeyPress('Enter', handler));

      act(() => {
        dispatchKeyEvent('Enter');
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('should start listening when enabled changes to true', () => {
      const handler = vi.fn();

      const { rerender } = renderHook(
        ({ options }) => useKeyPress('Enter', handler, options),
        { initialProps: { options: { enabled: false } as UseKeyPressOptions } }
      );

      act(() => {
        dispatchKeyEvent('Enter');
      });
      expect(handler).not.toHaveBeenCalled();

      rerender({ options: { enabled: true } });

      act(() => {
        dispatchKeyEvent('Enter');
      });
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('should stop listening when enabled changes to false', () => {
      const handler = vi.fn();

      const { rerender } = renderHook(
        ({ options }) => useKeyPress('Enter', handler, options),
        { initialProps: { options: { enabled: true } as UseKeyPressOptions } }
      );

      act(() => {
        dispatchKeyEvent('Enter');
      });
      expect(handler).toHaveBeenCalledTimes(1);

      rerender({ options: { enabled: false } });

      act(() => {
        dispatchKeyEvent('Enter');
      });
      expect(handler).toHaveBeenCalledTimes(1); // Still 1
    });
  });

  describe('handler updates', () => {
    it('should use updated handler after rerender', () => {
      const handler1 = vi.fn();
      const handler2 = vi.fn();

      const { rerender } = renderHook(
        ({ handler }) => useKeyPress('Enter', handler),
        { initialProps: { handler: handler1 } }
      );

      act(() => {
        dispatchKeyEvent('Enter');
      });
      expect(handler1).toHaveBeenCalledTimes(1);
      expect(handler2).not.toHaveBeenCalled();

      rerender({ handler: handler2 });

      act(() => {
        dispatchKeyEvent('Enter');
      });
      expect(handler1).toHaveBeenCalledTimes(1);
      expect(handler2).toHaveBeenCalledTimes(1);
    });
  });

  describe('target key updates', () => {
    it('should listen to new key after rerender', () => {
      const handler = vi.fn();

      const { rerender } = renderHook(
        ({ targetKey }) => useKeyPress(targetKey, handler),
        { initialProps: { targetKey: 'Enter' } }
      );

      act(() => {
        dispatchKeyEvent('Enter');
      });
      expect(handler).toHaveBeenCalledTimes(1);

      rerender({ targetKey: 'Escape' });

      act(() => {
        dispatchKeyEvent('Enter');
      });
      expect(handler).toHaveBeenCalledTimes(1); // Still 1

      act(() => {
        dispatchKeyEvent('Escape');
      });
      expect(handler).toHaveBeenCalledTimes(2);
    });
  });

  describe('cleanup', () => {
    it('should remove event listener on unmount', () => {
      const removeEventListenerSpy = vi.spyOn(document, 'removeEventListener');
      const handler = vi.fn();

      const { unmount } = renderHook(() => useKeyPress('Enter', handler));

      unmount();

      expect(removeEventListenerSpy).toHaveBeenCalledWith(
        'keydown',
        expect.any(Function)
      );

      removeEventListenerSpy.mockRestore();
    });

    it('should not call handler after unmount', () => {
      const handler = vi.fn();

      const { unmount } = renderHook(() => useKeyPress('Enter', handler));

      unmount();

      act(() => {
        dispatchKeyEvent('Enter');
      });

      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe('common keyboard shortcuts', () => {
    it('should handle Ctrl+S (save)', () => {
      const handler = vi.fn();

      renderHook(() =>
        useKeyPress('s', handler, { ctrl: true, preventDefault: true })
      );

      act(() => {
        dispatchKeyEvent('s', { ctrlKey: true });
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('should handle Cmd+K (search on macOS)', () => {
      const handler = vi.fn();

      renderHook(() => useKeyPress('k', handler, { ctrlOrMeta: true }));

      act(() => {
        dispatchKeyEvent('k', { metaKey: true });
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('should handle Ctrl+Z (undo)', () => {
      const handler = vi.fn();

      renderHook(() =>
        useKeyPress('z', handler, { ctrl: true, preventDefault: true })
      );

      act(() => {
        dispatchKeyEvent('z', { ctrlKey: true });
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('should handle Ctrl+Shift+Z (redo)', () => {
      const handler = vi.fn();

      renderHook(() =>
        useKeyPress('z', handler, {
          ctrl: true,
          shift: true,
          preventDefault: true,
        })
      );

      act(() => {
        dispatchKeyEvent('z', { ctrlKey: true, shiftKey: true });
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });
  });

  describe('special keys', () => {
    it('should handle arrow keys', () => {
      const upHandler = vi.fn();
      const downHandler = vi.fn();

      renderHook(() => useKeyPress('ArrowUp', upHandler));
      renderHook(() => useKeyPress('ArrowDown', downHandler));

      act(() => {
        dispatchKeyEvent('ArrowUp');
        dispatchKeyEvent('ArrowDown');
      });

      expect(upHandler).toHaveBeenCalledTimes(1);
      expect(downHandler).toHaveBeenCalledTimes(1);
    });

    it('should handle Tab key', () => {
      const handler = vi.fn();

      renderHook(() => useKeyPress('Tab', handler));

      act(() => {
        dispatchKeyEvent('Tab');
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('should handle Space key', () => {
      const handler = vi.fn();

      renderHook(() => useKeyPress(' ', handler));

      act(() => {
        dispatchKeyEvent(' ');
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('should handle Backspace key', () => {
      const handler = vi.fn();

      renderHook(() => useKeyPress('Backspace', handler));

      act(() => {
        dispatchKeyEvent('Backspace');
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('should handle Delete key', () => {
      const handler = vi.fn();

      renderHook(() => useKeyPress('Delete', handler));

      act(() => {
        dispatchKeyEvent('Delete');
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });
  });
});
