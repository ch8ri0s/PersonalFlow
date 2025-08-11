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
              'px-3 py-2 rounded-md text-sm font-medium transition-colors',
              isActive
                ? 'bg-brand-50 text-gray-900 dark:bg-brand-900/30 dark:text-gray-100'
                : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800',
            ].join(' ')}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
};

export default ContactDetailTabs;
