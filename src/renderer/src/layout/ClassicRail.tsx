// SPDX-License-Identifier: EUPL-1.2
/**
 * ClassicRail — the Classic-mode rail content (Story 86.3, AD-103).
 *
 * A no-prop adapter around today's `Sidebar`: it reads the shared nav-rail
 * state (Story 86.1) and the current pathname itself, so the shell renders it
 * from `railRegistry.classic` without passing anything. Epic 87 replaces the
 * sidebar it wraps.
 */
import React from 'react';
import { useLocation } from 'react-router-dom';
import Sidebar from '../components/sidebar';
import { useUIStore, selectNavRailState } from '../stores/uiStore';

export const ClassicRail: React.FC = () => {
  const { pathname } = useLocation();
  const navRailState = useUIStore(selectNavRailState);
  const togglePinned = useUIStore((state) => state.togglePinned);

  return (
    <Sidebar
      collapsed={navRailState === 'rail'}
      currentPath={pathname}
      onCollapse={togglePinned}
    />
  );
};

export default ClassicRail;
