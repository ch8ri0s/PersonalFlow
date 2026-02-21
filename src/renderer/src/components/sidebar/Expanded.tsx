import React from 'react';
import { ChevronLeft } from 'lucide-react';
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
  ExpandedNavItem,
  ExpandedUserTrigger,
} from './components';
import { useUIStore } from '../../stores/uiStore';
import { OfflineIndicator } from '../OfflineIndicator';
import { ActivitySection } from '../activity/ActivitySection';

const FALLBACK_PREFIX = 'sidebar-expanded';

interface HeaderProps {
  isDev: boolean;
  testIdPrefix?: string;
  onCollapse?: () => void;
}

interface HeaderPropsWithTranslation extends HeaderProps {
  tAccessibility: (key: string) => string;
}

const SidebarHeader: React.FC<HeaderPropsWithTranslation> = ({
  isDev,
  testIdPrefix,
  onCollapse,
  tAccessibility,
}) => (
  <div
    data-testid={tid(testIdPrefix, 'header', FALLBACK_PREFIX)}
    className="h-[52px] px-4 flex items-center justify-between"
  >
    <div
      data-testid={tid(testIdPrefix, 'branding', FALLBACK_PREFIX)}
      className="flex items-center gap-2"
    >
      <SidebarLogo
        isDev={isDev}
        testIdPrefix={testIdPrefix}
        fallbackPrefix={FALLBACK_PREFIX}
      />
      <span className="text-[15px] font-medium text-sidebar-foreground">
        PersonalFlow
        {isDev && <span className="text-orange-500 text-xs ml-1">(Dev)</span>}
      </span>
    </div>
    <button
      data-testid={tid(testIdPrefix, 'collapse-button', FALLBACK_PREFIX)}
      onClick={onCollapse}
      className="text-muted-foreground hover:text-foreground p-1 rounded-md hover:bg-sidebar-accent transition-colors"
      aria-label={tAccessibility('collapseSidebar')}
    >
      <ChevronLeft size={18} />
    </button>
  </div>
);

export const ExpandedSidebar: React.FC<
  SidebarProps & { 'data-testid'?: string }
> = ({
  collapsed: _collapsed,
  currentPath,
  onCollapse,
  'data-testid': testIdPrefix,
}) => {
  const [isAboutModalOpen, setIsAboutModalOpen] = React.useState(false);
  const { tNavigation, tSidebar, tAccessibility } = useTranslation();
  const { count: duplicateCount } = useDuplicateCount();
  const { activities, activeCount, cancelActivity, retryActivity, dismissActivity, getStageTimestamps } = useActivityCenter();
  const { profile } = useUserProfile();
  const navigate = useNavigate();
  const switchToGraph = useUIStore((s) => s.switchToGraph);
  const isDev = process.env.NODE_ENV === 'development';
  const navItems = buildNavItems(tNavigation, { duplicates: duplicateCount }, {
    onNetworkClick: () => switchToGraph(currentPath || '/contacts'),
  });

  return (
    <div
      className="w-64 bg-sidebar h-screen flex flex-col"
      data-testid={testIdPrefix || FALLBACK_PREFIX}
    >
      <SidebarHeader
        isDev={isDev}
        testIdPrefix={testIdPrefix}
        onCollapse={onCollapse}
        tAccessibility={tAccessibility}
      />

      <nav
        data-testid={tid(testIdPrefix, 'nav', FALLBACK_PREFIX)}
        className="flex-1 py-2 px-2 overflow-y-auto"
      >
        {/* Views section */}
        <div className="px-1 pt-2 pb-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70 px-2">
            {tSidebar('sectionViews')}
          </span>
        </div>
        {getNavSection(navItems, 'views').map((item) => (
          <ExpandedNavItem
            key={item.path}
            item={item}
            currentPath={currentPath}
            testIdPrefix={testIdPrefix}
            fallbackPrefix={FALLBACK_PREFIX}
            tNavigation={tNavigation}
          />
        ))}

        {/* Smart Lists section */}
        <div className="px-1 pt-4 pb-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70 px-2">
            {tSidebar('sectionSmartLists')}
          </span>
        </div>
        {getNavSection(navItems, 'smartLists').map((item) => (
          <ExpandedNavItem
            key={item.path}
            item={item}
            currentPath={currentPath}
            testIdPrefix={testIdPrefix}
            fallbackPrefix={FALLBACK_PREFIX}
            tNavigation={tNavigation}
          />
        ))}
      </nav>

      {/* Settings pinned at bottom, above footer */}
      <div className="px-2 py-1 border-t border-border">
        {getNavSection(navItems, 'bottom').map((item) => (
          <ExpandedNavItem
            key={item.path}
            item={item}
            currentPath={currentPath}
            testIdPrefix={testIdPrefix}
            fallbackPrefix={FALLBACK_PREFIX}
            tNavigation={tNavigation}
          />
        ))}
      </div>

      <ActivitySection
        activities={activities}
        activeCount={activeCount}
        onCancel={cancelActivity}
        onRetry={retryActivity}
        onDismiss={dismissActivity}
        onNavigate={navigate}
        getStageTimestamps={getStageTimestamps}
      />

      <div
        data-testid={tid(testIdPrefix, 'footer', FALLBACK_PREFIX)}
        className="border-t border-border p-4 space-y-2"
      >
        <OfflineIndicator />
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
            <ExpandedUserTrigger
              testIdPrefix={testIdPrefix}
              fallbackPrefix={FALLBACK_PREFIX}
              userName={profile.name}
              userEmail={profile.email}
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
