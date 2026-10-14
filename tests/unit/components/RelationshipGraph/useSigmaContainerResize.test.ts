// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * useSigmaContainerResize (Story 86.7, AR9): a `ResizeObserver` on the graph
 * container refreshes the Sigma renderer when the container's size changes —
 * so a sidebar or AI-panel width change neither clips nor recentres the
 * graph — coalesced to at most one refresh per animation frame, and with the
 * empty-`partialGraph` refresh that re-measures without re-indexing.
 *
 * The observer and `requestAnimationFrame` are fakes the test drives.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { RefObject } from 'react';
import type Sigma from 'sigma';

import { useSigmaContainerResize } from '../../../../src/renderer/src/components/RelationshipGraph/hooks/useSigmaContainerResize';

/** The observers the hook created, with their callbacks. */
const observers: Array<{
  callback: ResizeObserverCallback;
  observe: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}> = [];

class FakeResizeObserver {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
  constructor(callback: ResizeObserverCallback) {
    observers.push({
      callback,
      observe: this.observe,
      disconnect: this.disconnect,
    });
  }
}

/** Pending animation frames, by id; `runFrame` flushes them. */
const frames = new Map<number, FrameRequestCallback>();
let nextFrameId = 1;
const runFrame = () => {
  const pending = [...frames.values()];
  frames.clear();
  for (const callback of pending) callback(0);
};

/** A container whose reported size the test controls. */
const makeContainer = (size: { width: number; height: number }) => {
  const element = document.createElement('div');
  Object.defineProperty(element, 'offsetWidth', { get: () => size.width });
  Object.defineProperty(element, 'offsetHeight', { get: () => size.height });
  return element;
};

const fireResize = () => {
  for (const { callback } of observers) {
    callback([], {} as ResizeObserver);
  }
};

const EMPTY_PARTIAL_REFRESH = { partialGraph: { nodes: [], edges: [] } };

describe('useSigmaContainerResize', () => {
  let RealResizeObserver: typeof ResizeObserver;

  beforeEach(() => {
    observers.length = 0;
    frames.clear();
    RealResizeObserver = globalThis.ResizeObserver;
    globalThis.ResizeObserver =
      FakeResizeObserver as unknown as typeof ResizeObserver;
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((callback: FrameRequestCallback) => {
        const id = nextFrameId++;
        frames.set(id, callback);
        return id;
      })
    );
    vi.stubGlobal(
      'cancelAnimationFrame',
      vi.fn((id: number) => {
        frames.delete(id);
      })
    );
  });

  afterEach(() => {
    globalThis.ResizeObserver = RealResizeObserver;
    vi.unstubAllGlobals();
  });

  const setup = (initial = { width: 800, height: 600 }) => {
    const size = { ...initial };
    const container = makeContainer(size);
    const sigma = { refresh: vi.fn(), scheduleRefresh: vi.fn() };
    const containerRef: RefObject<HTMLElement | null> = { current: container };
    const sigmaRef: RefObject<Sigma | null> = {
      current: sigma as unknown as Sigma,
    };
    const hook = renderHook(() =>
      useSigmaContainerResize(containerRef, sigmaRef)
    );
    return { size, container, sigma, sigmaRef, hook };
  };

  it('observes the container', () => {
    const { container } = setup();

    expect(observers).toHaveLength(1);
    expect(observers[0]!.observe).toHaveBeenCalledWith(container);
  });

  it('refreshes on the next frame when the width changes, without re-indexing', () => {
    const { size, sigma } = setup();

    size.width = 1040; // the sidebar unpinned
    fireResize();
    expect(sigma.refresh).not.toHaveBeenCalled();

    runFrame();

    expect(sigma.refresh).toHaveBeenCalledTimes(1);
    expect(sigma.refresh).toHaveBeenCalledWith(EMPTY_PARTIAL_REFRESH);
    expect(sigma.scheduleRefresh).not.toHaveBeenCalled();
  });

  it('refreshes when only the height changes', () => {
    const { size, sigma } = setup();

    size.height = 420;
    fireResize();
    runFrame();

    expect(sigma.refresh).toHaveBeenCalledTimes(1);
  });

  it('coalesces every resize within a frame into one refresh (a panel drag)', () => {
    const { size, sigma } = setup();

    for (const width of [790, 770, 740, 700]) {
      size.width = width;
      fireResize();
    }
    expect(frames.size).toBe(1);

    runFrame();
    expect(sigma.refresh).toHaveBeenCalledTimes(1);

    // The next frame's resizes get their own single refresh.
    size.width = 680;
    fireResize();
    size.width = 660;
    fireResize();
    expect(frames.size).toBe(1);
    runFrame();
    expect(sigma.refresh).toHaveBeenCalledTimes(2);
  });

  it('does nothing while the size is unchanged (the initial observation included)', () => {
    const { sigma } = setup();

    fireResize();
    fireResize();
    runFrame();

    expect(frames.size).toBe(0);
    expect(sigma.refresh).not.toHaveBeenCalled();
  });

  it('skips a 0px container, then refreshes once it is measurable again', () => {
    const { size, sigma } = setup();

    size.width = 0; // hidden mid-transition
    fireResize();
    runFrame();
    expect(sigma.refresh).not.toHaveBeenCalled();

    size.width = 800; // back to its old width
    fireResize();
    runFrame();
    expect(sigma.refresh).toHaveBeenCalledTimes(1);
  });

  it('skips the frame if the container went 0px after the resize was seen', () => {
    const { size, sigma } = setup();

    size.width = 1040;
    fireResize();
    size.height = 0;
    runFrame();

    expect(sigma.refresh).not.toHaveBeenCalled();
  });

  it('does nothing while no renderer exists', () => {
    const { size, sigma, sigmaRef } = setup();
    sigmaRef.current = null;

    size.width = 1040;
    fireResize();
    runFrame();

    expect(sigma.refresh).not.toHaveBeenCalled();
  });

  it('disconnects and cancels a pending frame on unmount', () => {
    const { size, sigma, hook } = setup();
    size.width = 1040;
    fireResize();
    expect(frames.size).toBe(1);

    hook.unmount();

    expect(observers[0]!.disconnect).toHaveBeenCalledTimes(1);
    expect(frames.size).toBe(0);
    runFrame();
    expect(sigma.refresh).not.toHaveBeenCalled();
  });

  it('observes nothing without a container', () => {
    const sigmaRef: RefObject<Sigma | null> = { current: null };
    renderHook(() => useSigmaContainerResize({ current: null }, sigmaRef));

    expect(observers).toHaveLength(0);
  });
});
