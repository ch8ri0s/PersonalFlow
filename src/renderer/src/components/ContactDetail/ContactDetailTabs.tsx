// SPDX-License-Identifier: EUPL-1.2
/**
 * Tab strip and tab panels for the contact detail page.
 *
 * Split out of `pages/ContactDetail.tsx` to keep that page under the 500-line
 * file limit enforced by `npm run check:components`. This is a presentational
 * split: all state still lives in the page and arrives as props.
 *
 * Sibling tab components are imported from their leaf modules rather than the
 * `components/ContactDetail` barrel, since this file sits inside that barrel's
 * directory and going through it would form an import cycle.
 */
import React from 'react';

import { Tabs, TabsContent, TabsList, TabsTrigger, Badge } from '../../ui';
import { cn } from '../../utils/cn';
import { logger } from '../../utils/logger';
import { ContactInfoTab } from './tabs/ContactInfoTab';
import { LinkedInTab } from './tabs/LinkedInTab';
import { ContactActivityTab } from './tabs/ContactActivityTab';
import { CompanyTab } from './CompanyTab';
import { EntityNotesTab } from '../Notes';
import { RecordTasksTab } from '../tasks/RecordTasksTab';
import {
  ProfileGapsPanel,
  type ProfileGapActions,
} from '../ContactIntelligence/ProfileGapsPanel';
import type { EmploymentData } from '../Employment';
import type { Contact } from '../../types/contacts';
import type { Company } from '../../types/entities';

type Translate = (key: string, options?: Record<string, unknown>) => string;

/**
 * Note shapes are derived from EntityNotesTab rather than redeclared: its
 * `Note` type is module-private, and deriving keeps this split from drifting
 * away from the component it forwards to.
 */
type NotesTabProps = React.ComponentProps<typeof EntityNotesTab>;

export interface ContactDetailTabsProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  contactId: string;
  contact: Contact;
  setContact: React.Dispatch<React.SetStateAction<Contact | null>>;
  displayName: string;
  company: Company | null;
  employment: EmploymentData | null;
  employmentHistory: EmploymentData[];
  onEdit: () => void;
  /** Re-fetches the contact detail payload; used after company/LinkedIn writes. */
  onRefresh: () => Promise<void>;
  notes: NotesTabProps['notes'];
  isLoadingNotes: boolean;
  isNoteDialogOpen: boolean;
  onOpenNoteDialog: () => void;
  onCloseNoteDialog: () => void;
  onNoteAdded: NotesTabProps['onNoteAdded'];
  onNoteDeleted: NotesTabProps['onNoteDeleted'];
  onEditNote: NotesTabProps['onEditNote'];
  /** Story 49.3: Profile Gaps panel callbacks, grouped to keep the prop count flat. */
  profileGapActions: ProfileGapActions;
  t: Translate;
}

