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
  return (
    <div className="contact-tabs">
      <button
        className={`contact-tab ${activeTab === 'details' ? 'active' : ''}`}
        onClick={() => onTabChange('details')}
      >
        Details
      </button>
      <button
        className={`contact-tab ${activeTab === 'notes' ? 'active' : ''}`}
        onClick={() => onTabChange('notes')}
      >
        Notes
      </button>
      <button
        className={`contact-tab ${activeTab === 'enrichment' ? 'active' : ''}`}
        onClick={() => onTabChange('enrichment')}
      >
        Enrichment
      </button>
    </div>
  );
};

export default ContactDetailTabs;
