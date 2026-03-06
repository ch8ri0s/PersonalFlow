// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  Building2,
  Network,
  Settings,
  Copy,
  Lightbulb,
  Bookmark,
  Info,
  User,
  LogOut,
} from 'lucide-react';
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '../../ui';
import { getInitials } from '../../utils/getInitials';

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
    className="w-8 h-8 rounded-md flex items-center justify-center bg-blue-primary text-white relative"
  >
    <span className="font-bold">P</span>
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

interface UserMenuHeaderProps {
  testIdPrefix?: string;
  fallbackPrefix: string;
  userName?: string;
  userEmail?: string;
  avatarPath?: string;
}

const UserMenuHeader: React.FC<UserMenuHeaderProps> = ({
  testIdPrefix,
  fallbackPrefix,
  userName,
  userEmail,
  avatarPath,
}) => {
  const displayName = userName || 'User';
  const initials = getInitials(displayName);
  return (
    <div
      data-testid={tid(testIdPrefix, 'user-menu-header', fallbackPrefix)}
      className="flex items-center justify-start p-2"
    >
      <Avatar className="h-8 w-8 mr-3">
        {avatarPath ? <AvatarImage src={avatarPath} alt={displayName} /> : null}
        <AvatarFallback className="bg-blue-accent text-blue-primary">
          {initials}
        </AvatarFallback>
      </Avatar>
      <div className="flex flex-col space-y-1">
        <p className="text-sm font-medium text-foreground">{displayName}</p>
        {userEmail && (
          <p className="text-xs text-muted-foreground">{userEmail}</p>
        )}
      </div>
    </div>
  );
};

interface UserMenuItemsProps {
  testIdPrefix?: string;
  fallbackPrefix: string;
  onAboutClick: () => void;
  onNavigate?: (path: string) => void;
  tSidebar: (key: string) => string;
}

const UserMenuItems: React.FC<UserMenuItemsProps> = ({
  testIdPrefix,
  fallbackPrefix,
  onAboutClick,
  tSidebar,
}) => (
  <>
    <DropdownMenuItem
      data-testid={tid(testIdPrefix, 'user-menu-about', fallbackPrefix)}
      onClick={onAboutClick}
    >
      <Info size={16} className="mr-2" />
      <span>{tSidebar('aboutPersonalCRM')}</span>
    </DropdownMenuItem>
    <DropdownMenuItem
      data-testid={tid(testIdPrefix, 'user-menu-settings', fallbackPrefix)}
      onClick={() => (window.location.href = '/settings')}
    >
      <User size={16} className="mr-2" />
      <span>{tSidebar('profileSettings')}</span>
    </DropdownMenuItem>
    <DropdownMenuItem
      data-testid={tid(testIdPrefix, 'user-menu-logout', fallbackPrefix)}
      onClick={() => (window.location.href = '/dashboard')}
    >
      <LogOut size={16} className="mr-2" />
      <span>{tSidebar('logout')}</span>
    </DropdownMenuItem>
  </>
);

interface UserDropdownMenuProps {
  testIdPrefix?: string;
  fallbackPrefix: string;
  onAboutClick: () => void;
  onNavigate: (path: string) => void;
  tSidebar: (key: string) => string;
  trigger: React.ReactNode;
  userName?: string;
  userEmail?: string;
  avatarPath?: string;
}

export const UserDropdownMenu: React.FC<UserDropdownMenuProps> = ({
  testIdPrefix,
  fallbackPrefix,
  onAboutClick,
  onNavigate,
  tSidebar,
  trigger,
  userName,
  userEmail,
  avatarPath,
}) => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
    <DropdownMenuContent
      data-testid={tid(testIdPrefix, 'user-menu', fallbackPrefix)}
      align="end"
      className="w-56"
    >
      <UserMenuHeader
        testIdPrefix={testIdPrefix}
        fallbackPrefix={fallbackPrefix}
        userName={userName}
        userEmail={userEmail}
        avatarPath={avatarPath}
      />
      <DropdownMenuSeparator />
      <UserMenuItems
        testIdPrefix={testIdPrefix}
        fallbackPrefix={fallbackPrefix}
        onAboutClick={onAboutClick}
        onNavigate={onNavigate}
        tSidebar={tSidebar}
      />
    </DropdownMenuContent>
  </DropdownMenu>
);

/** Badge sub-component shared by Collapsed and Expanded nav items */
const NavBadge: React.FC<{
  badge: number;
  itemPath: string;
  testIdPrefix?: string;
  fallbackPrefix: string;
  tNavigation: (key: string, options?: { count: number }) => string;
}> = ({ badge, itemPath, testIdPrefix, fallbackPrefix, tNavigation }) => (
  <TooltipProvider>
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          data-testid={tid(
            testIdPrefix,
            `nav-badge-${itemPath.slice(1)}`,
            fallbackPrefix
          )}
          className="absolute -top-0.5 -right-0.5 inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full text-[10px] font-medium bg-destructive text-destructive-foreground"
          aria-label={tNavigation('badge.pending', { count: badge })}
        >
          {badge > 99 ? '99+' : badge}
        </span>
      </TooltipTrigger>
      <TooltipContent>
        <p>{tNavigation('badge.pendingDuplicates', { count: badge })}</p>
      </TooltipContent>
    </Tooltip>
  </TooltipProvider>
);

interface NavItemBaseProps {
  item: NavItem;
  currentPath?: string;
  testIdPrefix?: string;
  fallbackPrefix: string;
  tNavigation: (key: string, options?: { count: number }) => string;
}

