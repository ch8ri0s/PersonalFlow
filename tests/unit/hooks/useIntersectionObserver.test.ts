import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { RefObject } from 'react';

import { useIntersectionObserver } from '../../../src/renderer/src/hooks/ui/useIntersectionObserver';

// Mock IntersectionObserver
class MockIntersectionObserver implements IntersectionObserver {
  readonly root: Element | Document | null = null;
  readonly rootMargin: string = '0px';
  readonly thresholds: ReadonlyArray<number> = [0];

  private callback: IntersectionObserverCallback;
  private elements: Set<Element> = new Set();

  constructor(
    callback: IntersectionObserverCallback,
    options?: IntersectionObserverInit
  ) {
    this.callback = callback;
    this.root = options?.root ?? null;
    this.rootMargin = options?.rootMargin ?? '0px';
    this.thresholds = Array.isArray(options?.threshold)
      ? options.threshold
      : [options?.threshold ?? 0];
    mockObserverInstances.push(this);
  }

  observe(target: Element): void {
    this.elements.add(target);
  }

  unobserve(target: Element): void {
    this.elements.delete(target);
  }

  disconnect(): void {
    this.elements.clear();
    disconnectCalls++;
  }

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }

  // Test helper to simulate intersection
  simulateIntersection(isIntersecting: boolean): void {
    const entries: IntersectionObserverEntry[] = Array.from(this.elements).map(
      (target) => ({
        boundingClientRect: target.getBoundingClientRect(),
        intersectionRatio: isIntersecting ? 1 : 0,
        intersectionRect: target.getBoundingClientRect(),
        isIntersecting,
        rootBounds: null,
        target,
        time: Date.now(),
      })
    );
    if (entries.length > 0) {
      this.callback(entries, this);
    }
  }

  getObservedElements(): Element[] {
    return Array.from(this.elements);
  }
}

let mockObserverInstances: MockIntersectionObserver[] = [];
let disconnectCalls = 0;

