// SPDX-License-Identifier: EUPL-1.2
/**
 * GraphRail — the Graph-mode rail content (Story 86.7, AD-103).
 *
 * A no-prop adapter around today's `GraphSidebar`: it reads the shared
 * nav-rail state (Story 86.1) itself, so the shell renders it from
 * `railRegistry.graph` without passing anything. The registry reaches this
 * module only through `React.lazy`, which keeps the sidebar's graph imports
 * out of the startup chunk. Epic 87 replaces the sidebar it wraps.
 */
import React from 'react';
import { GraphSidebar } from '../components/sidebar/GraphSidebar';
import { useUIStore, selectNavRailState } from '../stores/uiStore';

export const GraphRail: React.FC = () => {
  const navRailState = useUIStore(selectNavRailState);
  const togglePinned = useUIStore((state) => state.togglePinned);

  return (
    <GraphSidebar
      collapsed={navRailState === 'rail'}
      navRailState={navRailState}
      onCollapse={togglePinned}
    />
  );
};

export default GraphRail;
