// SPDX-License-Identifier: EUPL-1.2
/**
 * Loaded contact-detail chrome: header, tabs, delete/edit/note dialogs, and
 * the LinkedIn column (Story 87.5). Fetching lives in
 * useContactDetailPageData — this is the view.
 *
 * Layout: a flex row of the contact-details pane (header + tabs, `flex-1
 * min-w-0`) and, while mounted, the in-flow LinkedIn column on its right
 * (`sticky top-0`; `<main>` keeps scrolling the page). The pane is what the header's 760px icon-only rule
 * measures.
 */
import React, { useState, type Dispatch, type SetStateAction } from 'react';
import { Briefcase } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '../../ui';
import { DetailPageHeader, EntityCard } from '../DetailPage/DetailPageHeader';
import { ContactModal } from '../ContactModal';
import type { ContactModalFocusField } from '../ContactModal/ContactModal';
import { NoteEditorDialog, type NoteData } from '../CompanyDetail';
import { logger } from '../../utils/logger';
import type { Contact } from '../../types/contacts';
import type { Company } from '../../types/entities';
import type { LastInteraction } from '../../hooks/domain/useLastInteraction';
import type { CascadeImpact } from '../../hooks/domain/useContactDelete';
import { ContactDeleteDialog } from './ContactDeleteDialog';
import { LinkCompanyDialog } from './LinkCompanyDialog';
import {
  ContactDetailTabs,
  type ContactDetailTabsProps,
} from './ContactDetailTabs';
import { getContactInitials } from './contactDisplayName';
import { buildContactDetailHeaderActions } from './contactDetailHeaderActions';
import { buildContactModalInitialData } from './buildContactModalInitialData';
import { RelationshipStrengthChip } from '../RelationshipStrength';
import { KnowPersonallySwitch } from './knowPersonally/KnowPersonallySwitch';
import { LinkedInColumn } from './linkedin/LinkedInColumn';
import {
  useLinkedInColumn,
  type LinkedInColumnApi,
} from './linkedin/useLinkedInColumn';
import { usePaneIconOnly } from './linkedin/usePaneIconOnly';
import { useHiddenSources } from '../../hooks/app/useHiddenSources';

type Translate = (key: string, options?: Record<string, unknown>) => string;

