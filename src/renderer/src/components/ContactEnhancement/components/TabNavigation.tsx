// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Search, Globe } from 'lucide-react';

interface TabNavigationProps {
  activeTab: string;
  onTabChange: (tab: any) => void;
  profileCandidatesCount: number;
  enhancementResultsCount: number;
  relationshipsCount: number;
  dataTestId?: string;
}

export const TabNavigation: React.FC<TabNavigationProps> = ({
  activeTab,
  onTabChange,
  profileCandidatesCount,
  enhancementResultsCount,
  relationshipsCount,
  dataTestId,
}) => {
  const getTabClass = (tab: string) =>
    `enhancement-sidebar__tab${activeTab === tab ? ' active' : ''} ${activeTab === tab ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300' : 'hover:bg-blue-50 dark:hover:bg-blue-900/20'}`;

  return (
    <div
      data-testid={
        dataTestId ? `${dataTestId}-tabs` : 'enhanced-enhancement-sidebar-tabs'
      }
      className="enhancement-sidebar__tabs"
    >
      <button
        data-testid={
          dataTestId
            ? `${dataTestId}-tab-search`
            : 'enhanced-enhancement-sidebar-tab-search'
        }
        className={getTabClass('search')}
        onClick={() => onTabChange('search')}
      >
        <Search className="w-4 h-4 mr-1" />
        LinkedIn Search
        {profileCandidatesCount > 0 && (
          <span className="badge bg-blue-100 text-blue-600 dark:bg-blue-900 dark:text-blue-300">
            {profileCandidatesCount}
          </span>
        )}
      </button>
      <button
        data-testid={
          dataTestId
            ? `${dataTestId}-tab-browser`
            : 'enhanced-enhancement-sidebar-tab-browser'
        }
        className={getTabClass('browser')}
        onClick={() => onTabChange('browser')}
      >
        <Globe className="w-4 h-4 mr-1" />
        Browser
      </button>
      <button
        data-testid={
          dataTestId
            ? `${dataTestId}-tab-suggested`
            : 'enhanced-enhancement-sidebar-tab-suggested'
        }
        className={getTabClass('suggested')}
        onClick={() => onTabChange('suggested')}
      >
        Suggested Updates
        {enhancementResultsCount > 0 && (
          <span className="badge bg-blue-100 text-blue-600 dark:bg-blue-900 dark:text-blue-300">
            {enhancementResultsCount}
          </span>
        )}
      </button>
      <button
        data-testid={
          dataTestId
            ? `${dataTestId}-tab-relationships`
            : 'enhanced-enhancement-sidebar-tab-relationships'
        }
        className={getTabClass('relationships')}
        onClick={() => onTabChange('relationships')}
      >
        Relationships
        {relationshipsCount > 0 && (
          <span className="badge bg-blue-100 text-blue-600 dark:bg-blue-900 dark:text-blue-300">
            {relationshipsCount}
          </span>
        )}
      </button>
      <button
        data-testid={
          dataTestId
            ? `${dataTestId}-tab-raw`
            : 'enhanced-enhancement-sidebar-tab-raw'
        }
        className={getTabClass('raw')}
        onClick={() => onTabChange('raw')}
      >
        AI Output
      </button>
    </div>
  );
};
