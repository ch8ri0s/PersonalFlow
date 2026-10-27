// SPDX-License-Identifier: EUPL-1.2
/**
 * Sidebar building blocks (Story 87.3): the Classic nav item list and the
 * brand mark / lockup, shared by the sidebar frame and, until Story 87.10,
 * `GraphSidebar`.
 */
import React from 'react';
import symbolSvg from '../../assets/symbol.svg';
import {
  House,
  Users,
  Building2,
  Network,
  Copy,
  Lightbulb,
  ShieldAlert,
  Bookmark,
} from 'lucide-react';
import type { NavSection, NavItem } from './navShared';

export type { NavSection, NavItem };

/** One icon size in every sidebar state (DESIGN `icon-size`). */
const ICON_SIZE = 16;

/**
 * The Classic rail's nav items, by group (EXPERIENCE › Surfaces and nav
 * groups): VIEWS = Dashboard, Contacts, Companies, Network; SMART LISTS =
 * Duplicates, AI Suggestions, Re-check Queue; LIBRARY = Bookmarks. Settings
 * lives in the frame's footer. `badges.duplicates` is the resolved pending
 * count, or absent while it loads.
 */
export function buildNavItems(
  tNavigation: (key: string) => string,
  badges?: { duplicates?: number }
): NavItem[] {
  return [
    {
      path: '/dashboard',
      label: tNavigation('dashboard'),
      icon: <House size={ICON_SIZE} />,
      section: 'views',
    },
    {
      path: '/contacts',
      label: tNavigation('contacts'),
      icon: <Users size={ICON_SIZE} />,
      section: 'views',
    },
    {
      path: '/companies',
      label: tNavigation('companies'),
      icon: <Building2 size={ICON_SIZE} />,
      section: 'views',
    },
    {
      // Enters Graph mode; the `/network` page route has no item.
      path: '/network',
      label: tNavigation('network'),
      icon: <Network size={ICON_SIZE} />,
      action: 'switchToGraph',
      section: 'views',
    },
    {
      path: '/duplicates',
      label: tNavigation('duplicates'),
      icon: <Copy size={ICON_SIZE} />,
      badge: badges?.duplicates,
      section: 'smartLists',
    },
    {
      path: '/suggestions',
      label: tNavigation('suggestions'),
      icon: <Lightbulb size={ICON_SIZE} />,
      section: 'smartLists',
    },
    {
      // Story 55.3: stalest-contacts re-check queue.
      path: '/recheck-queue',
      label: tNavigation('recheckQueue'),
      icon: <ShieldAlert size={ICON_SIZE} />,
      section: 'smartLists',
    },
    {
      path: '/bookmarks',
      label: tNavigation('bookmarks'),
      icon: <Bookmark size={ICON_SIZE} />,
      section: 'library',
    },
  ];
}

/** Get items filtered by section */
export function getNavSection(
  items: NavItem[],
  section: NavSection
): NavItem[] {
  return items.filter((item) => item.section === section);
}

/** The white brand symbol on the gradient (decorative). */
const BrandSymbol: React.FC<{ className: string }> = ({ className }) => (
  <img
    src={symbolSvg}
    alt=""
    aria-hidden="true"
    className={className}
    style={{ filter: 'brightness(0) invert(1)' }}
  />
);

/**
 * Brand mark (rail): the 34px palette-accent gradient square with the white
 * symbol. Non-interactive `role="img"` named "PersonalFLOW"; no tooltip.
 */
export const BrandMark: React.FC = () => (
  <div
    className="w-[34px] h-[34px] rounded-[9px] bg-gradient-to-br from-shell-brand-mark-from to-shell-brand-mark-to flex items-center justify-center flex-shrink-0 shadow-shell-brand-glow"
    role="img"
    aria-label="PersonalFLOW"
    data-testid="sidebar-brand-mark"
  >
    <BrandSymbol className="w-[22px] h-[22px]" />
  </div>
);

/**
 * Brand lockup (labels visible): a 22px mark + the "Personal" / "FLOW"
 * wordmark. The whole lockup is one non-interactive `role="img"` named
 * "PersonalFLOW"; the wordmark spans are decorative (`aria-hidden`), so the
 * logotype's intentionally low-contrast orange is exempt (DESIGN › Colors).
 */
export const BrandLockup: React.FC = () => (
  <div
    className="flex items-center gap-2"
    role="img"
    aria-label="PersonalFLOW"
    data-testid="sidebar-brand-lockup"
  >
    <div
      className="w-[22px] h-[22px] rounded-shell-sm bg-gradient-to-br from-shell-brand-mark-from to-shell-brand-mark-to flex items-center justify-center flex-shrink-0 shadow-shell-brand-glow-sm"
      aria-hidden="true"
    >
      <BrandSymbol className="w-[14px] h-[14px]" />
    </div>
    <div className="flex flex-col leading-none" aria-hidden="true">
      <span
        aria-hidden="true"
        className="text-shell-brand-wordmark-prefix text-shell-nav-fg/50"
      >
        Personal
      </span>
      <span
        aria-hidden="true"
        className="text-shell-brand-wordmark text-shell-accent-orange"
      >
        FLOW
      </span>
    </div>
  </div>
);
