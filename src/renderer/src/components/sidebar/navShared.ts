// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared sidebar nav primitives (types + the test-id helper) used by BOTH the
 * `components` module and `NavComponents`.
 *
 * Extracted to a leaf module so `NavComponents` no longer imports from
 * `components` (which re-exports the NavComponents UI components) — which
 * previously formed a runtime import cycle (components <-> NavComponents).
 */
import type { ReactNode } from 'react';
import { getNavRoute } from '../../utils/routeMetadata';

/** Entity type for tinting active states */
export type NavEntityType =
  'contact' | 'company' | 'email' | 'meeting' | 'note';

/** Section for grouping nav items */
export type NavSection = 'views' | 'smartLists' | 'bottom';

export interface NavItem {
  path: string;
  label: string;
  icon: ReactNode;
  badge?: number;
  entityType?: NavEntityType;
  section: NavSection;
}

/** Helper to generate test IDs with prefix */
export const tid = (
  prefix: string | undefined,
  suffix: string,
  fallbackPrefix: string
): string => (prefix ? `${prefix}-${suffix}` : `${fallbackPrefix}-${suffix}`);

/**
 * The nav link's stable test id (Story 87.2): `sidebar-nav-link-<segment>`,
 * where segment is the path's first segment (`getNavRoute`). The same id in
 * the rail and pinned states.
 */
export const navLinkTestId = (itemPath: string): string =>
  `sidebar-nav-link-${(getNavRoute(itemPath) ?? '/').slice(1)}`;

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
