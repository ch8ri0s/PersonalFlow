// SPDX-License-Identifier: EUPL-1.2
/**
 * useGraphShellNavigation — leaving graph mode for a classic route.
 *
 * While `viewMode === 'graph'` the shell's content slot renders the graph and
 * ignores the route, so a bare `navigate()` from inside Graph mode is a silent
 * dead click: no movement, no error, nothing to fail on. The mode must be
 * switched back FIRST, then the route pushed.
 */

import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUIStore } from '../../stores/uiStore';

export function useGraphShellNavigation(): (route: string) => void {
  const navigate = useNavigate();
  const switchToClassic = useUIStore((state) => state.switchToClassic);

  return useCallback(
    (route: string) => {
      switchToClassic();
      navigate(route);
    },
    [navigate, switchToClassic]
  );
}
