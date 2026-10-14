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
  | 'contact'
  | 'company'
  | 'email'
  | 'meeting'
  | 'note';

/** Section for grouping nav items */
export type NavSection = 'views' | 'smartLists' | 'bottom';

export interface NavItem {
  path: string;
  label: string;
  icon: ReactNode;
  badge?: number;
  entityType?: NavEntityType;
  section: NavSection;
  /** Custom click handler — bypasses normal Link navigation */
  onClick?: () => void;
}

/** Helper to generate test IDs with prefix */
export const tid = (
  prefix: string | undefined,
  suffix: string,
  fallbackPrefix: string
): string => (prefix ? `${prefix}-${suffix}` : `${fallbackPrefix}-${suffix}`);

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