export const CollapsedNavItem: React.FC<NavItemBaseProps> = ({
  item,
  currentPath,
  testIdPrefix,
  fallbackPrefix,
  tNavigation,
}) => {
  const isActive = currentPath?.startsWith(item.path);
  const sharedClassName = `h-10 w-10 rounded-md flex items-center justify-center transition-colors relative ${
    isActive
      ? 'bg-[var(--blue-primary)] text-white'
      : 'text-sidebar-foreground hover:bg-sidebar-accent'
  }`;
  const content = (
    <>
      <span style={{ opacity: isActive ? 1 : 0.7 }}>{item.icon}</span>
      {item.badge != null && item.badge > 0 && (
        <NavBadge
          badge={item.badge}
          itemPath={item.path}
          testIdPrefix={testIdPrefix}
          fallbackPrefix={fallbackPrefix}
          tNavigation={tNavigation}
        />
      )}
    </>
  );
  return (
    <div
      key={item.path}
      data-testid={tid(
        testIdPrefix,
        `nav-item-${item.path.slice(1)}`,
        fallbackPrefix
      )}
      className="mb-1 px-2"
    >
      {item.onClick ? (
        <button
          data-testid={tid(
            testIdPrefix,
            `nav-link-${item.path.slice(1)}`,
            fallbackPrefix
          )}
          onClick={item.onClick}
          className={sharedClassName}
        >
          {content}
        </button>
      ) : (
        <Link
          to={item.path}
          data-testid={tid(
            testIdPrefix,
            `nav-link-${item.path.slice(1)}`,
            fallbackPrefix
          )}
          className={sharedClassName}
        >
          {content}
        </Link>
      )}
    </div>
  );
};

export const ExpandedNavItem: React.FC<NavItemBaseProps> = ({
  item,
  currentPath,
  testIdPrefix,
  fallbackPrefix,
  tNavigation,
}) => {
  const isActive = currentPath?.startsWith(item.path);
  const sharedClassName = `relative h-9 mb-0.5 px-3 rounded-md flex items-center gap-2.5 transition-colors ${
    isActive
      ? 'bg-[var(--blue-primary)] text-white'
      : 'text-sidebar-foreground hover:bg-sidebar-accent'
  }`;
  const content = (
    <>
      <span
        className="transition-opacity"
        style={{ opacity: isActive ? 1 : 0.7 }}
      >
        {item.icon}
      </span>
      <span className="text-sm font-medium flex-1">{item.label}</span>
      {item.badge != null && item.badge > 0 && (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <span
                data-testid={tid(
                  testIdPrefix,
                  `nav-badge-${item.path.slice(1)}`,
                  fallbackPrefix
                )}
                className="ml-auto inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-xs font-medium bg-destructive text-destructive-foreground"
                aria-label={tNavigation('badge.pending', { count: item.badge })}
              >
                {item.badge > 99 ? '99+' : item.badge}
              </span>
            </TooltipTrigger>
            <TooltipContent>
              <p>
                {tNavigation('badge.pendingDuplicates', { count: item.badge })}
              </p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}
    </>
  );
  if (item.onClick) {
    return (
      <button
        key={item.path}
        data-testid={tid(
          testIdPrefix,
          `nav-link-${item.path.slice(1)}`,
          fallbackPrefix
        )}
        onClick={item.onClick}
        className={sharedClassName}
      >
        {content}
      </button>
    );
  }
  return (
    <Link
      key={item.path}
      to={item.path}
      data-testid={tid(
        testIdPrefix,
        `nav-link-${item.path.slice(1)}`,
        fallbackPrefix
      )}
      className={sharedClassName}
    >
      {content}
    </Link>
  );
};

export const CollapsedUserTrigger: React.FC<{
  testIdPrefix?: string;
  fallbackPrefix: string;
  userName?: string;
  avatarPath?: string;
}> = ({ testIdPrefix, fallbackPrefix, userName, avatarPath }) => {
  const initials = getInitials(userName || '');
  return (
    <button
      data-testid={tid(testIdPrefix, 'user-menu-trigger', fallbackPrefix)}
      className="cursor-pointer"
    >
      <Avatar className="h-8 w-8">
        {avatarPath ? (
          <AvatarImage src={avatarPath} alt={userName || 'User'} />
        ) : null}
        <AvatarFallback className="bg-blue-accent text-blue-primary">
          {initials}
        </AvatarFallback>
      </Avatar>
    </button>
  );
};

export const ExpandedUserTrigger: React.FC<{
  testIdPrefix?: string;
  fallbackPrefix: string;
  userName?: string;
  userEmail?: string;
  avatarPath?: string;
}> = ({ testIdPrefix, fallbackPrefix, userName, userEmail, avatarPath }) => {
  const displayName = userName || 'User';
  const initials = getInitials(displayName);
  return (
    <div
      data-testid={tid(testIdPrefix, 'user-menu-trigger', fallbackPrefix)}
      className="flex items-center gap-2 cursor-pointer hover:bg-sidebar-accent p-1 rounded-md transition-colors"
    >
      <Avatar className="h-8 w-8">
        {avatarPath ? <AvatarImage src={avatarPath} alt={displayName} /> : null}
        <AvatarFallback className="bg-blue-accent text-blue-primary">
          {initials}
        </AvatarFallback>
      </Avatar>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-sidebar-foreground truncate">
          {displayName}
        </p>
        {userEmail && (
          <p className="text-xs text-muted-foreground truncate">{userEmail}</p>
        )}
      </div>
    </div>
  );
};
