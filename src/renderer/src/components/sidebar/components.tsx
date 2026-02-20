 
import React from 'react';
import { Link } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Building2,
  BarChart4,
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

/** Helper to generate test IDs with prefix */
export const tid = (prefix: string | undefined, suffix: string, fallbackPrefix: string): string =>
  prefix ? `${prefix}-${suffix}` : `${fallbackPrefix}-${suffix}`;

export interface NavItem {
  path: string;
  label: string;
  icon: React.ReactNode;
  badge?: number;
}

/** Build navigation items with translated labels */
export function buildNavItems(
  tNavigation: (key: string) => string,
  badges?: { duplicates?: number },
): NavItem[] {
  return [
    {
      path: '/dashboard',
      label: tNavigation('dashboard'),
      icon: <LayoutDashboard size={18} />,
    },
    {
      path: '/contacts',
      label: tNavigation('contacts'),
      icon: <Users size={18} />,
    },
    {
      path: '/companies',
      label: tNavigation('companies'),
      icon: <Building2 size={18} />,
    },
    {
      path: '/duplicates',
      label: tNavigation('duplicates'),
      icon: <Copy size={18} />,
      badge: badges?.duplicates,
    },
    {
      path: '/suggestions',
      label: tNavigation('suggestions'),
      icon: <Lightbulb size={18} />,
    },
    {
      path: '/network',
      label: tNavigation('network'),
      icon: <BarChart4 size={18} />,
    },
    {
      path: '/bookmarks',
      label: tNavigation('bookmarks'),
      icon: <Bookmark size={18} />,
    },
    {
      path: '/settings',
      label: tNavigation('settings'),
      icon: <Settings size={18} />,
    },
  ];
}

interface SidebarLogoProps {
  isDev: boolean;
  testIdPrefix?: string;
  fallbackPrefix: string;
}

