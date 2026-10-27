// SPDX-License-Identifier: EUPL-1.2
/**
 * GraphRail — the Graph-mode rail content (Stories 86.7, 87.3; AD-103).
 *
 * A no-prop adapter around today's `GraphSidebar`: collapsed while
 * `selectNavRailState` is `rail`, expanded otherwise, so it fills the sidebar
 * frame at the frame's width (the frame owns the root id, `data-state` and
 * the width). The registry reaches this module only through `React.lazy`,
 * which keeps the sidebar's graph imports out of the startup chunk. Story
 * 87.10 replaces the sidebar it wraps.
 */
import React from 'react';
import { GraphSidebar } from '../components/sidebar/GraphSidebar';
import { useUIStore, selectNavRailState } from '../stores/uiStore';

export const GraphRail: React.FC = () => {
  const collapsed = useUIStore(selectNavRailState) === 'rail';

  return <GraphSidebar collapsed={collapsed} />;
};

export default GraphRail;
