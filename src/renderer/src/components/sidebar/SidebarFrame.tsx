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
 *   `--shell-pinned-width` in `hover-expanded` and `pinned` (Story 87.6).
 *   The push transition animates that width alone (180ms ease-out, instant
 *   under `prefers-reduced-motion`); the content column beside it is
 *   `flex-1 min-w-0`, so it reflows — there is no overlay at any width.
 *   `sidebar-bg`, a 1px right `sidebar-border` (an overlay strip, no layout
 *   width), rounded bottom corners. Only `hover-expanded` is elevated (the
 *   flyout shadow and a 10px right radius), from the end of the opening
 *   transition to the start of the closing one.
 * - `data-sidebar-transitioning` mirrors the slice's `transitioning`, which
 *   the controller commits from the root's own width transition.
 * - Pointer and focus (Story 87.6): the `<aside>` and the left-edge hot-zone
 *   call the pointer intents; one `focusin` / `focusout` pair calls
 *   `focusEntered` / `focusLeft` (`useSidebarIntents`). Timers, guards and
 *   commits belong to `useNavRailController`, which `AppShell` mounts with
 *   the same root ref (`rootRef`).
 * - The rail content's loading placeholder and error fallback fill `<nav>`,
 *   so a failure there leaves the brand mark and footer Settings in place.
 * - Both modes (Story 87.10): the same brand, header (pin), `<nav>`, spacer
 *   and footer, at the same width and state — a Classic ↔ Graph switch keeps
 *   this `<aside>` and its box, so the sidebar moves by 0px. Only `<nav>`'s
 *   content changes (the `classic` / `graph` registry entry).
 * - In Classic mode the first child is the legacy `sidebar-collapsed` /
 *   `sidebar-expanded` id matching the state, hidden and inert (Story 87.2
 *   aliases); the Graph rail content carries its own `graph-sidebar-*` ones.
 * - The Classic nav is one Tab stop with roving focus across the groups and
 *   footer Settings (`useRailRovingFocus`, Story 87.4): one `keydown`
 *   handler on the root, acting only on `[data-rail-item]` targets. In Graph
 *   mode nothing carries `data-rail-item`: the view-mode radiogroup handles
 *   its own keys (and prevents them) and footer Settings is a plain Tab stop.
 * - The one-time first-run hint (`RailHint`, Story 87.11) is mounted once
 *   here, a sibling of the hot-zone, anchored to the first rail item.
 */
import React, { useCallback, useRef } from 'react';
import type { RefObject } from 'react';
import { useTranslation } from '../../hooks';
import { useShellContext } from '../../hooks/ui/useShellContext';
import {
  useUIStore,
  selectNavRailState,
  selectSidebarTransitioning,
  selectViewMode,
} from '../../stores/uiStore';
import type { NavRailState } from '../../stores/uiStore';
import { BrandLockup, BrandMark } from './Brand';
import { RailFooter } from './RailFooter';
import { PinControl } from './PinControl';
import { legacyStateWord } from './RailNavItem';
import { RailHint } from './RailHint';
import { RailHotZone } from './RailHotZone';
import { useRailRovingFocus } from './useRailRovingFocus';
import { useSidebarIntents } from './useSidebarIntents';

/** The Graph rail content's view-mode radios (`graph-mode/GraphRail`). */
const GRAPH_VIEW_MODE_RADIO_SELECTOR = '[data-graph-view-modes] [role="radio"]';
/** Footer Settings, present in both modes whatever the rail content does. */
const SETTINGS_SELECTOR =
  '[data-testid="sidebar-footer"] [data-testid="sidebar-nav-link-settings"]';

const ROOT_CLASS =
  'group/sidebar relative flex h-full shrink-0 flex-col overflow-x-clip rounded-b-shell-xl bg-shell-sidebar-bg font-shell transition-[width] duration-180 ease-out motion-reduce:transition-none after:pointer-events-none after:absolute after:inset-y-0 after:right-0 after:w-px after:bg-shell-sidebar-border';
/** DESIGN › Elevation: the flyout only, with its 10px right edge. */
const ELEVATED_CLASS = 'z-10 rounded-r-shell-lg shadow-shell-flyout';

/** The root's width and elevation classes for a state. */
export const sidebarRootClass = (
  state: NavRailState,
  transitioning: boolean
): string => {
  const width =
    state === 'rail' ? 'w-shell-rail-width' : 'w-shell-pinned-width';
  const elevated = state === 'hover-expanded' && !transitioning;
  const classes = [ROOT_CLASS, width];
  if (elevated) classes.push(ELEVATED_CLASS);
  return classes.join(' ');
};

