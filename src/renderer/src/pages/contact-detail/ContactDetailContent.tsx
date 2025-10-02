/**
 * ContactDetailContent - Main content area for contact details
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import PageHeader from '../../components/molecules/PageHeader';
import { ContactDetailHeader } from '../../components/ContactDetail/ContactDetailHeader';
import { ContactDetailTabs } from '../../components/ContactDetail/ContactDetailTabs';
import { ContactDetailsTab } from '../../components/ContactDetail/ContactDetailsTab';
import { ContactNotesTab } from '../../components/ContactDetail/ContactNotesTab';
import { ContactEnhancementTab } from '../../components/ContactDetail/ContactEnhancementTab';
import { ContactDetailsSidebar } from '../../components/SidePanel';
import EnhancedEnhancementSidebar from '../../components/ContactEnhancement/EnhancedEnhancementSidebar';
import type { Contact, Note } from '../../types/contacts';
import type { TabType } from './useContactDetailLogic';

interface ContactDetailContentProps {
  contact: Contact;
  currentContactIndex: number;
  allContacts: Contact[];
  activeTab: TabType;
  notes: Note[];
  loadingEnhancement: boolean;
  hasNavigationControls: boolean;
  detailsSidebarOpen: boolean;
  isLinkedInModalOpen: boolean;
  setActiveTab: (tab: TabType) => void;
  setIsEditModalOpen: (open: boolean) => void;
  setIsLinkedInModalOpen: (open: boolean) => void;
  handleNavigateContact: (direction: 'prev' | 'next') => void;
  handleEnhancement: () => Promise<void>;
  openDeleteModal: () => void;
  refetchContact: () => void;
}

export const ContactDetailContent: React.FC<ContactDetailContentProps> = ({
  contact,
  currentContactIndex,
  allContacts,
  activeTab,
  notes,
  loadingEnhancement,
  hasNavigationControls,
  detailsSidebarOpen,
  isLinkedInModalOpen,
  setActiveTab,
  setIsEditModalOpen,
  setIsLinkedInModalOpen,
  handleNavigateContact,
  handleEnhancement,
  openDeleteModal,
  refetchContact,
}) => (
  <>
    <div className="flex-1 flex flex-col">
      <PageHeader
        title="Contact Details"
        children={
          <div className="flex items-center gap-4">
            <Link
              to="/contacts"
              className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Contacts
            </Link>
          </div>
        }
      />

      <div className="flex-1 overflow-y-auto px-6 pb-6">
        <ContactDetailHeader
          contact={contact}
          currentContactIndex={currentContactIndex}
          totalContacts={allContacts.length}
          onNavigateContact={handleNavigateContact}
          isNavigationDisabled={!hasNavigationControls}
        />

        <ContactDetailTabs activeTab={activeTab} onTabChange={setActiveTab} />

        <div className="mt-6">
          {activeTab === 'details' && (
            <ContactDetailsTab
              contact={contact}
              onEdit={() => setIsEditModalOpen(true)}
              onDelete={openDeleteModal}
              onEnhance={handleEnhancement}
              loadingEnhancement={loadingEnhancement}
            />
          )}
          {activeTab === 'notes' && (
            <ContactNotesTab
              contact={contact}
              notes={notes}
              onNotesUpdate={async () => {
                await refetchContact();
              }}
            />
          )}
          {activeTab === 'enrichment' && (
            <ContactEnhancementTab
              contact={contact}
              onContactUpdate={async () => {
                await refetchContact();
              }}
            />
          )}
        </div>
      </div>
    </div>

    {detailsSidebarOpen && (
      <ContactDetailsSidebar
        contact={contact}
        open={detailsSidebarOpen}
        onClose={() => {}}
      />
    )}
    {isLinkedInModalOpen && (
      <EnhancedEnhancementSidebar
        open={isLinkedInModalOpen}
        contact={contact}
        onClose={() => setIsLinkedInModalOpen(false)}
        onAccept={async () => {
          await refetchContact();
          setIsLinkedInModalOpen(false);
        }}
        onReject={() => setIsLinkedInModalOpen(false)}
      />
    )}
  </>
);