describe('useIntersectionObserver', () => {
  let testElement: HTMLDivElement;

  beforeEach(() => {
    // Reset tracking
    mockObserverInstances = [];
    disconnectCalls = 0;

    // Create test element
    testElement = document.createElement('div');
    document.body.appendChild(testElement);

    // Mock IntersectionObserver
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
  });

  afterEach(() => {
    document.body.removeChild(testElement);
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  describe('initialization', () => {
    it('should return false initially', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      const { result } = renderHook(() => useIntersectionObserver(ref));

      expect(result.current).toBe(false);
    });

    it('should create IntersectionObserver on mount', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      renderHook(() => useIntersectionObserver(ref));

      expect(mockObserverInstances.length).toBe(1);
    });

    it('should observe the element', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      renderHook(() => useIntersectionObserver(ref));

      const observer = mockObserverInstances[0];
      expect(observer.getObservedElements()).toContain(testElement);
    });

    it('should not create observer when ref is null', () => {
      const ref = { current: null } as RefObject<HTMLDivElement>;

      renderHook(() => useIntersectionObserver(ref));

      expect(mockObserverInstances.length).toBe(0);
    });
  });

  describe('visibility detection', () => {
    it('should return true when element intersects', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      const { result } = renderHook(() => useIntersectionObserver(ref));

      expect(result.current).toBe(false);

      act(() => {
        mockObserverInstances[0].simulateIntersection(true);
      });

      expect(result.current).toBe(true);
    });

    it('should return false when element stops intersecting', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      const { result } = renderHook(() => useIntersectionObserver(ref));

      act(() => {
        mockObserverInstances[0].simulateIntersection(true);
      });

      expect(result.current).toBe(true);

      // When visibility changes to true, React re-runs the effect with isVisible=true
      // This creates a new observer, so we need to get the latest one
      act(() => {
        const latestObserver = mockObserverInstances[mockObserverInstances.length - 1];
        latestObserver.simulateIntersection(false);
      });

      expect(result.current).toBe(false);
    });

    it('should toggle visibility multiple times', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      const { result } = renderHook(() => useIntersectionObserver(ref));

      // Initially false
      expect(result.current).toBe(false);

      // First intersection
      act(() => {
        mockObserverInstances[mockObserverInstances.length - 1].simulateIntersection(true);
      });
      expect(result.current).toBe(true);

      // Leave viewport - use latest observer (hook recreates when isVisible changes)
      act(() => {
        mockObserverInstances[mockObserverInstances.length - 1].simulateIntersection(false);
      });
      expect(result.current).toBe(false);

      // Re-enter viewport - use latest observer
      act(() => {
        mockObserverInstances[mockObserverInstances.length - 1].simulateIntersection(true);
      });
      expect(result.current).toBe(true);
    });
  });

  describe('freezeOnceVisible option', () => {
    it('should stay visible once intersected when freezeOnceVisible is true', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      const { result } = renderHook(() =>
        useIntersectionObserver(ref, { freezeOnceVisible: true })
      );

      // First intersection
      act(() => {
        mockObserverInstances[0].simulateIntersection(true);
      });

      expect(result.current).toBe(true);

      // Simulate leaving viewport - should stay true
      act(() => {
        mockObserverInstances[0].simulateIntersection(false);
      });

      // Should still be true due to freeze
      expect(result.current).toBe(true);
    });

    it('should not create new observer when already visible with freezeOnceVisible', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      const { result, rerender } = renderHook(
        ({ freeze }) => useIntersectionObserver(ref, { freezeOnceVisible: freeze }),
        { initialProps: { freeze: true } }
      );

      const initialObserverCount = mockObserverInstances.length;

      // Make visible
      act(() => {
        mockObserverInstances[0].simulateIntersection(true);
      });

      expect(result.current).toBe(true);

      // Rerender - should not create new observer
      rerender({ freeze: true });

      // The observer should be disconnected and not recreated
      expect(mockObserverInstances.length).toBe(initialObserverCount);
    });

    it('should allow toggling when freezeOnceVisible is false', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      const { result } = renderHook(() =>
        useIntersectionObserver(ref, { freezeOnceVisible: false })
      );

      act(() => {
        mockObserverInstances[mockObserverInstances.length - 1].simulateIntersection(true);
      });

      expect(result.current).toBe(true);

      // Use latest observer (hook recreates when isVisible changes)
      act(() => {
        mockObserverInstances[mockObserverInstances.length - 1].simulateIntersection(false);
      });

      expect(result.current).toBe(false);
    });

    it('should default freezeOnceVisible to false', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      const { result } = renderHook(() => useIntersectionObserver(ref));

      act(() => {
        mockObserverInstances[mockObserverInstances.length - 1].simulateIntersection(true);
      });

      expect(result.current).toBe(true);

      // Use latest observer (hook recreates when isVisible changes)
      act(() => {
        mockObserverInstances[mockObserverInstances.length - 1].simulateIntersection(false);
      });

      // Should toggle back to false (not frozen)
      expect(result.current).toBe(false);
    });
  });

  describe('observer options', () => {
    it('should pass threshold option to observer', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      renderHook(() => useIntersectionObserver(ref, { threshold: 0.5 }));

      const observer = mockObserverInstances[0];
      expect(observer.thresholds).toContain(0.5);
    });

    it('should pass array threshold option to observer', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;
      const thresholds = [0, 0.25, 0.5, 0.75, 1];

      renderHook(() => useIntersectionObserver(ref, { threshold: thresholds }));

      const observer = mockObserverInstances[0];
      expect(observer.thresholds).toEqual(thresholds);
    });

    it('should pass rootMargin option to observer', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      renderHook(() =>
        useIntersectionObserver(ref, { rootMargin: '10px 20px 30px 40px' })
      );

      const observer = mockObserverInstances[0];
      expect(observer.rootMargin).toBe('10px 20px 30px 40px');
    });

    it('should pass root option to observer', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;
      const rootElement = document.createElement('div');
      document.body.appendChild(rootElement);

      renderHook(() => useIntersectionObserver(ref, { root: rootElement }));

      const observer = mockObserverInstances[0];
      expect(observer.root).toBe(rootElement);

      document.body.removeChild(rootElement);
    });

    it('should use default options when none provided', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      renderHook(() => useIntersectionObserver(ref));

      const observer = mockObserverInstances[0];
      expect(observer.thresholds).toContain(0);
      expect(observer.rootMargin).toBe('0px');
      expect(observer.root).toBeNull();
    });
  });

  describe('cleanup', () => {
    it('should disconnect observer on unmount', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      const { unmount } = renderHook(() => useIntersectionObserver(ref));

      expect(disconnectCalls).toBe(0);

      unmount();

      expect(disconnectCalls).toBe(1);
    });

    it('should disconnect old observer when options change', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      const { rerender } = renderHook(
        ({ threshold }) => useIntersectionObserver(ref, { threshold }),
        { initialProps: { threshold: 0 } }
      );

      const initialDisconnectCalls = disconnectCalls;

      rerender({ threshold: 0.5 });

      expect(disconnectCalls).toBeGreaterThan(initialDisconnectCalls);
    });

    it('should create new observer when ref changes', () => {
      const ref1 = { current: testElement } as RefObject<HTMLDivElement>;
      const element2 = document.createElement('div');
      document.body.appendChild(element2);
      const ref2 = { current: element2 } as RefObject<HTMLDivElement>;

      const { rerender } = renderHook(
        ({ ref }) => useIntersectionObserver(ref),
        { initialProps: { ref: ref1 } }
      );

      const initialCount = mockObserverInstances.length;

      rerender({ ref: ref2 });

      // Old observer disconnected, new one created
      expect(mockObserverInstances.length).toBeGreaterThan(initialCount);

      document.body.removeChild(element2);
    });
  });

  describe('ref handling', () => {
    it('should handle ref becoming null', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement | null>;

      const { result, rerender } = renderHook(
        ({ ref: r }) => useIntersectionObserver(r as RefObject<HTMLDivElement>),
        { initialProps: { ref } }
      );

      // Initially observing
      expect(mockObserverInstances[0].getObservedElements()).toContain(
        testElement
      );

      // Change ref to null
      const nullRef = { current: null } as RefObject<HTMLDivElement>;
      rerender({ ref: nullRef });

      // Should still return false (no new observer created for null ref)
      expect(result.current).toBe(false);
    });

    it('should handle ref changing from null to element', () => {
      const nullRef = { current: null } as RefObject<HTMLDivElement>;

      const { result, rerender } = renderHook(
        ({ ref }) => useIntersectionObserver(ref),
        { initialProps: { ref: nullRef } }
      );

      // No observer created for null ref
      expect(mockObserverInstances.length).toBe(0);

      const ref = { current: testElement } as RefObject<HTMLDivElement>;
      rerender({ ref });

      // Observer created
      expect(mockObserverInstances.length).toBe(1);
      expect(result.current).toBe(false);
    });
  });

  describe('dependency changes', () => {
    it('should recreate observer when threshold changes', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      const { rerender } = renderHook(
        ({ threshold }) => useIntersectionObserver(ref, { threshold }),
        { initialProps: { threshold: 0 } }
      );

      const initialCount = mockObserverInstances.length;

      rerender({ threshold: 0.5 });

      expect(mockObserverInstances.length).toBeGreaterThan(initialCount);
      expect(
        mockObserverInstances[mockObserverInstances.length - 1].thresholds
      ).toContain(0.5);
    });

    it('should recreate observer when rootMargin changes', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      const { rerender } = renderHook(
        ({ rootMargin }) => useIntersectionObserver(ref, { rootMargin }),
        { initialProps: { rootMargin: '0px' } }
      );

      const initialCount = mockObserverInstances.length;

      rerender({ rootMargin: '10px' });

      expect(mockObserverInstances.length).toBeGreaterThan(initialCount);
      expect(
        mockObserverInstances[mockObserverInstances.length - 1].rootMargin
      ).toBe('10px');
    });
  });

  describe('edge cases', () => {
    it('should handle empty options object', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      const { result } = renderHook(() => useIntersectionObserver(ref, {}));

      expect(result.current).toBe(false);
      expect(mockObserverInstances.length).toBe(1);
    });

    it('should handle undefined options', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      const { result } = renderHook(() =>
        useIntersectionObserver(ref, undefined)
      );

      expect(result.current).toBe(false);
      expect(mockObserverInstances.length).toBe(1);
    });

    it('should handle rapid visibility changes', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      const { result } = renderHook(() => useIntersectionObserver(ref));

      act(() => {
        mockObserverInstances[0].simulateIntersection(true);
        mockObserverInstances[0].simulateIntersection(false);
        mockObserverInstances[0].simulateIntersection(true);
      });

      expect(result.current).toBe(true);
    });

    it('should handle threshold of 1 (fully visible)', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      const { result } = renderHook(() =>
        useIntersectionObserver(ref, { threshold: 1 })
      );

      act(() => {
        mockObserverInstances[0].simulateIntersection(true);
      });

      expect(result.current).toBe(true);
    });

    it('should handle negative rootMargin', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      renderHook(() =>
        useIntersectionObserver(ref, { rootMargin: '-10px' })
      );

      const observer = mockObserverInstances[0];
      expect(observer.rootMargin).toBe('-10px');
    });
  });

  describe('multiple observers', () => {
    it('should support multiple elements with separate observers', () => {
      const element2 = document.createElement('div');
      document.body.appendChild(element2);

      const ref1 = { current: testElement } as RefObject<HTMLDivElement>;
      const ref2 = { current: element2 } as RefObject<HTMLDivElement>;

      const { result: result1 } = renderHook(() =>
        useIntersectionObserver(ref1)
      );
      const { result: result2 } = renderHook(() =>
        useIntersectionObserver(ref2)
      );

      expect(mockObserverInstances.length).toBe(2);

      // Make first element visible
      act(() => {
        mockObserverInstances[0].simulateIntersection(true);
      });

      expect(result1.current).toBe(true);
      expect(result2.current).toBe(false);

      // Make second element visible
      act(() => {
        mockObserverInstances[1].simulateIntersection(true);
      });

      expect(result1.current).toBe(true);
      expect(result2.current).toBe(true);

      document.body.removeChild(element2);
    });
  });

  describe('lazy loading use case', () => {
    it('should work for lazy loading pattern', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      const { result } = renderHook(() =>
        useIntersectionObserver(ref, {
          threshold: 0.1,
          freezeOnceVisible: true,
        })
      );

      // Initially not visible, don't load
      expect(result.current).toBe(false);

      // Element enters viewport
      act(() => {
        mockObserverInstances[0].simulateIntersection(true);
      });

      // Now visible, can load content
      expect(result.current).toBe(true);

      // Element leaves viewport
      act(() => {
        mockObserverInstances[0].simulateIntersection(false);
      });

      // Still visible due to freeze (content already loaded)
      expect(result.current).toBe(true);
    });
  });

  describe('infinite scroll use case', () => {
    it('should work for infinite scroll pattern', () => {
      const ref = { current: testElement } as RefObject<HTMLDivElement>;

      const { result } = renderHook(() =>
        useIntersectionObserver(ref, { threshold: 0 })
      );

      // Sentinel not visible yet
      expect(result.current).toBe(false);

      // User scrolls to bottom, sentinel visible
      act(() => {
        mockObserverInstances[mockObserverInstances.length - 1].simulateIntersection(true);
      });

      // Trigger load more
      expect(result.current).toBe(true);

      // After loading, user scrolls up - use latest observer
      act(() => {
        mockObserverInstances[mockObserverInstances.length - 1].simulateIntersection(false);
      });

      // Reset state
      expect(result.current).toBe(false);

      // User scrolls down again - use latest observer
      act(() => {
        mockObserverInstances[mockObserverInstances.length - 1].simulateIntersection(true);
      });

      // Can trigger load more again
      expect(result.current).toBe(true);
    });
  });
});
