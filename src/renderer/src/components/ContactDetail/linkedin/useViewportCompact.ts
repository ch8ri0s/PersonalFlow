// SPDX-License-Identifier: EUPL-1.2
/**
 * useViewportCompact — true while the window is narrower than
 * `NAV_DEFAULT_PINNED_MIN_WIDTH` (1400px), the width below which the LinkedIn
 * column is 350px wide and mutually exclusive with the AI chat panel
 * (Story 87.5, UX-DR240).
 *
 * Read synchronously on first render and kept current through `matchMedia`;
 * without `matchMedia` it falls back to `window.innerWidth` and `resize`.
 */
import { useEffect, useState } from 'react';
import { NAV_DEFAULT_PINNED_MIN_WIDTH } from '../../../stores/ui/navRailSlice';

export const VIEWPORT_WIDE_QUERY = `(min-width: ${NAV_DEFAULT_PINNED_MIN_WIDTH}px)`;

const readCompact = (): boolean => {
  const win = globalThis.window;
  if (typeof win.matchMedia === 'function') {
    return !win.matchMedia(VIEWPORT_WIDE_QUERY).matches;
  }
  return win.innerWidth < NAV_DEFAULT_PINNED_MIN_WIDTH;
};

export function useViewportCompact(): boolean {
  const [isCompact, setIsCompact] = useState(readCompact);

  useEffect(() => {
    const win = globalThis.window;
    const update = () => setIsCompact(readCompact());
    update();
    if (typeof win.matchMedia === 'function') {
      const query = win.matchMedia(VIEWPORT_WIDE_QUERY);
      query.addEventListener('change', update);
      return () => query.removeEventListener('change', update);
    }
    win.addEventListener('resize', update);
    return () => win.removeEventListener('resize', update);
  }, []);

  return isCompact;
}
