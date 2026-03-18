// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import symbolSvg from '../../assets/symbol.svg';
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

export const ExpandedSidebar: React.FC<
  SidebarProps & { 'data-testid'?: string }
> = ({
  collapsed: _collapsed,
  onCollapse: _onCollapse,
  currentPath,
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
      className="w-64 h-full flex flex-col overflow-hidden rounded-xl"
      style={{ background: 'var(--gradient-sidebar, var(--sidebar))' }}
      data-testid={testIdPrefix || FALLBACK_PREFIX}
    >
      {/* Brand lockup */}
      <div className="flex items-center px-3 py-3 border-b border-border/30 mb-1.5 flex-shrink-0">
        <div
          className="w-[22px] h-[22px] rounded-[6px] bg-gradient-to-br from-[#F2994A] to-[#e07740] flex items-center justify-center flex-shrink-0 shadow-[0_1px_6px_rgba(242,153,74,0.35)]"
          aria-hidden="true"
        >
          <img
            src={symbolSvg}
            alt=""
            className="w-[14px] h-[14px]"
            style={{ filter: 'brightness(0) invert(1)' }}
          />
        </div>
        <div
          className="ml-2 flex flex-col leading-none"
          aria-label="PersonalFLOW"
        >
          <span className="text-[0.68rem] font-normal text-foreground/50">
            Personal
          </span>
          <span className="text-[0.95rem] font-extrabold text-[#F2994A] tracking-widest leading-tight">
            FLOW
          </span>
        </div>
      </div>
      <nav
        data-testid={tid(testIdPrefix, 'nav', FALLBACK_PREFIX)}
        className="flex-1 pt-2 px-2 overflow-y-auto"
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
        {getNavSection(navItems, 'smartLists').map((item) =>
          item.path === '/bookmarks' ? null : (
            <ExpandedNavItem
              key={item.path}
              item={item}
              currentPath={currentPath}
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
