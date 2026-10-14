// SPDX-License-Identifier: EUPL-1.2
import { useEffect } from 'react';
import type { RefObject } from 'react';
import type Sigma from 'sigma';

/**
 * Sigma 3 `refresh` options that re-measure without re-indexing. An empty
 * `partialGraph` skips the full pass (clearing the indices and re-running
 * every node and edge reducer) yet still re-processes — which rebuilds the
 * label grid for the new size, the reason Sigma's own window-resize handler
 * refreshes at all — and renders, which re-reads the container size first.
 * `skipIndexation` alone would not help: without a `partialGraph` a refresh
 * is a full one regardless.
 */
const RESIZE_REFRESH: Parameters<Sigma['refresh']>[0] = {
  partialGraph: { nodes: [], edges: [] },
};

/**
 * Keeps the Sigma renderer sized to its container (Story 86.7, AR9).
 *
 * Sigma 3 only listens to the window's `resize` event, so a container that
 * changes size on its own — the shell's sidebar pinned or unpinned, the AI
 * panel opened or dragged beside the graph — would leave the canvas clipped
 * or stretched. A `ResizeObserver` on the container refreshes the renderer
 * when the size changes: at most once per animation frame however often the
 * observer fires (a drag fires it every frame), and never by resetting the
 * view, so the graph keeps its camera and does not recentre.
 *
 * Skipped while no renderer exists, while the size is unchanged, and while
 * the container is 0px in either direction (Sigma would throw "Container has
 * no width"; the next real size refreshes it). A pending frame is cancelled
 * on unmount.
 */
export function useSigmaContainerResize(
  containerRef: RefObject<HTMLElement | null>,
  sigmaRef: RefObject<Sigma | null>
): void {
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let width = container.offsetWidth;
    let height = container.offsetHeight;
    let frame: number | null = null;

    const refresh = () => {
      frame = null;
      if (container.offsetWidth === 0 || container.offsetHeight === 0) return;
      sigmaRef.current?.refresh(RESIZE_REFRESH);
    };

    const observer = new ResizeObserver(() => {
      const nextWidth = container.offsetWidth;
      const nextHeight = container.offsetHeight;
      if (nextWidth === width && nextHeight === height) return;
      width = nextWidth;
      height = nextHeight;
      if (width === 0 || height === 0 || frame !== null) return;
      frame = globalThis.requestAnimationFrame(refresh);
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      if (frame !== null) globalThis.cancelAnimationFrame(frame);
    };
  }, [containerRef, sigmaRef]);
}
