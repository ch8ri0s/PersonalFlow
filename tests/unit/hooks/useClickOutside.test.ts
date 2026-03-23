import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useRef, RefObject } from 'react';

import { useClickOutside } from '../../../src/renderer/src/hooks/ui/useClickOutside';

describe('useClickOutside', () => {
  let container: HTMLDivElement;
  let outsideElement: HTMLDivElement;

  beforeEach(() => {
    // Create container for the ref'd element
    container = document.createElement('div');
    container.setAttribute('data-testid', 'container');
    document.body.appendChild(container);

    // Create element outside the container
    outsideElement = document.createElement('div');
    outsideElement.setAttribute('data-testid', 'outside');
    document.body.appendChild(outsideElement);
  });

  afterEach(() => {
    document.body.removeChild(container);
    document.body.removeChild(outsideElement);
    vi.clearAllMocks();
  });

  describe('initialization', () => {
    it('should not call handler on mount', () => {
      const handler = vi.fn();
      const ref = { current: container } as RefObject<HTMLDivElement>;

      renderHook(() => useClickOutside(ref, handler));

      expect(handler).not.toHaveBeenCalled();
    });

    it('should set up event listeners on mount', () => {
      const addEventListenerSpy = vi.spyOn(document, 'addEventListener');
      const handler = vi.fn();
      const ref = { current: container } as RefObject<HTMLDivElement>;

      renderHook(() => useClickOutside(ref, handler));

      expect(addEventListenerSpy).toHaveBeenCalledWith(
        'mousedown',
        expect.any(Function)
      );
      expect(addEventListenerSpy).toHaveBeenCalledWith(
        'touchstart',
        expect.any(Function)
      );

      addEventListenerSpy.mockRestore();
    });
  });

  describe('click outside detection', () => {
    it('should call handler when clicking outside the element', () => {
      const handler = vi.fn();
      const ref = { current: container } as RefObject<HTMLDivElement>;

      renderHook(() => useClickOutside(ref, handler));

      act(() => {
        const event = new MouseEvent('mousedown', {
          bubbles: true,
          cancelable: true,
        });
        outsideElement.dispatchEvent(event);
      });

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith(expect.any(MouseEvent));
    });

    it('should not call handler when clicking inside the element', () => {
      const handler = vi.fn();
      const ref = { current: container } as RefObject<HTMLDivElement>;

      renderHook(() => useClickOutside(ref, handler));

      act(() => {
        const event = new MouseEvent('mousedown', {
          bubbles: true,
          cancelable: true,
        });
        container.dispatchEvent(event);
      });

      expect(handler).not.toHaveBeenCalled();
    });

    it('should not call handler when clicking inside a child element', () => {
      const handler = vi.fn();
      const childElement = document.createElement('button');
      container.appendChild(childElement);
      const ref = { current: container } as RefObject<HTMLDivElement>;

      renderHook(() => useClickOutside(ref, handler));

      act(() => {
        const event = new MouseEvent('mousedown', {
          bubbles: true,
          cancelable: true,
        });
        childElement.dispatchEvent(event);
      });

      expect(handler).not.toHaveBeenCalled();
    });

    it('should handle multiple clicks outside', () => {
      const handler = vi.fn();
      const ref = { current: container } as RefObject<HTMLDivElement>;

      renderHook(() => useClickOutside(ref, handler));

      act(() => {
        outsideElement.dispatchEvent(
          new MouseEvent('mousedown', { bubbles: true })
        );
      });

      act(() => {
        outsideElement.dispatchEvent(
          new MouseEvent('mousedown', { bubbles: true })
        );
      });

      act(() => {
        outsideElement.dispatchEvent(
          new MouseEvent('mousedown', { bubbles: true })
        );
      });

      expect(handler).toHaveBeenCalledTimes(3);
    });
  });

  describe('touch events', () => {
    it('should call handler on touchstart outside', () => {
      const handler = vi.fn();
      const ref = { current: container } as RefObject<HTMLDivElement>;

      renderHook(() => useClickOutside(ref, handler));

      act(() => {
        const event = new TouchEvent('touchstart', {
          bubbles: true,
          cancelable: true,
        });
        outsideElement.dispatchEvent(event);
      });

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith(expect.any(TouchEvent));
    });

    it('should not call handler on touchstart inside', () => {
      const handler = vi.fn();
      const ref = { current: container } as RefObject<HTMLDivElement>;

      renderHook(() => useClickOutside(ref, handler));

      act(() => {
        const event = new TouchEvent('touchstart', {
          bubbles: true,
          cancelable: true,
        });
        container.dispatchEvent(event);
      });

      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe('enabled flag', () => {
    it('should not set up listeners when enabled is false', () => {
      const addEventListenerSpy = vi.spyOn(document, 'addEventListener');
      const handler = vi.fn();
      const ref = { current: container } as RefObject<HTMLDivElement>;

      renderHook(() => useClickOutside(ref, handler, false));

      // Should not have added mousedown or touchstart listeners for our handler
      const relevantCalls = addEventListenerSpy.mock.calls.filter(
        (call) => call[0] === 'mousedown' || call[0] === 'touchstart'
      );

      expect(relevantCalls.length).toBe(0);

      addEventListenerSpy.mockRestore();
    });

    it('should not call handler when disabled', () => {
      const handler = vi.fn();
      const ref = { current: container } as RefObject<HTMLDivElement>;

      renderHook(() => useClickOutside(ref, handler, false));

      act(() => {
        outsideElement.dispatchEvent(
          new MouseEvent('mousedown', { bubbles: true })
        );
      });

      expect(handler).not.toHaveBeenCalled();
    });

    it('should start calling handler when enabled changes to true', () => {
      const handler = vi.fn();
      const ref = { current: container } as RefObject<HTMLDivElement>;

      const { rerender } = renderHook(
        ({ enabled }) => useClickOutside(ref, handler, enabled),
        { initialProps: { enabled: false } }
      );

      // Click when disabled
      act(() => {
        outsideElement.dispatchEvent(
          new MouseEvent('mousedown', { bubbles: true })
        );
      });

      expect(handler).not.toHaveBeenCalled();

      // Enable the hook
      rerender({ enabled: true });

      // Click when enabled
      act(() => {
        outsideElement.dispatchEvent(
          new MouseEvent('mousedown', { bubbles: true })
        );
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('should stop calling handler when enabled changes to false', () => {
      const handler = vi.fn();
      const ref = { current: container } as RefObject<HTMLDivElement>;

      const { rerender } = renderHook(
        ({ enabled }) => useClickOutside(ref, handler, enabled),
        { initialProps: { enabled: true } }
      );

      // Click when enabled
      act(() => {
        outsideElement.dispatchEvent(
          new MouseEvent('mousedown', { bubbles: true })
        );
      });

      expect(handler).toHaveBeenCalledTimes(1);

      // Disable the hook
      rerender({ enabled: false });

      // Click when disabled
      act(() => {
        outsideElement.dispatchEvent(
          new MouseEvent('mousedown', { bubbles: true })
        );
      });

      expect(handler).toHaveBeenCalledTimes(1); // Still 1, not 2
    });

    it('should default enabled to true', () => {
      const handler = vi.fn();
      const ref = { current: container } as RefObject<HTMLDivElement>;

      // Not passing enabled parameter
      renderHook(() => useClickOutside(ref, handler));

      act(() => {
        outsideElement.dispatchEvent(
          new MouseEvent('mousedown', { bubbles: true })
        );
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });
  });

  describe('ref handling', () => {
    it('should handle null ref gracefully', () => {
      const handler = vi.fn();
      const ref = { current: null } as RefObject<HTMLDivElement>;

      renderHook(() => useClickOutside(ref, handler));

      // Should not throw when clicking
      act(() => {
        outsideElement.dispatchEvent(
          new MouseEvent('mousedown', { bubbles: true })
        );
      });

      // Handler should NOT be called when ref.current is null
      // The hook guards against null refs and returns early
      expect(handler).not.toHaveBeenCalled();
    });

    it('should handle ref changing', () => {
      const handler = vi.fn();
      const newContainer = document.createElement('div');
      document.body.appendChild(newContainer);

      const ref = { current: container } as RefObject<HTMLDivElement>;

      const { rerender } = renderHook(
        ({ currentRef }) => useClickOutside(currentRef, handler),
        { initialProps: { currentRef: ref } }
      );

      // Click outside original container
      act(() => {
        outsideElement.dispatchEvent(
          new MouseEvent('mousedown', { bubbles: true })
        );
      });

      expect(handler).toHaveBeenCalledTimes(1);

      // Change ref
      const newRef = { current: newContainer } as RefObject<HTMLDivElement>;
      rerender({ currentRef: newRef });

      // Click on original container (now outside the new ref)
      act(() => {
        container.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      });

      expect(handler).toHaveBeenCalledTimes(2);

      document.body.removeChild(newContainer);
    });
  });

  describe('handler changes', () => {
    it('should use updated handler after rerender', () => {
      const handler1 = vi.fn();
      const handler2 = vi.fn();
      const ref = { current: container } as RefObject<HTMLDivElement>;

      const { rerender } = renderHook(
        ({ handler }) => useClickOutside(ref, handler),
        { initialProps: { handler: handler1 } }
      );

      act(() => {
        outsideElement.dispatchEvent(
          new MouseEvent('mousedown', { bubbles: true })
        );
      });

      expect(handler1).toHaveBeenCalledTimes(1);
      expect(handler2).not.toHaveBeenCalled();

      rerender({ handler: handler2 });

      act(() => {
        outsideElement.dispatchEvent(
          new MouseEvent('mousedown', { bubbles: true })
        );
      });

      expect(handler1).toHaveBeenCalledTimes(1);
      expect(handler2).toHaveBeenCalledTimes(1);
    });
  });

  describe('cleanup', () => {
    it('should remove event listeners on unmount', () => {
      const removeEventListenerSpy = vi.spyOn(document, 'removeEventListener');
      const handler = vi.fn();
      const ref = { current: container } as RefObject<HTMLDivElement>;

      const { unmount } = renderHook(() => useClickOutside(ref, handler));

      unmount();

      expect(removeEventListenerSpy).toHaveBeenCalledWith(
        'mousedown',
        expect.any(Function)
      );
      expect(removeEventListenerSpy).toHaveBeenCalledWith(
        'touchstart',
        expect.any(Function)
      );

      removeEventListenerSpy.mockRestore();
    });

    it('should not call handler after unmount', () => {
      const handler = vi.fn();
      const ref = { current: container } as RefObject<HTMLDivElement>;

      const { unmount } = renderHook(() => useClickOutside(ref, handler));

      unmount();

      act(() => {
        outsideElement.dispatchEvent(
          new MouseEvent('mousedown', { bubbles: true })
        );
      });

      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe('event object', () => {
    it('should pass mousedown event to handler', () => {
      const handler = vi.fn();
      const ref = { current: container } as RefObject<HTMLDivElement>;

      renderHook(() => useClickOutside(ref, handler));

      act(() => {
        const event = new MouseEvent('mousedown', {
          bubbles: true,
          cancelable: true,
          clientX: 100,
          clientY: 200,
        });
        outsideElement.dispatchEvent(event);
      });

      expect(handler).toHaveBeenCalledTimes(1);
      const passedEvent = handler.mock.calls[0][0] as MouseEvent;
      expect(passedEvent.type).toBe('mousedown');
      expect(passedEvent.clientX).toBe(100);
      expect(passedEvent.clientY).toBe(200);
    });

    it('should pass touchstart event to handler', () => {
      const handler = vi.fn();
      const ref = { current: container } as RefObject<HTMLDivElement>;

      renderHook(() => useClickOutside(ref, handler));

      act(() => {
        const event = new TouchEvent('touchstart', {
          bubbles: true,
          cancelable: true,
        });
        outsideElement.dispatchEvent(event);
      });

      expect(handler).toHaveBeenCalledTimes(1);
      const passedEvent = handler.mock.calls[0][0] as TouchEvent;
      expect(passedEvent.type).toBe('touchstart');
    });
  });
});
