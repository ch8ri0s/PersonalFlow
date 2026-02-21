import React from 'react';
import { Activity } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { SidebarProps } from '../../types';
import { useTranslation, useUserProfile } from '../../hooks';
import { useDuplicateCount } from '../../hooks/domain/useDuplicateCount';
import { useActivityCenter } from '../../hooks/activity/useActivityCenter';
import { AboutModal } from '../AboutModal';
import {
  tid,
  buildNavItems,
  getNavSection,
  SidebarLogo,
  UserDropdownMenu,
  CollapsedNavItem,
  CollapsedUserTrigger,
} from './components';
import { useUIStore } from '../../stores/uiStore';

const FALLBACK_PREFIX = 'sidebar-collapsed';

export const CollapsedSidebar: React.FC<
  SidebarProps & { 'data-testid'?: string }
> = ({ currentPath, 'data-testid': testIdPrefix }) => {
  const [isAboutModalOpen, setIsAboutModalOpen] = React.useState(false);
  const { tNavigation, tSidebar, t } = useTranslation();
  const { count: duplicateCount } = useDuplicateCount();
  const { activeCount } = useActivityCenter();
  const { profile } = useUserProfile();
  const navigate = useNavigate();
  const switchToGraph = useUIStore((s) => s.switchToGraph);
  const isDev = process.env.NODE_ENV === 'development';
  const navItems = buildNavItems(tNavigation, { duplicates: duplicateCount }, {
    onNetworkClick: () => switchToGraph(currentPath || '/contacts'),
  });

  return (
    <div
      className="w-16 bg-sidebar h-screen flex flex-col"
      data-testid={testIdPrefix || FALLBACK_PREFIX}
    >
      <div
        data-testid={tid(testIdPrefix, 'header', FALLBACK_PREFIX)}
        className="h-[52px] flex items-center justify-center"
      >
        <SidebarLogo
          isDev={isDev}
          testIdPrefix={testIdPrefix}
          fallbackPrefix={FALLBACK_PREFIX}
        />
      </div>

      <nav
        data-testid={tid(testIdPrefix, 'nav', FALLBACK_PREFIX)}
        className="flex-1 py-2"
      >
        {/* Views */}
        {getNavSection(navItems, 'views').map((item) => (
          <CollapsedNavItem
            key={item.path}
            item={item}
            currentPath={currentPath}
            testIdPrefix={testIdPrefix}
            fallbackPrefix={FALLBACK_PREFIX}
            tNavigation={tNavigation}
          />
        ))}
        {/* Divider */}
        <div className="my-2 mx-3 border-t border-border" />
        {/* Smart Lists */}
        {getNavSection(navItems, 'smartLists').map((item) => (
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

      {/* Settings pinned at bottom */}
      <div className="py-1 border-t border-border">
        {getNavSection(navItems, 'bottom').map((item) => (
          <CollapsedNavItem
            key={item.path}
            item={item}
            currentPath={currentPath}
            testIdPrefix={testIdPrefix}
            fallbackPrefix={FALLBACK_PREFIX}
            tNavigation={tNavigation}
          />
        ))}
      </div>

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
          onNavigate={navigate}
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
