import React from 'react';
import {
  LayoutDashboard,
  Users,
  Building2,
  BarChart4,
  Settings,
  Copy,
  Lightbulb,
  Bookmark,
  Activity,
} from 'lucide-react';
import { SidebarProps } from '../../types';
import { useTranslation, useUserProfile } from '../../hooks';
import { useDuplicateCount } from '../../hooks/domain/useDuplicateCount';
import { useActivityCenter } from '../../hooks/activity/useActivityCenter';
import { AboutModal } from '../AboutModal';
import {
  tid,
  NavItem,
  SidebarLogo,
  UserDropdownMenu,
  CollapsedNavItem,
  CollapsedUserTrigger,
} from './components';

const FALLBACK_PREFIX = 'sidebar-collapsed';

/** Build navigation items with translated labels */
function buildNavItems(tNavigation: (key: string) => string, badges?: { duplicates?: number }): NavItem[] {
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

export const CollapsedSidebar: React.FC<
  SidebarProps & { 'data-testid'?: string }
> = ({ currentPath, 'data-testid': testIdPrefix }) => {
  const [isAboutModalOpen, setIsAboutModalOpen] = React.useState(false);
  const { tNavigation, tSidebar, t } = useTranslation();
  const { count: duplicateCount } = useDuplicateCount();
  const { activeCount } = useActivityCenter();
  const { profile } = useUserProfile();
  const isDev = process.env.NODE_ENV === 'development';
  const navItems = buildNavItems(tNavigation, { duplicates: duplicateCount });

  return (
    <div
      className="w-16 bg-sidebar h-screen flex flex-col"
      data-testid={testIdPrefix || FALLBACK_PREFIX}
    >
      <div
        data-testid={tid(testIdPrefix, 'header', FALLBACK_PREFIX)}
        className="h-16 flex items-center justify-center"
      >
        <SidebarLogo
          isDev={isDev}
          testIdPrefix={testIdPrefix}
          fallbackPrefix={FALLBACK_PREFIX}
        />
      </div>

      <nav
        data-testid={tid(testIdPrefix, 'nav', FALLBACK_PREFIX)}
        className="flex-1 py-4"
      >
        {navItems.map((item) => (
          <CollapsedNavItem
            key={item.path}
            item={item}
            currentPath={currentPath}
            testIdPrefix={testIdPrefix}
            fallbackPrefix={FALLBACK_PREFIX}
            tNavigation={tNavigation}
          />
        ))}
      </nav>

      {activeCount > 0 && (
        <div className="flex justify-center py-2" title={t('activity.activeWorkflows', { count: activeCount })}>
          <div className="relative p-2">
            <Activity size={18} className="text-muted-foreground" aria-hidden="true" />
            <span
              className="absolute top-1 right-1 h-2 w-2 rounded-full bg-blue-500"
              aria-label={t('activity.activeWorkflows', { count: activeCount })}
            />
          </div>
        </div>
      )}

      <div
        data-testid={tid(testIdPrefix, 'footer', FALLBACK_PREFIX)}
        className="p-4 flex justify-center"
      >
        <UserDropdownMenu
          testIdPrefix={testIdPrefix}
          fallbackPrefix={FALLBACK_PREFIX}
          onAboutClick={() => setIsAboutModalOpen(true)}
          tSidebar={tSidebar}
          userName={profile.name}
          userEmail={profile.email}
          avatarPath={profile.avatarPath}
          trigger={
            <CollapsedUserTrigger
              testIdPrefix={testIdPrefix}
              fallbackPrefix={FALLBACK_PREFIX}
              userName={profile.name}
              avatarPath={profile.avatarPath}
            />
          }
        />
      </div>

      <AboutModal
        open={isAboutModalOpen}
        onOpenChange={setIsAboutModalOpen}
        data-testid={tid(testIdPrefix, 'about-modal', FALLBACK_PREFIX)}
      />
    </div>
  );
};
