// SPDX-License-Identifier: EUPL-1.2
import { useEffect, useState } from 'react';
import type { RefObject } from 'react';

/**
 * True once `containerRef`'s element first reports a non-zero width, so a Sigma
 * (WebGL) renderer is never instantiated into a 0px container — a hidden tab, a
 * mid classic↔graph transition, or a reload while the window is occluded would
 * otherwise make `new Sigma` throw "Container has no width". Idempotent: once
 * ready it stays ready, so a later transient 0-width resize never tears an
 * existing renderer down. Extracted from SigmaGraphCanvas to keep it under the
 * component's max-lines budget.
 */
export function useContainerWidthReady(
  containerRef: RefObject<HTMLElement | null>
): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const measure = () => {
      if (container.offsetWidth > 0) setReady(true);
    };
    measure(); // synchronous first read for the common already-laid-out case
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [containerRef]);
  return ready;
}