export const SidebarLogo: React.FC<SidebarLogoProps> = ({ isDev, testIdPrefix, fallbackPrefix }) => (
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

const UserMenuHeader: React.FC<UserMenuHeaderProps> = ({ testIdPrefix, fallbackPrefix, userName, userEmail, avatarPath }) => {
  const displayName = userName || 'User';
  const initials = getInitials(displayName);
  return (
    <div data-testid={tid(testIdPrefix, 'user-menu-header', fallbackPrefix)} className="flex items-center justify-start p-2">
      <Avatar className="h-8 w-8 mr-3">
        {avatarPath ? <AvatarImage src={avatarPath} alt={displayName} /> : null}
        <AvatarFallback className="bg-blue-accent text-blue-primary">{initials}</AvatarFallback>
      </Avatar>
      <div className="flex flex-col space-y-1">
        <p className="text-sm font-medium text-foreground">{displayName}</p>
        {userEmail && <p className="text-xs text-muted-foreground">{userEmail}</p>}
      </div>
    </div>
  );
};

interface UserMenuItemsProps {
  testIdPrefix?: string;
  fallbackPrefix: string;
  onAboutClick: () => void;
  tSidebar: (key: string) => string;
}

const UserMenuItems: React.FC<UserMenuItemsProps> = ({ testIdPrefix, fallbackPrefix, onAboutClick, tSidebar }) => (
  <>
    <DropdownMenuItem data-testid={tid(testIdPrefix, 'user-menu-about', fallbackPrefix)} onClick={onAboutClick}>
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
    <DropdownMenuContent data-testid={tid(testIdPrefix, 'user-menu', fallbackPrefix)} align="end" className="w-56">
      <UserMenuHeader
        testIdPrefix={testIdPrefix}
        fallbackPrefix={fallbackPrefix}
        userName={userName}
        userEmail={userEmail}
        avatarPath={avatarPath}
      />
      <DropdownMenuSeparator />
      <UserMenuItems testIdPrefix={testIdPrefix} fallbackPrefix={fallbackPrefix} onAboutClick={onAboutClick}
        onNavigate={onNavigate} tSidebar={tSidebar} />
    </DropdownMenuContent>
  </DropdownMenu>
);

interface CollapsedNavItemProps {
  item: NavItem;
  currentPath?: string;
  testIdPrefix?: string;
  fallbackPrefix: string;
  tNavigation: (key: string, options?: { count: number }) => string;
}

export const CollapsedNavItem: React.FC<CollapsedNavItemProps> = ({ item, currentPath, testIdPrefix, fallbackPrefix, tNavigation }) => (
  <div
    key={item.path}
    data-testid={tid(testIdPrefix, `nav-item-${item.path.slice(1)}`, fallbackPrefix)}
    className="mb-1 px-2"
  >
    <Link
      to={item.path}
      data-testid={tid(testIdPrefix, `nav-link-${item.path.slice(1)}`, fallbackPrefix)}
      className={`h-10 w-10 rounded-md flex items-center justify-center transition-colors relative ${
        currentPath?.startsWith(item.path)
          ? 'bg-blue-accent text-blue-primary'
          : 'text-sidebar-foreground hover:bg-sidebar-accent'
      }`}
    >
      {item.icon}
      {item.badge != null && item.badge > 0 && (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <span
                data-testid={tid(testIdPrefix, `nav-badge-${item.path.slice(1)}`, fallbackPrefix)}
                className="absolute -top-0.5 -right-0.5 inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full text-[10px] font-medium bg-destructive text-destructive-foreground"
                aria-label={tNavigation('badge.pending', { count: item.badge })}
              >
                {item.badge > 99 ? '99+' : item.badge}
              </span>
            </TooltipTrigger>
            <TooltipContent>
              <p>{tNavigation('badge.pendingDuplicates', { count: item.badge })}</p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}
    </Link>
  </div>
);

interface ExpandedNavItemProps {
  item: NavItem;
  currentPath?: string;
  testIdPrefix?: string;
  fallbackPrefix: string;
  tNavigation: (key: string, options?: { count: number }) => string;
}

export const ExpandedNavItem: React.FC<ExpandedNavItemProps> = ({ item, currentPath, testIdPrefix, fallbackPrefix, tNavigation }) => (
  <Link
    key={item.path}
    to={item.path}
    data-testid={tid(testIdPrefix, `nav-link-${item.path.slice(1)}`, fallbackPrefix)}
    className={`h-9 mb-1 px-3 rounded-md flex items-center gap-2.5 transition-colors ${
      currentPath?.startsWith(item.path)
        ? 'bg-blue-accent text-blue-primary'
        : 'text-sidebar-foreground hover:bg-sidebar-accent'
    }`}
  >
    <span>{item.icon}</span>
    <span className="text-sm font-medium flex-1">{item.label}</span>
    {item.badge != null && item.badge > 0 && (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              data-testid={tid(testIdPrefix, `nav-badge-${item.path.slice(1)}`, fallbackPrefix)}
              className="ml-auto inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-xs font-medium bg-destructive text-destructive-foreground"
              aria-label={tNavigation('badge.pending', { count: item.badge })}
            >
              {item.badge > 99 ? '99+' : item.badge}
            </span>
          </TooltipTrigger>
          <TooltipContent>
            <p>{tNavigation('badge.pendingDuplicates', { count: item.badge })}</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    )}
  </Link>
);

interface CollapsedUserTriggerProps {
  testIdPrefix?: string;
  fallbackPrefix: string;
  userName?: string;
  avatarPath?: string;
}

export const CollapsedUserTrigger: React.FC<CollapsedUserTriggerProps> = ({ testIdPrefix, fallbackPrefix, userName, avatarPath }) => {
  const initials = getInitials(userName || '');
  return (
    <button data-testid={tid(testIdPrefix, 'user-menu-trigger', fallbackPrefix)} className="cursor-pointer">
      <Avatar className="h-8 w-8">
        {avatarPath ? <AvatarImage src={avatarPath} alt={userName || 'User'} /> : null}
        <AvatarFallback className="bg-blue-accent text-blue-primary">{initials}</AvatarFallback>
      </Avatar>
    </button>
  );
};

interface ExpandedUserTriggerProps {
  testIdPrefix?: string;
  fallbackPrefix: string;
  userName?: string;
  userEmail?: string;
  avatarPath?: string;
}

export const ExpandedUserTrigger: React.FC<ExpandedUserTriggerProps> = ({ testIdPrefix, fallbackPrefix, userName, userEmail, avatarPath }) => {
  const displayName = userName || 'User';
  const initials = getInitials(displayName);
  return (
    <div
      data-testid={tid(testIdPrefix, 'user-menu-trigger', fallbackPrefix)}
      className="flex items-center gap-2 cursor-pointer hover:bg-sidebar-accent p-1 rounded-md transition-colors"
    >
      <Avatar className="h-8 w-8">
        {avatarPath ? <AvatarImage src={avatarPath} alt={displayName} /> : null}
        <AvatarFallback className="bg-blue-accent text-blue-primary">{initials}</AvatarFallback>
      </Avatar>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-sidebar-foreground truncate">{displayName}</p>
        {userEmail && <p className="text-xs text-muted-foreground truncate">{userEmail}</p>}
      </div>
    </div>
  );
};
