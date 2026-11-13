// SPDX-License-Identifier: EUPL-1.2
/**
 * RailNavItem — one sidebar row, the same DOM in every sidebar state
 * (Story 87.3, DESIGN `nav-item` / `nav-item-active`).
 *
 * - A router `<Link>` to its route, or — given `onSelect` — a `button`
 *   (Network, footer Settings). No `useNavigate` in `components/sidebar/`.
 * - Geometry: one 40 × 36px row on the rail (the full row width when labels
 *   show); the icon sits at the same 12px inset in every state, so it never
 *   moves. The label is hidden through the sidebar root's `data-state`
 *   (`rail`), and fades / slides in when it opens (Story 87.6).
 * - States: icon at 70% at rest, `nav-hover-bg` on hover, a 2px `focus-ring`
 *   with a 2px offset (inside the nav's padding, so no overflow clips it);
 *   active = `nav-active-bg` + the 2px `nav-active-bar` + bold label.
 * - `aria-current="page"` only when `isActive`, which the caller derives from
 *   `activeNavRoute` alone. Named by `aria-label` in every state; no tooltip.
 *   With a resolved `badgeCount > 0` the name is `navigation.itemWithCount`
 *   ("Duplicates, 3 pending" — the real count, not `99+`); the visual badge
 *   is `aria-hidden` and a change is never announced (Story 87.4).
 * - `data-rail-item` marks the row as one of the nav's roving-focus set,
 *   which the sidebar frame owns (Story 87.4). `railItem={false}` opts out
 *   (footer Settings in Graph mode, Story 87.10): the row is then its own
 *   Tab stop, `tabIndex=0` over any `-1` the Classic roving set left on it.
 * - Test ids: `sidebar-nav-link-<segment>`, with the legacy
 *   `sidebar-{collapsed|expanded}-content-nav-link-<segment>` as a hidden
 *   inert first child matching the state (Story 87.2).
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../hooks';
import type { NavRailState } from '../../stores/uiStore';
import { navLinkTestId, navSegment } from './navShared';

export const NAV_ROW_CLASS =
  'group/item relative flex h-shell-nav-item-height w-full min-w-0 items-center gap-shell-nav-icon-gap rounded-shell-lg pl-3 pr-shell-nav-item-padding-x text-left font-shell text-shell-nav-label text-shell-nav-fg transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-shell-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-shell-sidebar-bg';
/**
 * The label: on the rail invisible, transparent and 8px to the left; it fades
 * and slides in over the push transition's 180ms (instant under reduced
 * motion). Visibility keeps it out of hit-testing and the a11y tree's
 * visible text on the rail; the row is named by `aria-label` anyway.
 */
export const LABEL_CLASS =
  'min-w-0 flex-1 truncate translate-x-0 opacity-100 transition-[opacity,translate,visibility] duration-180 ease-out motion-reduce:transition-none group-data-[state=rail]/sidebar:invisible group-data-[state=rail]/sidebar:-translate-x-2 group-data-[state=rail]/sidebar:opacity-0';
export const NAV_ROW_REST_CLASS = 'hover:bg-shell-nav-hover-bg';
export const NAV_ROW_ACTIVE_CLASS = 'bg-shell-nav-active-bg';

/** The active row's 2px `nav-active-bar`, flush to the row's left edge. */
export const NavActiveBar: React.FC = () => (
  <span
    aria-hidden="true"
    data-testid="sidebar-nav-active-bar"
    className="absolute left-0 top-shell-active-bar-inset-y bottom-shell-active-bar-inset-y w-shell-active-bar-width rounded-shell-sm bg-shell-nav-active-bar"
  />
);

/** The row's 16px icon slot: 70% at rest, 100% when active or hovered. */
export const NavRowIcon: React.FC<{
  isActive: boolean;
  children: React.ReactNode;
}> = ({ isActive, children }) => (
  <span
    aria-hidden="true"
    className={`flex size-shell-icon-size shrink-0 items-center justify-center ${
      isActive ? 'opacity-100' : 'opacity-70 group-hover/item:opacity-100'
    }`}
  >
    {children}
  </span>
);

/**
 * The legacy state word of a sidebar state (Story 87.2 aliases):
 * `hover-expanded` shows labels, so it is `expanded` like `pinned`.
 */
export const legacyStateWord = (
  state: NavRailState
): 'collapsed' | 'expanded' => (state === 'rail' ? 'collapsed' : 'expanded');

export interface RailNavItemProps {
  /** The route of a link; for a button, the path its test id names. */
  path: string;
  label: string;
  icon: React.ReactNode;
  isActive: boolean;
  navRailState: NavRailState;
  /** Renders a `button` calling this instead of a router link. */
  onSelect?: () => void;
  /** A badge (pill or dot), placed at the row's right. */
  badge?: React.ReactNode;
  /** The badge's resolved count (`undefined` while loading): names the row. */
  badgeCount?: number;
  /**
   * `false`: no `data-rail-item` — the row is not in the roving set and is
   * its own Tab stop (Graph mode, Story 87.10). Default `true`.
   */
  railItem?: boolean;
  /** Hidden inert alias rendered as the row's first child. */
  leadingAlias?: React.ReactNode;
}

/** The row's accessible name: the label, plus the count when badged. */
export const useRailItemName = (label: string, badgeCount?: number): string => {
  const { tNavigation } = useTranslation();
  return badgeCount !== undefined && badgeCount > 0
    ? tNavigation('itemWithCount', { label, count: badgeCount })
    : label;
};

export const RailNavItem: React.FC<RailNavItemProps> = ({
  path,
  label,
  icon,
  isActive,
  navRailState,
  onSelect,
  badge,
  badgeCount,
  railItem = true,
  leadingAlias,
}) => {
  const accessibleName = useRailItemName(label, badgeCount);
  const testId = navLinkTestId(path);
  const segment = navSegment(path);
  const className = `${NAV_ROW_CLASS} ${
    isActive ? NAV_ROW_ACTIVE_CLASS : NAV_ROW_REST_CLASS
  }`;
  // Out of the roving set, the row is a plain Tab stop: `0` overrides a `-1`
  // the Classic set wrote on this same element before a mode switch.
  const railProps = railItem
    ? { 'data-rail-item': '' }
    : { tabIndex: 0 as const };
  const content = (
    <>
      {leadingAlias}
      {/* legacy test id — remove in Epic 88 */}
      <span
        hidden
        inert
        data-testid={`sidebar-${legacyStateWord(navRailState)}-content-nav-link-${segment}`}
      />
      {isActive && <NavActiveBar />}
      <NavRowIcon isActive={isActive}>{icon}</NavRowIcon>
      <span
        className={`${LABEL_CLASS} ${
          isActive ? 'text-shell-nav-label-active font-bold' : ''
        }`}
      >
        {label}
      </span>
      {badge}
    </>
  );

  if (onSelect) {
    return (
      <button
        type="button"
        onClick={onSelect}
        aria-label={accessibleName}
        aria-current={isActive ? 'page' : undefined}
        {...railProps}
        data-testid={testId}
        className={className}
      >
        {content}
      </button>
    );
  }

  return (
    <Link
      to={path}
      aria-label={accessibleName}
      aria-current={isActive ? 'page' : undefined}
      {...railProps}
      data-testid={testId}
      className={className}
    >
      {content}
    </Link>
  );
};

export default RailNavItem;
