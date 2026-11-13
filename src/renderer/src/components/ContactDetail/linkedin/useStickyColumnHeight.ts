// SPDX-License-Identifier: EUPL-1.2
/**
 * useStickyColumnHeight — keeps the `sticky top-0` LinkedIn column exactly
 * as tall as the part of `<main id="shell-main">` it can show (Story 87.5).
 *
 * `<main>` stays the page's vertical scroller, so the column's top edge
 * moves while the page scrolls until it sticks to `<main>`'s top. Its height
 * is `<main>`'s visible bottom minus its current top, minus the content
 * slot's bottom padding, so it never creates extra scroll and the native
 * view (sized from the column's profile container, which resizes with it)
 * never reaches past `<main>`. Updated on `<main>`'s scroll and resize.
 */
import { useLayoutEffect } from 'react';
import { SHELL_MAIN_ID } from '../../../config/shellIds';

/** The visible height for a column whose top is at `columnTop`. */
export const computeStickyColumnHeight = (params: {
  mainTop: number;
  mainBottom: number;
  columnTop: number;
  bottomGap: number;
}): number => {
  const { mainTop, mainBottom, columnTop, bottomGap } = params;
  return Math.max(
    0,
    Math.round(mainBottom - Math.max(columnTop, mainTop) - bottomGap)
  );
};

const readBottomGap = (node: HTMLElement): number => {
  const slot = node.closest('[data-slot-mode]');
  if (!slot) return 0;
  const gap = Number.parseFloat(
    globalThis.getComputedStyle(slot).paddingBottom
  );
  return Number.isFinite(gap) ? gap : 0;
};

export function useStickyColumnHeight(node: HTMLElement | null): void {
  useLayoutEffect(() => {
    if (!node) return undefined;
    const main = globalThis.document.getElementById(SHELL_MAIN_ID);
    if (!main) return undefined;
    const bottomGap = readBottomGap(node);
    const update = (): void => {
      const mainRect = main.getBoundingClientRect();
      const height = computeStickyColumnHeight({
        mainTop: mainRect.top,
        mainBottom: mainRect.bottom,
        columnTop: node.getBoundingClientRect().top,
        bottomGap,
      });
      node.style.height = `${height}px`;
    };
    update();
    main.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(main);
    return () => {
      main.removeEventListener('scroll', update);
      observer.disconnect();
    };
  }, [node]);
}
