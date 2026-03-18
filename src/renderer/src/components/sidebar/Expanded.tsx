// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { ChevronLeft } from 'lucide-react';
import logoColor from '../../assets/logo-color.png';
import { useNavigate } from 'react-router-dom';
import { SidebarProps } from '../../types';
import { useTranslation } from '../../hooks';
import { useDuplicateCount } from '../../hooks/domain/useDuplicateCount';
import { useActivityCenter } from '../../hooks/activity/useActivityCenter';
import {
  tid,
  buildNavItems,
  getNavSection,
  ExpandedNavItem,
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
      <img
        src={logoColor}
        alt="PersonalFLOW"
        className="h-7"
        data-testid={tid(testIdPrefix, 'logo', FALLBACK_PREFIX)}
      />
      {isDev && (
        <span
          data-testid={tid(testIdPrefix, 'dev-badge', FALLBACK_PREFIX)}
          className="text-orange-500 text-xs font-bold"
        >
          (Dev)
        </span>
      )}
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
  const { tNavigation, tSidebar, tAccessibility } = useTranslation();
  const { count: duplicateCount } = useDuplicateCount();
  const {
    activities,
    activeCount,
    cancelActivity,
    retryActivity,
    dismissActivity,
    getStageTimestamps,
  } = useActivityCenter();
  const navigate = useNavigate();
  const switchToGraph = useUIStore((s) => s.switchToGraph);
  const isDev = process.env.NODE_ENV === 'development';
  const navItems = buildNavItems(
    tNavigation,
    { duplicates: duplicateCount },
    {
      onNetworkClick: () => switchToGraph(currentPath || '/contacts'),
    }
  );

  return (
    <div
      className="w-64 h-full flex flex-col"
      style={{ background: 'var(--gradient-sidebar, var(--sidebar))' }}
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

      <ActivitySection
        activities={activities}
        activeCount={activeCount}
        onCancel={cancelActivity}
        onRetry={retryActivity}
        onDismiss={dismissActivity}
        onNavigate={navigate}
        getStageTimestamps={getStageTimestamps}
      />

      {/* Settings pinned at bottom */}
      <div
        data-testid={tid(testIdPrefix, 'footer', FALLBACK_PREFIX)}
        className="border-t border-border px-2 py-2 space-y-1"
      >
        <OfflineIndicator />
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
    </div>
  );
};