/**
 * The brand slot: the same height in every state, so rows never move. The
 * pin (Story 87.8) sits outside the mark / lockup swap so it never remounts;
 * on the rail it stays in the DOM with `visibility: hidden`.
 */
const SidebarBrand: React.FC<{
  isRail: boolean;
  focusFallback: () => HTMLElement | null;
}> = ({ isRail, focusFallback }) => (
  <div
    data-testid="sidebar-brand"
    className={`relative flex h-[54px] shrink-0 items-center ${
      isRail ? 'justify-center' : 'px-shell-rail-padding-x'
    }`}
  >
    {isRail ? (
      <BrandMark />
    ) : (
      // The right padding reserves the pin's width, so a long lockup never
      // runs under it.
      <div className="flex h-10 w-full min-w-0 items-center pl-1 pr-shell-pin">
        <BrandLockup />
      </div>
    )}
    <PinControl
      variant="pin"
      hidden={isRail}
      focusFallback={focusFallback}
      data-testid="sidebar-pin"
      className="absolute top-1/2 right-4 -translate-y-1/2"
    />
  </div>
);

interface SidebarFrameProps {
  children: React.ReactNode;
  /** The root ref `AppShell` shares with `useNavRailController`. */
  rootRef?: RefObject<HTMLElement | null>;
}

export const SidebarFrame: React.FC<SidebarFrameProps> = ({
  children,
  rootRef: sharedRootRef,
}) => {
  const { tSidebar } = useTranslation();
  const navRailState = useUIStore(selectNavRailState);
  const transitioning = useUIStore(selectSidebarTransitioning);
  const isClassic = useUIStore(selectViewMode) === 'classic';
  const isRail = navRailState === 'rail';
  const { activeNavRoute } = useShellContext();
  const ownRootRef = useRef<HTMLElement>(null);
  const rootRef = sharedRootRef ?? ownRootRef;
  const handleRailKeyDown = useRailRovingFocus(rootRef, activeNavRoute);
  const { onPointerEnter, onPointerLeave, onFocus, onBlur } =
    useSidebarIntents(rootRef);
  // The nav's tab stop: where focus goes from a pin hidden under it — the
  // Classic roving item, or in Graph mode the view-mode radiogroup's checked
  // radio; footer Settings while the rail content is loading or failed. By
  // mode: a suspended switch keeps the other mode's content mounted, hidden.
  // Read `tabIndex` itself — a link or button at 0 carries no attribute.
  const currentRailItem = useCallback(() => {
    const root = rootRef.current;
    if (!root) return null;
    const items = root.querySelectorAll<HTMLElement>(
      isClassic ? '[data-rail-item]' : GRAPH_VIEW_MODE_RADIO_SELECTOR
    );
    return (
      Array.from(items).find((item) => item.tabIndex === 0) ??
      root.querySelector<HTMLElement>(SETTINGS_SELECTOR)
    );
  }, [rootRef, isClassic]);

  // The 1px right border is an `after:` strip, so it takes no layout width:
  // rail rows stay exactly 40px (64 − 2 × 12). The hot-zone is a sibling in
  // the React tree, so moving between it and the aside fires leave / enter.
  // The aside delegates rail arrow-key navigation to its focusable children and
  // tracks hover for the expand/collapse push; it is never itself a target.
  return (
    <>
      <aside // NOSONAR S6847
        ref={rootRef}
        onKeyDown={handleRailKeyDown}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        onFocus={onFocus}
        onBlur={onBlur}
        data-testid="sidebar"
        data-state={navRailState}
        data-sidebar-transitioning={transitioning ? '' : undefined}
        aria-label={tSidebar('region')}
        className={sidebarRootClass(navRailState, transitioning)}
      >
        {isClassic && (
          // legacy test id — remove in Epic 88
          <span
            hidden
            inert
            data-testid={`sidebar-${legacyStateWord(navRailState)}`}
          />
        )}
        <SidebarBrand isRail={isRail} focusFallback={currentRailItem} />
        <nav
          aria-label={tSidebar('navLandmark')}
          data-testid="sidebar-nav"
          className="flex min-h-0 shrink flex-col overflow-y-auto px-shell-rail-padding-x py-1.5"
        >
          {children}
        </nav>
        <div aria-hidden="true" className="flex-1" />
        <RailFooter navRailState={navRailState} isGraphMode={!isClassic} />
      </aside>
      <RailHotZone
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
      />
      <RailHint rootRef={rootRef} />
    </>
  );
};

export default SidebarFrame;
