// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import symbolSvg from '../../assets/symbol.svg';
import {
  Users,
  Building2,
  Network,
  Settings,
  Copy,
  Lightbulb,
  Bookmark,
} from 'lucide-react';

/**
 * Stripe-style layered shadow: tight edge + soft diffuse glow.
 * Light: subtle. Dark: stronger to remain visible on dark backgrounds.
 */
export const SIDEBAR_SHADOW_LIGHT =
  '1px 0 3px rgba(0,0,0,0.04), 4px 0 16px rgba(0,0,0,0.04)';
export const SIDEBAR_SHADOW_DARK =
  '1px 0 4px rgba(0,0,0,0.3), 6px 0 20px rgba(0,0,0,0.25)';

/** Shared hook: returns the appropriate shadow string for current dark/light mode */
export function useDarkModeShadow(): string {
  const [shadow, setShadow] = React.useState(() =>
    document.documentElement.classList.contains('dark')
      ? SIDEBAR_SHADOW_DARK
      : SIDEBAR_SHADOW_LIGHT
  );

  React.useEffect(() => {
    const observer = new MutationObserver(() => {
      const isDark = document.documentElement.classList.contains('dark');
      setShadow(isDark ? SIDEBAR_SHADOW_DARK : SIDEBAR_SHADOW_LIGHT);
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);

  return shadow;
}

/** Helper to generate test IDs with prefix */
export const tid = (
  prefix: string | undefined,
  suffix: string,
  fallbackPrefix: string
): string => (prefix ? `${prefix}-${suffix}` : `${fallbackPrefix}-${suffix}`);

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
  icon: React.ReactNode;
  badge?: number;
  entityType?: NavEntityType;
  section: NavSection;
  /** Custom click handler — bypasses normal Link navigation */
  onClick?: () => void;
}

/** Entity-type accent colors for the left bar and tinted backgrounds */
export const ENTITY_ACCENT_COLORS: Record<NavEntityType, string> = {
  contact: '#3b82f6',
  company: '#10b981',
  email: '#6366f1',
  meeting: '#f59e0b',
  note: '#64748b',
};

/** Build navigation items organized by section */
export function buildNavItems(
  tNavigation: (key: string) => string,
  badges?: { duplicates?: number },
  actions?: { onNetworkClick?: () => void }
): NavItem[] {
  return [
    {
      path: '/contacts',
      label: tNavigation('contacts'),
      icon: <Users size={16} />,
      entityType: 'contact',
      section: 'views',
    },
    {
      path: '/companies',
      label: tNavigation('companies'),
      icon: <Building2 size={16} />,
      entityType: 'company',
      section: 'views',
    },
    {
      path: '/network',
      label: tNavigation('network'),
      icon: <Network size={16} />,
      entityType: 'contact',
      section: 'views',
      onClick: actions?.onNetworkClick,
    },
    {
      path: '/duplicates',
      label: tNavigation('duplicates'),
      icon: <Copy size={16} />,
      badge: badges?.duplicates,
      entityType: 'contact',
      section: 'smartLists',
    },
    {
      path: '/suggestions',
      label: tNavigation('suggestions'),
      icon: <Lightbulb size={16} />,
      entityType: 'email',
      section: 'smartLists',
    },
    {
      path: '/bookmarks',
      label: tNavigation('bookmarks'),
      icon: <Bookmark size={16} />,
      entityType: 'contact',
      section: 'smartLists',
    },
    {
      path: '/settings',
      label: tNavigation('settings'),
      icon: <Settings size={16} />,
      section: 'bottom',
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

export const SidebarLogo: React.FC<{
  isDev: boolean;
  testIdPrefix?: string;
  fallbackPrefix: string;
}> = ({ isDev, testIdPrefix, fallbackPrefix }) => (
  <div
    data-testid={tid(testIdPrefix, 'logo', fallbackPrefix)}
    className="w-8 h-8 relative flex items-center justify-center"
  >
    <img src={symbolSvg} alt="PersonalFLOW" className="w-8 h-8" />
    {isDev && (
      <span
        data-testid={tid(testIdPrefix, 'dev-badge', fallbackPrefix)}
        className="absolute -top-1 -right-1 text-[8px] bg-orange-500 text-white px-0.5 rounded font-bold"
      >
        DEV
      </span>
    )}
  </div>
);

// Re-export UI components from NavComponents
export {
  CollapsedNavItem,
  ExpandedNavItem,
  UserDropdownMenu,
  CollapsedUserTrigger,
  ExpandedUserTrigger,
} from './NavComponents';
