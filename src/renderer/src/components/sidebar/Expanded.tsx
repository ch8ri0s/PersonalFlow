import React from 'react';
import {
  ChevronLeft,
  LayoutDashboard,
  Users,
  Building2,
  BarChart4,
  Settings,
  Copy,
  Lightbulb,
  Bookmark,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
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
  ExpandedNavItem,
  ExpandedUserTrigger,
} from './components';
import { OfflineIndicator } from '../OfflineIndicator';
import { ActivitySection } from '../activity/ActivitySection';

const FALLBACK_PREFIX = 'sidebar-expanded';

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
    className="h-16 px-4 flex items-center justify-between"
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
  const isDev = process.env.NODE_ENV === 'development';
  const navItems = buildNavItems(tNavigation, { duplicates: duplicateCount });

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
        className="flex-1 py-4 px-2"
      >
        {navItems.map((item) => (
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