export interface ContactDetailLoadedViewModel {
  contactId: string;
  contact: Contact;
  setContact: Dispatch<SetStateAction<Contact | null>>;
  company: Company | null;
  employment: ContactDetailTabsProps['employment'];
  employmentHistory: ContactDetailTabsProps['employmentHistory'];
  lastInteraction: LastInteraction | null;
  displayName: string;
  jobTitle: string | undefined;
  t: Translate;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  isAddTagDialogOpen: boolean;
  setIsAddTagDialogOpen: (open: boolean) => void;
  isEditModalOpen: boolean;
  setIsEditModalOpen: (open: boolean) => void;
  /** Story 49.3: field the edit modal focuses when opened from a gap action. */
  editFocusField: ContactModalFocusField | undefined;
  /** Story 49.3: the single LinkCompanyDialog, shared by CompanyTab and the gaps panel. */
  isLinkCompanyDialogOpen: boolean;
  setIsLinkCompanyDialogOpen: (open: boolean) => void;
  profileGapActions: ContactDetailTabsProps['profileGapActions'];
  onDialogCloseAutoFocus: (event: Event) => void;
  /** Story 49.3: LinkCompanyDialog `onLinked` (refresh + role gap follow-up). */
  onCompanyLinked: () => Promise<void>;
  /** Story 49.3: note dialog close focus (stale gap → Notes "Add note"). */
  onNoteDialogCloseAutoFocus: (event: Event) => void;
  onBack: () => void;
  onEdit: () => void;
  onAddTag: () => void;
  onNameSave: (value: string) => Promise<void>;
  onJobTitleSave: (value: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  navigateToPrevious: () => void;
  navigateToNext: () => void;
  hasPrevious: boolean;
  hasNext: boolean;
  currentPosition?: number;
  totalItems?: number;
  notes: ContactDetailTabsProps['notes'];
  isLoadingNotes: boolean;
  isNoteDialogOpen: boolean;
  editingNote: NoteData | null;
  openNoteDialog: () => void;
  openEditNoteDialog: (note: NoteData) => void;
  closeNoteDialog: () => void;
  handleNoteAdded: ContactDetailTabsProps['onNoteAdded'];
  handleNoteDeleted: ContactDetailTabsProps['onNoteDeleted'];
  handleNoteUpdated: (noteId: string, content: string, title?: string) => void;
  deleteDialogOpen: boolean;
  handleDeleteDialogOpenChange: (open: boolean) => void;
  handleDeleteConfirm: () => void;
  isDeleting: boolean;
  isLoadingCascadeImpact: boolean;
  cascadeImpact: CascadeImpact | null;
  cascadeImpactError: boolean;
}

const ContactDetailSubtitle = ({
  jobTitle,
  companyName,
}: {
  jobTitle: string | undefined;
  companyName: string | undefined;
}) => {
  if (!jobTitle) return undefined;
  return (
    <>
      <Briefcase className="h-4 w-4" />
      {companyName ? `${jobTitle} at ${companyName}` : jobTitle}
    </>
  );
};

type ViewProps = { model: ContactDetailLoadedViewModel };

const ContactDetailHeaderSection: React.FC<
  ViewProps & { column: LinkedInColumnApi | null; iconOnly: boolean }
> = ({ model: m, column, iconOnly }) => (
  <DetailPageHeader
    backLabel={m.t('contacts.backToContacts')}
    onBack={m.onBack}
    iconOnly={iconOnly}
    actions={buildContactDetailHeaderActions({
      t: m.t,
      contactId: m.contactId,
      contact: m.contact,
      isAddTagDialogOpen: m.isAddTagDialogOpen,
      setIsAddTagDialogOpen: m.setIsAddTagDialogOpen,
      onAddNote: m.openNoteDialog,
      onAddTag: m.onAddTag,
      onTagsUpdated: () => {
        void m.onRefresh();
      },
      onRequestDelete: () => m.handleDeleteDialogOpenChange(true),
      onEdit: m.onEdit,
      enrich: column
        ? {
            isOpen: column.isOpen,
            isMounted: column.isMounted,
            onToggle: column.toggle,
            buttonRef: column.enrichButtonRef,
          }
        : undefined,
    })}
    onPrevious={m.navigateToPrevious}
    onNext={m.navigateToNext}
    hasPrevious={m.hasPrevious}
    hasNext={m.hasNext}
    currentPosition={m.currentPosition}
    totalItems={m.totalItems}
    data-testid="contact-detail-header"
  >
    <EntityCard
      avatar={
        <Avatar className="h-16 w-16" data-testid="contact-avatar">
          <AvatarImage
            src={m.contact.avatarUrl || undefined}
            alt={m.displayName}
          />
          <AvatarFallback
            className="text-lg bg-muted"
            data-testid="contact-avatar-fallback"
          >
            {getContactInitials(m.contact)}
          </AvatarFallback>
        </Avatar>
      }
      name={m.displayName}
      onNameSave={m.onNameSave}
      status="active"
      subtitle={
        m.jobTitle ? (
          <ContactDetailSubtitle
            jobTitle={m.jobTitle}
            companyName={m.company?.name}
          />
        ) : undefined
      }
      subtitleText={m.jobTitle || ''}
      onSubtitleSave={m.onJobTitleSave}
      tags={m.contact.tags || []}
      lastInteraction={m.lastInteraction}
      data-testid="contact-entity-card"
    />
    <div className="mt-3 flex flex-wrap items-center gap-4">
      <RelationshipStrengthChip contactId={m.contactId} />
      <KnowPersonallySwitch contactId={m.contactId} />
    </div>
  </DetailPageHeader>
);

const ContactDetailDialogs: React.FC<ViewProps> = ({ model: m }) => (
  <>
    <ContactDeleteDialog
      open={m.deleteDialogOpen}
      onOpenChange={m.handleDeleteDialogOpenChange}
      contactName={m.displayName}
      isDeleting={m.isDeleting}
      isLoadingCascadeImpact={m.isLoadingCascadeImpact}
      cascadeImpactError={m.cascadeImpactError}
      cascadeImpact={m.cascadeImpact}
      onConfirm={m.handleDeleteConfirm}
      t={m.t}
    />

    {m.isEditModalOpen && (
      <ContactModal
        mode="update"
        open={m.isEditModalOpen}
        displayMode="simple"
        contactId={m.contact.id}
        focusField={m.editFocusField}
        onCloseAutoFocus={m.onDialogCloseAutoFocus}
        onOpenChange={(open) => {
          if (!open) m.setIsEditModalOpen(false);
        }}
        onSubmit={async () => {
          logger.info('Contact updated successfully');
          m.setIsEditModalOpen(false);
          await m.onRefresh();
        }}
        initialData={buildContactModalInitialData(m.contact, m.company?.name)}
      />
    )}

    <LinkCompanyDialog
      open={m.isLinkCompanyDialogOpen}
      onOpenChange={m.setIsLinkCompanyDialogOpen}
      contactId={m.contactId}
      onLinked={m.onCompanyLinked}
      onCloseAutoFocus={m.onDialogCloseAutoFocus}
      t={m.t}
    />

    <NoteEditorDialog
      open={m.isNoteDialogOpen}
      onOpenChange={m.closeNoteDialog}
      entityId={m.contactId}
      entityType="Contact"
      entityName={m.displayName}
      editNote={m.editingNote}
      onNoteAdded={m.handleNoteAdded}
      onNoteUpdated={m.handleNoteUpdated}
      onCloseAutoFocus={m.onNoteDialogCloseAutoFocus}
    />
  </>
);

/**
 * Story 44.2 (D2) / 44.3: the column keeps the page's Contact in sync after
 * Save URL, and re-fetches after a diff apply (fire-and-forget; a failure is
 * logged, never thrown out of the callback).
 */
const ContactLinkedInColumn: React.FC<
  ViewProps & { column: LinkedInColumnApi }
> = ({ model: m, column }) => (
  <LinkedInColumn
    column={column}
    contactId={m.contact.id}
    contactLinkedInUrl={m.contact.linkedinUrl ?? m.contact.linkedin ?? null}
    onUrlSaved={(url) =>
      m.setContact((prev) => (prev ? { ...prev, linkedinUrl: url } : prev))
    }
    onContactRefreshed={() => {
      Promise.resolve(m.onRefresh()).catch((error) => {
        logger.warn('ContactDetail: refetch after LinkedIn diff failed', {
          error: (error as Error).message,
        });
      });
    }}
  />
);

const ContactDetailLayout: React.FC<
  ViewProps & { column: LinkedInColumnApi | null }
> = ({ model: m, column }) => {
  const [paneNode, setPaneNode] = useState<HTMLDivElement | null>(null);
  const iconOnly = usePaneIconOnly(paneNode);

  return (
    // `<main id="shell-main">` stays the vertical scroller: the row grows
    // with the details, and the column is `sticky top-0` inside it.
    <div
      className="flex min-h-full items-start"
      data-testid="contact-detail-page"
    >
      <div
        ref={setPaneNode}
        className="flex min-w-0 flex-1 flex-col"
        data-testid="contact-detail-pane"
      >
        <ContactDetailHeaderSection
          model={m}
          column={column}
          iconOnly={iconOnly}
        />

        <div className="p-6" data-testid="contact-detail-content">
          <ContactDetailTabs
            activeTab={m.activeTab}
            onTabChange={m.setActiveTab}
            contactId={m.contactId}
            contact={m.contact}
            setContact={m.setContact}
            displayName={m.displayName}
            company={m.company}
            employment={m.employment}
            employmentHistory={m.employmentHistory}
            onEdit={m.onEdit}
            onRefresh={m.onRefresh}
            notes={m.notes}
            isLoadingNotes={m.isLoadingNotes}
            isNoteDialogOpen={m.isNoteDialogOpen}
            onOpenNoteDialog={m.openNoteDialog}
            onCloseNoteDialog={m.closeNoteDialog}
            onNoteAdded={m.handleNoteAdded}
            onNoteDeleted={m.handleNoteDeleted}
            onEditNote={m.openEditNoteDialog}
            profileGapActions={m.profileGapActions}
            t={m.t}
          />
        </div>
      </div>

      {column?.isMounted && <ContactLinkedInColumn model={m} column={column} />}

      <ContactDetailDialogs model={m} />
    </div>
  );
};

/**
 * The page with the LinkedIn column: its owner hook is called only here, so
 * a hidden LinkedIn source never runs it (no session-memory reopen, no
 * sidebar flag, no chat-panel exclusion).
 */
const ContactDetailWithLinkedInColumn: React.FC<ViewProps> = ({ model }) => {
  const column = useLinkedInColumn();
  return <ContactDetailLayout model={model} column={column} />;
};

/**
 * Story 89.2 (AD-31): while LinkedIn is hidden the page has no "Enrich"
 * action and the column never mounts; the contact's LinkedIn URL field stays
 * editable in the edit modal (FR-L10).
 */
export const ContactDetailLoadedView: React.FC<ViewProps> = ({ model }) => {
  const { isHidden } = useHiddenSources();
  return isHidden('linkedin') ? (
    <ContactDetailLayout model={model} column={null} />
  ) : (
    <ContactDetailWithLinkedInColumn model={model} />
  );
};
