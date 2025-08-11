/**
 * Contact Detail Tabs Component
 * Manages tab navigation and state
 */

import React from 'react';

export type TabType = 'details' | 'notes' | 'enrichment';

interface ContactDetailTabsProps {
  activeTab: TabType;
  onTabChange: (tab: TabType) => void;
}

export const ContactDetailTabs: React.FC<ContactDetailTabsProps> = ({
  activeTab,
  onTabChange,
}) => {
  const tabs: { key: TabType; label: string }[] = [
    { key: 'details', label: 'Details' },
    { key: 'notes', label: 'Notes' },
    { key: 'enrichment', label: 'Enrichment' },
  ];

  return (
    <div className="flex items-center gap-1 mb-3">
      {tabs.map((t) => {
        const isActive = activeTab === t.key;
        return (
          <button
            key={t.key}
            onClick={() => onTabChange(t.key)}
            className={[
              'relative px-3 py-2 rounded-md text-xs font-medium transition-colors',
              isActive
                ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                : 'text-gray-600 dark:text-gray-300 hover:bg-blue-50 dark:hover:bg-blue-900/20',
            ].join(' ')}
          >
            <span className="relative">
              {t.label}
              {isActive && (
                <span className="absolute -bottom-2 left-0 right-0 h-0.5 bg-blue-600 dark:bg-blue-400" />
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
};

export default ContactDetailTabs;
