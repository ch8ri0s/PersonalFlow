// SPDX-License-Identifier: EUPL-1.2
/**
 * Bounds helpers and the resize watcher of the LinkedIn view controller
 * (Story 44.1; split out of `useLinkedInTabController` by Story 87.5).
 */
import type React from 'react';
import { useEffect } from 'react';
import { SHELL_MAIN_ID } from '../../../config/shellIds';
import {
  resizeLinkedInTab,
  type LinkedInTabBounds,
} from '../../../ipc/operations/linkedinTabOperations';

/** ~60ms throttle (~16fps) for resize callbacks. */
const RESIZE_THROTTLE_MS = 60;

/** Round bounds to integers — Electron expects integer pixel rectangles. */
export const readBounds = (element: HTMLElement): LinkedInTabBounds => {
  const rect = element.getBoundingClientRect();
  return {
    x: Math.round(rect.left),
    y: Math.round(rect.top),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
  };
};

export const isUsableBounds = (b: LinkedInTabBounds): boolean =>
  b.width > 0 && b.height > 0;

const boundsEqual = (
  a: LinkedInTabBounds | null,
  b: LinkedInTabBounds
): boolean =>
  a !== null &&
  a.x === b.x &&
  a.y === b.y &&
  a.width === b.width &&
  a.height === b.height;

/**
 * Hook subscribing one `ResizeObserver` to the container node and to
 * `<main id="shell-main">`. Keyed on the node itself (a callback ref feeds
 * it), so a container that mounts late — after the loading state, or when
 * the review gives the profile area back — is observed too. A window resize,
 * the sidebar push and the AI chat panel all change `<main>`'s box, so no
 * other listener is needed.
 */
export const useResizeWatcher = (params: {
  containerNode: HTMLDivElement | null;
  containerRef: React.RefObject<HTMLDivElement | null>;
  isAttachedRef: React.RefObject<boolean>;
  lastBoundsRef: React.RefObject<LinkedInTabBounds | null>;
  /** Active and connected: a not-yet-attached view attaches on a flush. */
  wantsAttachRef: React.RefObject<boolean>;
  attachToCurrentBounds: (options?: { silent?: boolean }) => Promise<void>;
}): void => {
  const {
    containerNode,
    containerRef,
    isAttachedRef,
    lastBoundsRef,
    wantsAttachRef,
    attachToCurrentBounds,
  } = params;

  useEffect(() => {
    const node = containerNode;
    if (!node) return;

    let timer: ReturnType<typeof setTimeout> | null = null;

    const flushResize = (): void => {
      if (!isAttachedRef.current) {
        // The first attach was skipped on a zero-size rect (the column's
        // open animation): attach on the first flush with a real rect.
        if (wantsAttachRef.current)
          void attachToCurrentBounds({ silent: true });
        return;
      }
      const current = containerRef.current;
      if (!current) return;

      const bounds = readBounds(current);
      if (!isUsableBounds(bounds)) return;
      if (boundsEqual(lastBoundsRef.current, bounds)) return;

      lastBoundsRef.current = bounds;
      void resizeLinkedInTab(bounds);
    };

    const scheduleResize = (): void => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        flushResize();
      }, RESIZE_THROTTLE_MS);
    };

    const observer = new ResizeObserver(() => scheduleResize());
    observer.observe(node);
    const shellMain = globalThis.document.getElementById(SHELL_MAIN_ID);
    if (shellMain) observer.observe(shellMain);

    return () => {
      observer.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, [
    containerNode,
    containerRef,
    isAttachedRef,
    lastBoundsRef,
    wantsAttachRef,
    attachToCurrentBounds,
  ]);
};
