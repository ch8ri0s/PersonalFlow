// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, Tabs, TabsContent, TabsList, TabsTrigger } from '../../ui';
import { CompanyInfoTab } from './tabs/CompanyInfoTab';
import { CompanyContactsTab } from './tabs/CompanyContactsTab';
import { CompanyNotesTab } from './tabs/CompanyNotesTab';
import { RecordTasksTab } from '../tasks/RecordTasksTab';
import { IntroPathCard } from '../ContactDetail/introPaths/IntroPathCard';
import type { NoteData } from './AddNoteDialog';
import type { Company } from '../../types/domain/company';
import type { Note } from '../../types/entities';
import type { ContactWithEmployment } from '../../hooks/domain/useCompanyDetail';
import { cn } from '../../utils/cn';

const TabCountBadge: React.FC<{ count: number; isActive: boolean }> = ({
  count,
  isActive,
}) => (
  <Badge
    variant="outline"
    className={cn(
      'ml-2 min-w-[1.5rem] px-1.5 py-0.5 text-xs font-semibold bg-transparent border-0',
      isActive ? 'text-action-primary-foreground' : 'text-muted-foreground'
    )}
  >
    {count}
  </Badge>
);

interface CompanyDetailTabsProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  company: Company;
  setCompany: React.Dispatch<React.SetStateAction<Company | null>>;
  contacts: ContactWithEmployment[];
  currentContacts: ContactWithEmployment[];
  formerContacts: ContactWithEmployment[];
  totalCurrent: number;
  totalFormer: number;
  notes: Note[];
  isLoadingNotes: boolean;
  onAddContact: () => void;
  onContactClick: (contactId: string) => void;
  onAddNote: () => void;
  onEditNote: (note: NoteData) => void;
  onNoteDeleted: () => void;
}

export const CompanyDetailTabs: React.FC<CompanyDetailTabsProps> = ({
  activeTab,
  setActiveTab,
  company,
  setCompany,
  contacts,
  currentContacts,
  formerContacts,
  totalCurrent,
  totalFormer,
  notes,
  isLoadingNotes,
  onAddContact,
  onContactClick,
  onAddNote,
  onEditNote,
  onNoteDeleted,
}) => {
  const { t } = useTranslation();

  return (
    <div
      className="flex-1 overflow-auto p-6"
      data-testid="company-detail-content"
    >
      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}
        data-testid="company-detail-tabs"
      >
        <TabsList
          className="grid w-full grid-cols-4 mb-6"
          data-testid="company-tabs-list"
        >
          <TabsTrigger
            value="information"
            data-testid="company-tab-information"
          >
            {t('companies.information')}
          </TabsTrigger>
          <TabsTrigger value="contacts" data-testid="company-tab-contacts">
            {t('companies.contactsTab')}
            <TabCountBadge
              count={contacts.length}
              isActive={activeTab === 'contacts'}
            />
          </TabsTrigger>
          <TabsTrigger value="notes" data-testid="company-tab-notes">
            {t('companies.notesTab')}
            <TabCountBadge
              count={notes.length}
              isActive={activeTab === 'notes'}
            />
          </TabsTrigger>
          <TabsTrigger value="tasks" data-testid="company-tab-tasks">
            {t('tasks.tab.label')}
          </TabsTrigger>
        </TabsList>

        <TabsContent
          value="information"
          className="space-y-6"
          data-testid="company-information-tab"
        >
          <CompanyInfoTab company={company} setCompany={setCompany} />
        </TabsContent>

        <TabsContent
          value="contacts"
          className="space-y-6"
          data-testid="company-contacts-tab"
        >
          {/* "How can I reach someone at {org}?" (Story 95.5) — keyed per company */}
          <IntroPathCard
            key={company.id}
            target={{ kind: 'company', id: company.id, name: company.name }}
          />
          <CompanyContactsTab
            contacts={contacts}
            currentContacts={currentContacts}
            formerContacts={formerContacts}
            totalCurrent={totalCurrent}
            totalFormer={totalFormer}
            onAddContact={onAddContact}
            onContactClick={onContactClick}
          />
        </TabsContent>

        <TabsContent value="notes" data-testid="company-notes-tab">
          <CompanyNotesTab
            notes={notes}
            isLoadingNotes={isLoadingNotes}
            onAddNote={onAddNote}
            onEditNote={onEditNote}
            onNoteDeleted={onNoteDeleted}
          />
        </TabsContent>
        <TabsContent value="tasks" data-testid="company-tasks-tab">
          <RecordTasksTab recordId={company.id} />
        </TabsContent>
      </Tabs>
    </div>
  );
};
