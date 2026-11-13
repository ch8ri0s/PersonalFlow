// SPDX-License-Identifier: EUPL-1.2
/**
 * The Classic rail's nav item list (Stories 87.3, 87.10): what `RailGroups`
 * renders, by group.
 */
import React from 'react';
import {
  House,
  Users,
  Building2,
  Network,
  Copy,
  Lightbulb,
  ShieldAlert,
  Bookmark,
  CheckSquare,
} from 'lucide-react';
import type { NavSection, NavItem } from './navShared';

export type { NavSection, NavItem };

/** One icon size in every sidebar state (DESIGN `icon-size`). */
const ICON_SIZE = 16;

/**
 * The Classic rail's nav items, by group (EXPERIENCE › Surfaces and nav
 * groups): VIEWS = Dashboard, Contacts, Companies, Tasks, Network; SMART LISTS =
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
      path: '/tasks',
      label: tNavigation('tasks'),
      icon: <CheckSquare size={ICON_SIZE} />,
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
