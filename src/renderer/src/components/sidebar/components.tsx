// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import symbolSvg from '../../assets/symbol.svg';
import {
  Users,
  Building2,
  // Network,
  Settings,
  Copy,
  Lightbulb,
  Bookmark,
  ShieldAlert,
} from 'lucide-react';
import {
  tid,
  type NavEntityType,
  type NavSection,
  type NavItem,
} from './navShared';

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

// tid, NavEntityType, NavSection and NavItem now live in ./navShared (leaf) so
// NavComponents can import them without importing this module (which re-exports
// NavComponents) — breaking a runtime import cycle. Re-exported here to preserve
// the public surface for existing consumers of ./components.
export { tid };
export type { NavEntityType, NavSection, NavItem };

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
  _actions?: { onNetworkClick?: () => void }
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
    // Network nav item hidden until feature is ready
    // {
    //   path: '/network',
    //   label: tNavigation('network'),
    //   icon: <Network size={16} />,
    //   entityType: 'contact',
    //   section: 'views',
    //   onClick: actions?.onNetworkClick,
    // },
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
      // Story 55.3: stalest-contacts re-check queue.
      path: '/recheck-queue',
      label: tNavigation('recheckQueue'),
      icon: <ShieldAlert size={16} />,
      entityType: 'contact',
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

/** Brand mark — orange gradient square with white symbol icon (collapsed sidebar) */
export const BrandMark: React.FC = () => (
  <div
    className="w-[34px] h-[34px] rounded-[9px] bg-gradient-to-br from-[#F2994A] to-[#e07740] flex items-center justify-center mx-auto mt-3 mb-2 flex-shrink-0 shadow-[0_2px_8px_rgba(242,153,74,0.35)]"
    aria-label="PersonalFLOW"
    role="img"
  >
    <img
      src={symbolSvg}
      alt=""
      className="w-[22px] h-[22px]"
      style={{ filter: 'brightness(0) invert(1)' }}
    />
  </div>
);

/** Brand lockup — small mark + "Personal" / "FLOW" wordmark (expanded sidebar header) */
export const BrandLockup: React.FC = () => (
  <div className="flex items-center px-3 py-3 border-b border-border/30 mb-1.5 flex-shrink-0">
    <div
      className="w-[22px] h-[22px] rounded-[6px] bg-gradient-to-br from-[#F2994A] to-[#e07740] flex items-center justify-center flex-shrink-0 shadow-[0_1px_6px_rgba(242,153,74,0.35)]"
      aria-hidden="true"
    >
      <img
        src={symbolSvg}
        alt=""
        className="w-[14px] h-[14px]"
        style={{ filter: 'brightness(0) invert(1)' }}
      />
    </div>
    <div
      className="ml-2 flex flex-col leading-none"
      role="img"
      aria-label="PersonalFLOW"
    >
      {/* Decorative text — the parent <div role="img" aria-label="PersonalFLOW">
          provides the accessible name. The two <span>s render the brand
          wordmark visually but are aria-hidden so axe-core does not flag
          their (intentionally low-contrast) decorative styling. */}
      <span
        aria-hidden="true"
        className="text-[0.68rem] font-normal text-foreground/50"
      >
        Personal
      </span>
      <span
        aria-hidden="true"
        className="text-[0.95rem] font-extrabold text-[#F2994A] tracking-widest leading-tight"
      >
        FLOW
      </span>
    </div>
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
