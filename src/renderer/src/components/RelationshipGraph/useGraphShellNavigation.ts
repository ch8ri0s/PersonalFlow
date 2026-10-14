// SPDX-License-Identifier: EUPL-1.2
/**
 * useGraphShellNavigation — leaving graph mode for a classic route.
 *
 * While `viewMode === 'graph'` the shell's content slot renders the graph and
 * ignores the route, so a bare `navigate()` from inside Graph mode is a silent
 * dead click: no movement, no error, nothing to fail on. The route goes
 * through `navigateClassic(route)`, the one way to a shell route (Story 86.9,
 * AD-116), which lands the URL and leaves Graph mode.
 */

import { useCallback } from 'react';
import { useUIStore } from '../../stores/uiStore';

export function useGraphShellNavigation(): (route: string) => void {
  const navigateClassic = useUIStore((state) => state.navigateClassic);

  return useCallback(
    (route: string) => {
      navigateClassic(route);
    },
    [navigateClassic]
  );
}
