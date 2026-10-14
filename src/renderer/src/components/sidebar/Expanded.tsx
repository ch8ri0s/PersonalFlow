// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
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
  BrandLockup,
} from './components';
import { useUIStore } from '../../stores/uiStore';
import { OfflineIndicator } from '../OfflineIndicator';
import { ActivitySection } from '../activity/ActivitySection';

const FALLBACK_PREFIX = 'sidebar-expanded';

export const ExpandedSidebar: React.FC<
  SidebarProps & { 'data-testid'?: string }
> = ({
  collapsed: _collapsed,
  onCollapse: _onCollapse,
  currentPath,
  activeNavRoute,
  'data-testid': testIdPrefix,
}) => {
  const { tNavigation, tSidebar } = useTranslation();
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
  const navItems = buildNavItems(
    tNavigation,
    { duplicates: duplicateCount },
    {
      onNetworkClick: () => switchToGraph(currentPath || '/contacts'),
    }
  );

  return (
    <div
      className="w-64 bg-sidebar h-full flex flex-col overflow-hidden rounded-b-2xl"
      data-testid={testIdPrefix || FALLBACK_PREFIX}
    >
      <BrandLockup />
      <nav
        data-testid={tid(testIdPrefix, 'nav', FALLBACK_PREFIX)}
        className="flex-1 pt-2 px-2 overflow-y-auto"
      >
        {/* Views section */}
        <div className="px-1 pt-2 pb-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-2">
            {tSidebar('sectionViews')}
          </span>
        </div>
        {getNavSection(navItems, 'views').map((item) => (
          <ExpandedNavItem
            key={item.path}
            item={item}
            activeNavRoute={activeNavRoute}
            testIdPrefix={testIdPrefix}
            fallbackPrefix={FALLBACK_PREFIX}
            tNavigation={tNavigation}
          />
        ))}

        {/* Smart Lists section */}
        <div className="px-1 pt-4 pb-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-2">
            {tSidebar('sectionSmartLists')}
          </span>
        </div>
        {getNavSection(navItems, 'smartLists').map((item) =>
          item.path === '/bookmarks' ? null : (
            <ExpandedNavItem
              key={item.path}
              item={item}
              activeNavRoute={activeNavRoute}
              testIdPrefix={testIdPrefix}
              fallbackPrefix={FALLBACK_PREFIX}
              tNavigation={tNavigation}
            />
          )
        )}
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
            activeNavRoute={activeNavRoute}
            testIdPrefix={testIdPrefix}
            fallbackPrefix={FALLBACK_PREFIX}
            tNavigation={tNavigation}
          />
        ))}
      </div>
    </div>
  );
};
