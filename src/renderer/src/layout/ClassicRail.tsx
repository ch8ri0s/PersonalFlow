// SPDX-License-Identifier: EUPL-1.2
/**
 * ClassicRail — the Classic-mode rail content (Story 86.3, AD-103).
 *
 * A no-prop adapter around today's `Sidebar`: it reads the shared nav-rail
 * state (Story 86.1), the current pathname and the shell's `activeNavRoute`
 * (`useShellContext`, Story 86.4 — the only input that marks a nav item
 * current) itself, so the shell renders it from `railRegistry.classic` without
 * passing anything. Epic 87 replaces the sidebar it wraps.
 */
import React from 'react';
import { useLocation } from 'react-router-dom';
import Sidebar from '../components/sidebar';
import { useShellContext } from '../hooks/ui/useShellContext';
import { useUIStore, selectNavRailState } from '../stores/uiStore';

export const ClassicRail: React.FC = () => {
  const { pathname } = useLocation();
  const { activeNavRoute } = useShellContext();
  const navRailState = useUIStore(selectNavRailState);
  const togglePinned = useUIStore((state) => state.togglePinned);

  return (
    <Sidebar
      collapsed={navRailState === 'rail'}
      currentPath={pathname}
      activeNavRoute={activeNavRoute}
      onCollapse={togglePinned}
    />
  );
};

export default ClassicRail;
