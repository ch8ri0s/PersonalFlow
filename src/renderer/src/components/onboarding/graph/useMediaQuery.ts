// SPDX-License-Identifier: EUPL-1.2
import { useCallback, useSyncExternalStore } from 'react';

/** `prefers-reduced-motion: reduce` (Story 93.2's motion rules). */
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
/**
 * The graph pane is drawn from this width (480px left pane + 320px pane);
 * below it the pane's text moves to the end of the left column.
 */
export const GRAPH_PANE_QUERY = '(min-width: 800px)';

function mediaList(query: string): MediaQueryList | null {
  const win = globalThis.window;
  return typeof win?.matchMedia === 'function' ? win.matchMedia(query) : null;
}

/** Whether `query` matches, kept current as it changes. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = mediaList(query);
      list?.addEventListener?.('change', onChange);
      return () => list?.removeEventListener?.('change', onChange);
    },
    [query]
  );
  const read = useCallback(() => mediaList(query)?.matches ?? false, [query]);
  return useSyncExternalStore(subscribe, read, () => false);
}
