// SPDX-License-Identifier: EUPL-1.2
/**
 * useLinkedInColumnInset — publishes `--linkedin-column-inset` on the
 * document root (Story 87.5, UX-DR241): the distance from the window's right
 * edge to the LinkedIn column's left edge, `0px` when the column is closed or
 * unmounted. Fixed right-edge overlays (`Toaster`, `FeedbackWidget`,
 * `UpdateNotification`) add it to their usual offset, so none sits over the
 * native profile view, which paints above the DOM.
 *
 * Updated from one `ResizeObserver` on the column node and on
 * `<main id="shell-main">`: the column's own width changes (open animation,
 * 380px ⇄ 350px) and every move of its left edge (a window resize, the
 * sidebar push, the AI chat panel) resizes one of the two.
 */
import { useEffect } from 'react';
import { SHELL_MAIN_ID } from '../../../config/shellIds';

export const LINKEDIN_COLUMN_INSET_VAR = '--linkedin-column-inset';

/** Writes the inset for a column whose left edge is at `columnLeft`. */
export const computeLinkedInColumnInset = (
  windowWidth: number,
  columnLeft: number
): string => `${Math.max(0, Math.round(windowWidth - columnLeft))}px`;

const writeInset = (value: string): void => {
  globalThis.document.documentElement.style.setProperty(
    LINKEDIN_COLUMN_INSET_VAR,
    value
  );
};

export function useLinkedInColumnInset(columnNode: HTMLElement | null): void {
  useEffect(() => {
    if (!columnNode) {
      writeInset('0px');
      return undefined;
    }
    const publish = (): void => {
      writeInset(
        computeLinkedInColumnInset(
          globalThis.window.innerWidth,
          columnNode.getBoundingClientRect().left
        )
      );
    };
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(columnNode);
    const shellMain = globalThis.document.getElementById(SHELL_MAIN_ID);
    if (shellMain) observer.observe(shellMain);
    return () => {
      observer.disconnect();
      writeInset('0px');
    };
  }, [columnNode]);
}
