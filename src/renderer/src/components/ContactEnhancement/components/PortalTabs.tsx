// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

type TabType = 'suggested' | 'relationships' | 'raw';

interface PortalTabsProps {
  activeTab: TabType;
  onTabChange: (tab: TabType) => void;
  colors: Record<string, string>;
  'data-testid'?: string;
}

export const PortalTabs: React.FC<PortalTabsProps> = ({
  activeTab,
  onTabChange,
  colors,
  'data-testid': dataTestId,
}) => {
  const tabs: Array<{ id: TabType; label: string }> = [
    { id: 'suggested', label: 'Suggested Changes' },
    { id: 'relationships', label: 'Relationships' },
    { id: 'raw', label: 'Raw Output' },
  ];

  return (
    <div
      data-testid={dataTestId}
      style={{
        display: 'flex',
        borderBottom: `1px solid ${colors.border}`,
      }}
    >
      {tabs.map((tab) => (
        <button
          key={tab.id}
          data-testid={dataTestId ? `${dataTestId}-tab-${tab.id}` : undefined}
          onClick={() => onTabChange(tab.id)}
          style={{
            flex: 1,
            padding: '12px 16px',
            border: 'none',
            background: 'transparent',
            cursor: 'pointer',
            fontSize: '14px',
            fontWeight: activeTab === tab.id ? 600 : 400,
            color:
              activeTab === tab.id ? colors.primary : colors.mutedForeground,
            borderBottom:
              activeTab === tab.id
                ? `2px solid ${colors.primary}`
                : '2px solid transparent',
            transition: 'all 0.2s ease',
          }}
          onMouseOver={(e) => {
            if (activeTab !== tab.id) {
              e.currentTarget.style.color = colors.foreground;
            }
          }}
          onMouseOut={(e) => {
            if (activeTab !== tab.id) {
              e.currentTarget.style.color = colors.mutedForeground;
            }
          }}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
};
