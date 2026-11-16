// SPDX-License-Identifier: EUPL-1.2
/**
 * ClassicRail — the Classic-mode rail content (Stories 86.3, 87.3; AD-103).
 *
 * A no-prop adapter around the three nav groups: it reads the shared
 * nav-rail state (Story 86.1) and the shell's `activeNavRoute`
 * (`useShellContext`, Story 86.4 — the only input that marks a nav item
 * current), so the shell renders it from `railRegistry.classic` without
 * passing anything. The sidebar frame around it owns the brand, the footer
 * and the width.
 */
import React from 'react';
import { RailGroups } from '../components/sidebar/RailGroups';
import { useShellContext } from '../hooks/ui/useShellContext';
import { useUIStore, selectNavRailState } from '../stores/uiStore';

export const ClassicRail: React.FC = () => {
  const { activeNavRoute } = useShellContext();
  const navRailState = useUIStore(selectNavRailState);

  return (
    <RailGroups activeNavRoute={activeNavRoute} navRailState={navRailState} />
  );
};

export default ClassicRail;
