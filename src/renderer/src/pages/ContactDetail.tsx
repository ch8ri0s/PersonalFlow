// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Detail Page (Feature: 006-contact-details-page)
 * Tab-based detail view with Information, Company, and Notes tabs
 *
 * Uses useContactDetail hook for centralized data fetching with employment
 */

/* Complex detail view component with necessary depth for comprehensive contact information display */

import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  useEntityNavigation,
  useEntityNotes,
  useContactInlineEdit,
  useContactUndoKeyboard,
  useContactDelete,
  useToast,
  useTrackNavigation,
} from '../hooks';
import { ContactModal } from '../components/ContactModal';
import { Briefcase } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '../ui';
import { ContactDetailSkeleton } from '../components/ui/ContactDetailSkeleton';
import {
  DetailPageHeader,
  EntityCard,
} from '../components/DetailPage/DetailPageHeader';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ErrorState } from '../components/ErrorState';
import { NoteEditorDialog } from '../components/CompanyDetail';
import type { EmploymentData } from '../components/Employment';
import { logger } from '../utils/logger';
import { contactClient } from '../ipc/clients';
import type { Contact } from '../types/contacts';
import type { Company } from '../types/entities';
import { ContactDeleteDialog } from '../components/ContactDetail/ContactDeleteDialog';
import { ContactDetailTabs } from '../components/ContactDetail/ContactDetailTabs';
import {
  buildContactDisplayName,
  getContactInitials,
} from '../components/ContactDetail/contactDisplayName';
import { buildContactDetailHeaderActions } from '../components/ContactDetail/contactDetailHeaderActions';
import { UNDO_WINDOW_MS } from '../hooks/domain/useContactDelete';
import type { LastInteraction } from '../hooks/domain/useLastInteraction';

const ContactDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('information');

  // Extended employment data type (from contact:getDetail endpoint, includes company)
  interface EmploymentDataWithCompany extends EmploymentData {
    company?: Company;
  }

  // Data state
  const [contact, setContact] = useState<Contact | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [employment, setEmployment] =
    useState<EmploymentDataWithCompany | null>(null);
  const [employmentHistory, setEmploymentHistory] = useState<EmploymentData[]>(
    []
  );
  const [lastInteraction, setLastInteraction] =
    useState<LastInteraction | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isAddTagDialogOpen, setIsAddTagDialogOpen] = useState(false);

  // Helper function to get display name (needed before delete hook)
  const getDisplayName = (c: Contact): string => buildContactDisplayName(c, t);

  const toast = useToast();

  // Delete functionality using custom hook
  const {
    deleteDialogOpen,
    handleDeleteDialogOpenChange,
    handleDeleteConfirm: confirmDelete,
    handleRestore,
    isDeleting,
    isLoadingCascadeImpact,
    cascadeImpact,
    cascadeImpactError,
  } = useContactDelete({
    contactId: id,
    contactName: contact ? getDisplayName(contact) : '',
  });

  // Handle delete with UX feedback (navigation + toasts)
  const handleDeleteConfirm = useCallback(async () => {
    const result = await confirmDelete();

    if (result.success) {
      // Navigate to contacts list
      navigate('/contacts');

      // Show success toast with undo action
      toast.successWithUndo(
        t('contacts.contactDeleted'),
        async () => {
          const restoreResult = await handleRestore();
          if (restoreResult.success) {
            toast.success(t('contacts.contactRestored'));
            navigate(`/contacts/${id}`);
          } else {
            // Translate the error key
            toast.error(t(restoreResult.errorKey));
          }
        },
        { duration: UNDO_WINDOW_MS, undoLabel: t('common.undo') }
      );
    } else {
      // Translate the error key
      toast.error(t(result.errorKey));
    }
  }, [confirmDelete, handleRestore, navigate, id, t, toast]);

  // Navigation using custom hook
  const {
    navigateToPrevious,
    navigateToNext,
    hasPrevious,
    hasNext,
    currentPosition,
    totalItems,
  } = useEntityNavigation({
    entityType: 'Contact',
    currentEntityId: id,
    basePath: '/contacts',
  });

  // Refetch contact details helper - defined early for use in notes hook
  // Story 3-4, Task 5: Used to refresh lastInteraction when note is added
  const refetchContactDetails = useCallback(async () => {
    if (!id) return;
    const response = await contactClient.getDetail({
      id,
      includeEmployment: true,
      includeLastInteraction: true,
    });
    if (!response.success || !response.data) {
      throw new Error('Contact not found');
    }
    const { contact: c, employment: emp, lastInteraction: li } = response.data;
    setContact(c);
    if (emp?.length) {
      setEmploymentHistory(emp as EmploymentData[]);
      const primary = emp[0] as EmploymentDataWithCompany;
      setEmployment(primary);
      if (primary.company) setCompany(primary.company as Company);
    } else {
      setEmploymentHistory([]);
      setEmployment(null);
      setCompany(null);
    }
    // Set last interaction (Story 3-4)
    setLastInteraction((li as LastInteraction) || null);
  }, [id]);

  // Notes management using custom hook
  const {
    notes,
    isLoadingNotes,
    refreshNotes,
    isNoteDialogOpen,
    editingNote,
    openNoteDialog,
    openEditNoteDialog,
    closeNoteDialog,
    handleNoteAdded,
    handleNoteDeleted,
    handleNoteUpdated,
  } = useEntityNotes({
    entityId: id,
    // Story 3-4, Task 5: Refresh last interaction when note is added
    onInteractionChanged: refetchContactDetails,
  });

  // Inline editing hook for contact fields
  const { updateField, canUndo, undo, clearUndoStack } = useContactInlineEdit({
    contact,
    setContact,
  });

  // Enable Cmd+Z / Ctrl+Z keyboard shortcut for undo
  useContactUndoKeyboard({ canUndo, undo });

  // Track navigation visit for quick access (Story 3.8)
  const { trackVisit } = useTrackNavigation();
  useEffect(() => {
    if (contact?.id && contact?.firstName) {
      const displayName =
        `${contact.firstName} ${contact.lastName || ''}`.trim();
      trackVisit(contact.id, 'Contact', displayName);
    }
  }, [contact?.id, contact?.firstName, contact?.lastName, trackVisit]);

  // Clear undo stack when navigating to a different contact
  useEffect(() => {
    clearUndoStack();
  }, [id, clearUndoStack]);

  // Handler for inline name editing
  // Parses "FirstName LastName" format and updates both fields
  const handleNameSave = useCallback(
    async (value: string) => {
      const trimmedValue = value.trim();
      if (!trimmedValue) {
        throw new Error('Name cannot be empty');
      }

      // Split on first space to handle "John" vs "John Doe" vs "John van Doe"
      const spaceIndex = trimmedValue.indexOf(' ');
      if (spaceIndex === -1) {
        // Single name - update firstName only, clear lastName
        await updateField('firstName', trimmedValue);
        if (contact?.lastName) {
          await updateField('lastName', '');
        }
      } else {
        // Multiple parts - first part is firstName, rest is lastName
        const firstName = trimmedValue.substring(0, spaceIndex);
        const lastName = trimmedValue.substring(spaceIndex + 1).trim();
        await updateField('firstName', firstName);
        await updateField('lastName', lastName);
      }
    },
    [updateField, contact?.lastName]
  );

  // Handler for inline job title editing
  const handleJobTitleSave = useCallback(
    async (value: string) => updateField('jobTitle', value),
    [updateField]
  );

  // Fetch contact details on mount
  useEffect(() => {
    const fetchContactDetails = async () => {
      if (!id) return;
      try {
        setIsLoading(true);
        setError(null);
        await refetchContactDetails();
      } catch (err) {
        logger.error('Failed to fetch contact details:', { error: err });
        setError(err instanceof Error ? err : new Error('Unknown error'));
      } finally {
        setIsLoading(false);
      }
    };
    fetchContactDetails();
  }, [id, refetchContactDetails]);

  useEffect(() => {
    if (activeTab === 'notes') {
      refreshNotes();
    }
    // Intentionally omitting refreshNotes from deps to prevent infinite loop.
    // We only want to trigger refresh when activeTab changes to 'notes' or id changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, id]);

  const handleBack = () => navigate('/contacts');
  const handleEdit = () => {
    setIsEditModalOpen(true);
    logger.info('Opening edit modal for contact:', { contactId: id });
  };
  const handleAddTag = () => {
    setIsAddTagDialogOpen(true);
  };
  if (error && !isLoading) {
    return (
      <ErrorState
        title={t('contacts.errorLoadingDetails')}
        message={t('contacts.errorOccurred')}
        error={error}
        onRetry={() => window.location.reload()}
        onBack={handleBack}
        showDetails={process.env.NODE_ENV === 'development'}
        data-testid="contact-detail-error-state"
      />
    );
  }

  if (isLoading) {
    return <ContactDetailSkeleton />;
  }

  if (!contact) {
    return (
      <div
        className="flex flex-col items-center justify-center h-96 space-y-4"
        data-testid="contact-detail-not-found"
      >
        <div className="text-muted-foreground">{t('contacts.notFound')}</div>
      </div>
    );
  }

  const fullName = getDisplayName(contact);
  // Prefer employment position (from works_at relation), fallback to contact properties
  const jobTitle = employment?.position || contact.jobTitle || contact.position;
  const subtitle =
    jobTitle && company ? (
      <>
        <Briefcase className="h-4 w-4" />
        {jobTitle} at {company.name}
      </>
    ) : jobTitle ? (
      <>
        <Briefcase className="h-4 w-4" />
        {jobTitle}
      </>
    ) : undefined;

  return (
    <ErrorBoundary
      onError={(error, errorInfo) => {
        logger.error('ContactDetail ErrorBoundary caught error', {
          error: error.message,
          componentStack: errorInfo.componentStack,
        });
      }}
    >
      <div
        className="flex flex-col min-h-full"
        data-testid="contact-detail-page"
      >
        {/* Header */}
        <DetailPageHeader
          backLabel={t('contacts.backToContacts')}
          onBack={handleBack}
          actions={buildContactDetailHeaderActions({
            t,
            contactId: id || '',
            contact,
            isAddTagDialogOpen,
            setIsAddTagDialogOpen,
            onAddNote: openNoteDialog,
            onAddTag: handleAddTag,
            onTagsUpdated: () => refetchContactDetails(),
            onRequestDelete: () => handleDeleteDialogOpenChange(true),
            onEdit: handleEdit,
          })}
          onPrevious={navigateToPrevious}
          onNext={navigateToNext}
          hasPrevious={hasPrevious}
          hasNext={hasNext}
          currentPosition={currentPosition}
          totalItems={totalItems}
          data-testid="contact-detail-header"
        >
          <EntityCard
            avatar={
              <Avatar className="h-16 w-16" data-testid="contact-avatar">
                <AvatarImage
                  src={contact.avatarUrl || undefined}
                  alt={fullName}
                />
                <AvatarFallback
                  className="text-lg bg-muted"
                  data-testid="contact-avatar-fallback"
                >
                  {getContactInitials(contact)}
                </AvatarFallback>
              </Avatar>
            }
            name={fullName}
            onNameSave={handleNameSave}
            status="active"
            subtitle={subtitle}
            subtitleText={jobTitle || ''}
            onSubtitleSave={handleJobTitleSave}
            tags={contact.tags || []}
            lastInteraction={lastInteraction}
            data-testid="contact-entity-card"
          />
        </DetailPageHeader>

        {/* Tabs — the page grows with content; the outer <main>
            scrolls. We intentionally do NOT nest an `overflow-auto`
            here, otherwise the inner scroll captures the wheel and
            the page-level scroll never fires. The LinkedIn tab's
            embedded WebContentsView is the only surface that
            "scrolls" internally (its own content, not the page). */}
        <div className="p-6" data-testid="contact-detail-content">
          <ContactDetailTabs
            activeTab={activeTab}
            onTabChange={setActiveTab}
            contactId={id || ''}
            contact={contact}
            setContact={setContact}
            displayName={getDisplayName(contact)}
            company={company}
            employment={employment}
            employmentHistory={employmentHistory}
            onEdit={handleEdit}
            onRefresh={refetchContactDetails}
            notes={notes}
            isLoadingNotes={isLoadingNotes}
            isNoteDialogOpen={isNoteDialogOpen}
            onOpenNoteDialog={openNoteDialog}
            onCloseNoteDialog={closeNoteDialog}
            onNoteAdded={handleNoteAdded}
            onNoteDeleted={handleNoteDeleted}
            onEditNote={openEditNoteDialog}
            t={t}
          />
        </div>

        {/* Delete Confirmation Dialog */}
        <ContactDeleteDialog
          open={deleteDialogOpen}
          onOpenChange={handleDeleteDialogOpenChange}
          contactName={getDisplayName(contact)}
          isDeleting={isDeleting}
          isLoadingCascadeImpact={isLoadingCascadeImpact}
          cascadeImpactError={cascadeImpactError}
          cascadeImpact={cascadeImpact}
          onConfirm={handleDeleteConfirm}
          t={t}
        />

        {/* Edit Contact Modal */}
        {isEditModalOpen && contact && (
          <ContactModal
            mode="update"
            open={isEditModalOpen}
            displayMode="simple"
            contactId={contact.id}
            onOpenChange={(open) => {
              if (!open) {
                setIsEditModalOpen(false);
              }
            }}
            onSubmit={async () => {
              logger.info('Contact updated successfully');
              setIsEditModalOpen(false);
              refetchContactDetails();
            }}
            initialData={{
              firstName: contact.firstName,
              lastName: contact.lastName,
              jobTitle: contact.jobTitle || undefined,
              companyName: contact.company || company?.name || undefined,
              notes: contact.notes || undefined,
              emails: contact.emails?.map(
                (e: {
                  id?: string;
                  email: string;
                  isPrimary: boolean;
                  type?: string;
                }) => ({
                  id: e.id,
                  value: e.email,
                  isPrimary: e.isPrimary,
                  type: e.type || 'work',
                })
              ),
              phones: contact.phones?.map(
                (p: {
                  id?: string;
                  phone: string;
                  isPrimary: boolean;
                  type?: string;
                }) => ({
                  id: p.id,
                  value: p.phone,
                  isPrimary: p.isPrimary,
                  type: p.type || 'work',
                })
              ),
              linkedinUrl: contact.linkedin || undefined,
            }}
          />
        )}

        {/* Note Editor Dialog (create + edit) */}
        <NoteEditorDialog
          open={isNoteDialogOpen}
          onOpenChange={closeNoteDialog}
          entityId={id || ''}
          entityType="Contact"
          entityName={contact ? getDisplayName(contact) : undefined}
          editNote={editingNote}
          onNoteAdded={handleNoteAdded}
          onNoteUpdated={handleNoteUpdated}
        />

        {/* Add Tag is handled inline via Popover in the header actions */}
      </div>
    </ErrorBoundary>
  );
};

export { ContactDetail };
