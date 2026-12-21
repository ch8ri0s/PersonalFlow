// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared sidebar nav primitives: the nav item type, its stable test id and
 * the one "is this item current" check (Stories 86.4, 87.2, 87.3).
 */
import type { ReactNode } from 'react';
import { getNavRoute } from '../../utils/routeMetadata';

/** The rail group a nav item belongs to (Story 87.3). */
export type NavSection = 'views' | 'smartLists' | 'library';

export interface NavItem {
  /**
   * The route a link item opens; for an action item (Network) the path its
   * test id names. Never compared with the pathname.
   */
  path: string;
  label: string;
  icon: ReactNode;
  /** Pending count shown as a badge; absent while unknown. */
  badge?: number;
  /**
   * `switchToGraph`: a `button` that enters Graph mode (Network) and is never
   * `aria-current`. Absent: a router `<Link>` to `path`.
   */
  action?: 'switchToGraph';
  section: NavSection;
}

/**
 * A nav path's segment: its nav route without the leading `/` (`getNavRoute`;
 * `/contacts/42` → `contacts`, `/` → `dashboard`, `''` → `''`). It names the
 * item's test ids.
 */
export const navSegment = (itemPath: string): string =>
  (getNavRoute(itemPath) ?? '/').slice(1);

/**
 * The nav link's stable test id (Story 87.2): `sidebar-nav-link-<segment>`.
 * The same id in the rail and pinned states.
 */
export const navLinkTestId = (itemPath: string): string =>
  `sidebar-nav-link-${navSegment(itemPath)}`;

/**
 * Whether a nav item is the current page (Story 86.4, AD-112): its path's nav
 * route (first segment) equals the shell's `activeNavRoute`. The one check
 * that decides the active item and its `aria-current`.
 */
export const isNavItemActive = (
  itemPath: string,
  activeNavRoute: string | null
): boolean =>
  activeNavRoute !== null && getNavRoute(itemPath) === activeNavRoute;
