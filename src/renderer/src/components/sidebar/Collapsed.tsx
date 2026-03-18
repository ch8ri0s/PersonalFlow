// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import symbolSvg from '../../assets/symbol.svg';
import { Activity } from 'lucide-react';
import { SidebarProps } from '../../types';
import { useTranslation } from '../../hooks';
import { useDuplicateCount } from '../../hooks/domain/useDuplicateCount';
import { useActivityCenter } from '../../hooks/activity/useActivityCenter';
import {
  tid,
  buildNavItems,
  getNavSection,
  CollapsedNavItem,
} from './components';
import { useUIStore } from '../../stores/uiStore';

const FALLBACK_PREFIX = 'sidebar-collapsed';

export const CollapsedSidebar: React.FC<
  SidebarProps & { 'data-testid'?: string }
> = ({ currentPath, 'data-testid': testIdPrefix }) => {
  const { tNavigation, t } = useTranslation();
  const { count: duplicateCount } = useDuplicateCount();
  const { activeCount } = useActivityCenter();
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
      className="w-16 bg-sidebar h-full flex flex-col overflow-hidden rounded-xl"
      data-testid={testIdPrefix || FALLBACK_PREFIX}
    >
      {/* Brand mark */}
      <div
        className="w-[34px] h-[34px] rounded-[9px] bg-gradient-to-br from-[#F2994A] to-[#e07740] flex items-center justify-center mx-auto mt-3 mb-2 flex-shrink-0 shadow-[0_2px_8px_rgba(242,153,74,0.35)]"
        aria-label="PersonalFLOW"
        role="img"
      >
        <img
          src={symbolSvg}
          alt=""
          className="w-[22px] h-[22px]"
          style={{ filter: 'brightness(0) invert(1)' }}
        />
      </div>
      <nav
        data-testid={tid(testIdPrefix, 'nav', FALLBACK_PREFIX)}
        className="flex-1 pt-2"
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
        {getNavSection(navItems, 'smartLists').map((item) =>
          item.path === '/bookmarks' ? null : (
            <CollapsedNavItem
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

      {/* Activity indicator above settings */}
      {activeCount > 0 && (
        <div
          className="flex justify-center py-2"
          title={t('activity.activeWorkflows', { count: activeCount })}
        >
          <div className="relative p-2">
            <Activity
              size={18}
              className="text-muted-foreground"
              aria-hidden="true"
            />
            <span
              className="absolute top-1 right-1 h-2 w-2 rounded-full bg-info-600"
              aria-label={t('activity.activeWorkflows', { count: activeCount })}
            />
          </div>
        </div>
      )}

      {/* Settings pinned at bottom */}
      <div
        data-testid={tid(testIdPrefix, 'footer', FALLBACK_PREFIX)}
        className="py-1 border-t border-border"
      >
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
    </div>
  );
};
