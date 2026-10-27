// SPDX-License-Identifier: EUPL-1.2
/**
 * SidebarFrame — the one sidebar element, in every state and both modes
 * (Story 87.3; AD-103, AD-104, AD-110, AD-114).
 *
 * `<aside data-testid="sidebar" data-state>` → brand → `<nav>` holding the
 * rail content (`children`: the shell's rail boundary, which `AppShell`
 * passes in, since `components/` never imports `layout/`) → spacer → footer.
 *
 * - `data-state` is `selectNavRailState` verbatim; nothing maps it. Rail
 *   content toggles its labels through it (`group/sidebar`).
 * - Only the frame sets a width: `--shell-rail-width` on the rail,
 *   `--shell-pinned-width` otherwise. `sidebar-bg`, a 1px right
 *   `sidebar-border` (an overlay strip, no layout width), rounded bottom
 *   corners, no shadow.
 * - The rail content's loading placeholder and error fallback fill `<nav>`,
 *   so a failure there leaves the brand mark and footer Settings in place.
 * - Graph mode (until Story 87.10): the frame renders `children` alone; the
 *   Graph rail adapter brings its own brand and Settings.
 * - In Classic mode the first child is the legacy `sidebar-collapsed` /
 *   `sidebar-expanded` id matching the state, hidden and inert (Story 87.2
 *   aliases); Graph mode keeps its own `graph-sidebar-*` aliases.
 * - The Classic nav is one Tab stop with roving focus across the groups and
 *   footer Settings (`useRailRovingFocus`, Story 87.4): one `keydown`
 *   handler on the root, acting only on `[data-rail-item]` targets.
 */
import React, { useRef } from 'react';
import { useTranslation } from '../../hooks';
import { useShellContext } from '../../hooks/ui/useShellContext';
import {
  useUIStore,
  selectNavRailState,
  selectViewMode,
} from '../../stores/uiStore';
import { BrandLockup, BrandMark } from './components';
import { RailFooter } from './RailFooter';
import { legacyStateWord } from './RailNavItem';
import { useRailRovingFocus } from './useRailRovingFocus';

/** The brand slot: the same height in every state, so rows never move. */
const SidebarBrand: React.FC<{ isRail: boolean }> = ({ isRail }) => (
  <div
    data-testid="sidebar-brand"
    className={`flex h-[54px] shrink-0 items-center ${
      isRail ? 'justify-center' : 'px-shell-rail-padding-x'
    }`}
  >
    {isRail ? (
      <BrandMark />
    ) : (
      <div className="flex h-10 w-full items-center px-1">
        <BrandLockup />
      </div>
    )}
  </div>
);

export const SidebarFrame: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { tSidebar } = useTranslation();
  const navRailState = useUIStore(selectNavRailState);
  const isClassic = useUIStore(selectViewMode) === 'classic';
  const isRail = navRailState === 'rail';
  const { activeNavRoute } = useShellContext();
  const rootRef = useRef<HTMLElement>(null);
  const handleRailKeyDown = useRailRovingFocus(rootRef, activeNavRoute);

  // The 1px right border is an `after:` strip, so it takes no layout width:
  // rail rows stay exactly 40px (64 − 2 × 12).
  return (
    <aside
      ref={rootRef}
      onKeyDown={handleRailKeyDown}
      data-testid="sidebar"
      data-state={navRailState}
      aria-label={tSidebar('region')}
      className={`group/sidebar relative flex h-full shrink-0 flex-col rounded-b-shell-xl bg-shell-sidebar-bg font-shell after:pointer-events-none after:absolute after:inset-y-0 after:right-0 after:w-px after:bg-shell-sidebar-border ${
        isRail ? 'w-shell-rail-width' : 'w-shell-pinned-width'
      }`}
    >
      {isClassic && (
        // legacy test id — remove in Epic 88
        <span
          hidden
          inert
          data-testid={`sidebar-${legacyStateWord(navRailState)}`}
        />
      )}
      {isClassic && <SidebarBrand isRail={isRail} />}
      <nav
        aria-label={tSidebar('navLandmark')}
        data-testid="sidebar-nav"
        className={
          isClassic
            ? 'flex min-h-0 shrink flex-col overflow-y-auto px-shell-rail-padding-x py-1.5'
            : 'flex min-h-0 flex-1 flex-col'
        }
      >
        {children}
      </nav>
      {isClassic && (
        <>
          <div aria-hidden="true" className="flex-1" />
          <RailFooter navRailState={navRailState} />
        </>
      )}
    </aside>
  );
};

export default SidebarFrame;
