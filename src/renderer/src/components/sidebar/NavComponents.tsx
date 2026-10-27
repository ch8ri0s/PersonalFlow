// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Link } from 'react-router-dom';
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '../../ui';
import { getInitials } from '../../utils/getInitials';
import { tid, isNavItemActive, navLinkTestId, type NavItem } from './navShared';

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
      <Link
        to={item.path}
        data-testid={navLinkTestId(item.path)}
        className={sharedClassName}
        aria-current={ariaCurrent}
      >
        {/* legacy test id — remove in Epic 88 */}
        <span
          hidden
          inert
          data-testid={tid(
            testIdPrefix,
            `nav-link-${item.path.slice(1)}`,
            fallbackPrefix
          )}
        />
        {content}
      </Link>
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
  return (
    <Link
      key={item.path}
      to={item.path}
      data-testid={navLinkTestId(item.path)}
      className={sharedClassName}
      aria-current={ariaCurrent}
    >
      {/* legacy test id — remove in Epic 88 */}
      <span
        hidden
        inert
        data-testid={tid(
          testIdPrefix,
          `nav-link-${item.path.slice(1)}`,
          fallbackPrefix
        )}
      />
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
