// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Link } from 'react-router-dom';
import { Info, User, LogOut } from 'lucide-react';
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
import { tid, isNavItemActive, type NavItem } from './navShared';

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
  /** The shell's `activeNavRoute`; the item is current iff it matches. */
  activeNavRoute: string | null;
  testIdPrefix?: string;
  fallbackPrefix: string;
  tNavigation: (key: string, options?: { count: number }) => string;
}

export const CollapsedNavItem: React.FC<NavItemBaseProps> = ({
  item,
  activeNavRoute,
  testIdPrefix,
  fallbackPrefix,
  tNavigation,
}) => {
  const isActive = isNavItemActive(item.path, activeNavRoute);
  const ariaCurrent = isActive ? ('page' as const) : undefined;
  const sharedClassName = `h-10 w-10 rounded-md flex items-center justify-center transition-colors relative ${
    isActive
      ? 'bg-[var(--action-primary)] text-[var(--action-primary-foreground)]'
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
          aria-current={ariaCurrent}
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
          aria-current={ariaCurrent}
        >
          {content}
        </Link>
      )}
    </div>
  );
};

export const ExpandedNavItem: React.FC<NavItemBaseProps> = ({
  item,
  activeNavRoute,
  testIdPrefix,
  fallbackPrefix,
  tNavigation,
}) => {
  const isActive = isNavItemActive(item.path, activeNavRoute);
  const ariaCurrent = isActive ? ('page' as const) : undefined;
  const sharedClassName = `relative h-9 mb-0.5 px-3 rounded-md flex items-center gap-2.5 transition-colors ${
    isActive
      ? 'bg-[var(--action-primary)] text-[var(--action-primary-foreground)]'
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
        aria-current={ariaCurrent}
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
      aria-current={ariaCurrent}
    >
      {content}
    </Link>
  );
};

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
        <AvatarFallback className="bg-action-accent text-action-primary">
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
        <AvatarFallback className="bg-action-accent text-action-primary">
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
        <AvatarFallback className="bg-action-accent text-action-primary">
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