export const ContactDetailTabs: React.FC<ContactDetailTabsProps> = ({
  activeTab,
  onTabChange,
  contactId,
  contact,
  setContact,
  displayName,
  company,
  employment,
  employmentHistory,
  onEdit,
  onRefresh,
  notes,
  isLoadingNotes,
  isNoteDialogOpen,
  onOpenNoteDialog,
  onCloseNoteDialog,
  onNoteAdded,
  onNoteDeleted,
  onEditNote,
  profileGapActions,
  t,
}) => (
  <Tabs
    value={activeTab}
    onValueChange={onTabChange}
    data-testid="contact-detail-tabs"
  >
    <TabsList
      className="grid w-full grid-cols-5 mb-6"
      data-testid="contact-tabs-list"
    >
      <TabsTrigger value="information" data-testid="contact-tab-information">
        {t('contacts.information')}
      </TabsTrigger>
      <TabsTrigger value="company" data-testid="contact-tab-company">
        {t('contacts.company')}
      </TabsTrigger>
      <TabsTrigger value="notes" data-testid="contact-tab-notes">
        {t('contacts.notes')}
        <Badge
          variant="outline"
          className={cn(
            'ml-2 min-w-[1.5rem] px-1.5 py-0.5 text-xs font-semibold bg-transparent border-0',
            activeTab === 'notes'
              ? 'text-action-primary-foreground'
              : 'text-muted-foreground'
          )}
        >
          {notes.length}
        </Badge>
      </TabsTrigger>
      <TabsTrigger value="activity" data-testid="contact-tab-activity">
        {t('contacts.activity.tabLabel')}
      </TabsTrigger>
      <TabsTrigger value="tasks" data-testid="contact-tab-tasks">
        {t('tasks.tab.label')}
      </TabsTrigger>
      <TabsTrigger value="linkedin" data-testid="contact-tab-linkedin">
        {t('linkedinTab.tabLabel')}
      </TabsTrigger>
    </TabsList>

    <TabsContent value="information">
      <ContactInfoTab
        contact={contact}
        setContact={setContact}
        contactId={contactId}
        onEdit={onEdit}
        onFieldSaved={profileGapActions.onActionCompleted}
      />
      <div className="mt-6">
        {/* Keyed so prev/next never paints the previous contact's gaps. */}
        <ProfileGapsPanel
          key={contactId}
          contactId={contactId}
          actions={profileGapActions}
        />
      </div>
    </TabsContent>

    <TabsContent value="company" data-testid="contact-company-tab">
      <CompanyTab
        contactId={contactId}
        contact={contact}
        company={company}
        employment={employment}
        employmentHistory={employmentHistory}
        onRefresh={onRefresh}
        onLinkCompany={profileGapActions.onLinkCompany}
        t={t}
      />
    </TabsContent>

    <TabsContent value="notes" data-testid="contact-notes-tab">
      <EntityNotesTab
        entityId={contactId}
        entityType="Contact"
        entityName={displayName}
        notes={notes}
        isLoadingNotes={isLoadingNotes}
        isAddNoteDialogOpen={isNoteDialogOpen}
        onOpenAddNoteDialog={onOpenNoteDialog}
        onCloseAddNoteDialog={onCloseNoteDialog}
        onNoteAdded={onNoteAdded}
        onNoteDeleted={onNoteDeleted}
        onEditNote={onEditNote}
        t={t}
        data-testid="contact-entity-notes"
      />
    </TabsContent>

    {/* Story 11-3: merged activity timeline; note rows expand from `notes`. */}
    <TabsContent value="activity" data-testid="contact-activity-tab">
      <ContactActivityTab
        contactId={contactId}
        isActive={activeTab === 'activity'}
        notes={notes}
      />
    </TabsContent>

    <TabsContent value="tasks" data-testid="contact-tasks-tab">
      <RecordTasksTab recordId={contactId} />
    </TabsContent>

    {/* Story 44.2 (D2): thread the stored linkedinUrl + an onUrlSaved callback
        so the parent's Contact record stays in sync after Save URL without
        depending on kg:change. */}
    <TabsContent value="linkedin" data-testid="contact-linkedin-tab">
      <LinkedInTab
        contactId={contact.id}
        isActive={activeTab === 'linkedin'}
        contactLinkedInUrl={contact.linkedinUrl ?? contact.linkedin ?? null}
        onUrlSaved={(url) =>
          setContact((prev) => (prev ? { ...prev, linkedinUrl: url } : prev))
        }
        onContactRefreshed={() => {
          // Story 44.3: after a diff apply (or no-changes observation write),
          // re-fetch the contact so the employment block + last-updated reflect
          // the new state. Fire-and-forget -- log on failure, never throw out
          // of the callback.
          Promise.resolve(onRefresh()).catch((error) => {
            logger.warn('ContactDetail: refetch after LinkedIn diff failed', {
              error: (error as Error).message,
            });
          });
        }}
      />
    </TabsContent>
  </Tabs>
);
