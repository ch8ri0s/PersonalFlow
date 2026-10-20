// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact detail page shell. Data lives in useContactDetailPageData;
 * chrome lives in ContactDetailLoadedView.
 */
import React, { useState, useEffect, useCallback, useReducer } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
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
import { ContactDetailSkeleton } from '../components/ui/ContactDetailSkeleton';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ErrorState } from '../components/ErrorState';
import { logger } from '../utils/logger';
import { ContactDetailLoadedView } from '../components/ContactDetail/ContactDetailLoadedView';
import { buildContactDisplayName } from '../components/ContactDetail/contactDisplayName';
import { UNDO_WINDOW_MS } from '../hooks/domain/useContactDelete';
import { useContactDetailPageData } from '../hooks/domain/useContactDetailPageData';
import { useContactDetailNameEdit } from '../hooks/domain/useContactDetailNameEdit';
import { useProfileGapHost } from '../components/ContactDetail/useProfileGapHost';

const ContactDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const toast = useToast();
  // Story 49.5: the "What to Fix" stale_interaction action deep-links to the
  // Notes tab with `?tab=notes`.
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState(() =>
    searchParams.get('tab') === 'notes' ? 'notes' : 'information'
  );
  // The page stays mounted across contacts, so apply the deep link on every
  // navigation, not only the first.
  useEffect(() => {
    if (searchParams.get('tab') === 'notes') setActiveTab('notes');
  }, [id, searchParams]);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isAddTagDialogOpen, setIsAddTagDialogOpen] = useState(false);

  const {
    contact,
    setContact,
    company,
    employment,
    employmentHistory,
    lastInteraction,
    isLoading,
    error,
    refetchContactDetails,
  } = useContactDetailPageData(id);

  // Story 49.3: relation and note writes do not broadcast kg:change for the
  // contact, so every completed write the page knows about also bumps the
  // Profile Gaps panel's refresh key.
  const [gapRefreshKey, bumpGapRefreshKey] = useReducer(
    (n: number) => n + 1,
    0
  );
  const refreshContactAndGaps = useCallback(async () => {
    try {
      await refetchContactDetails();
    } finally {
      bumpGapRefreshKey();
    }
  }, [refetchContactDetails]);

  const getDisplayName = (c: typeof contact) =>
    c ? buildContactDisplayName(c, t) : '';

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

  const handleDeleteConfirm = useCallback(async () => {
    const result = await confirmDelete();
    if (result.success) {
      navigate('/contacts');
      toast.successWithUndo(
        t('contacts.contactDeleted'),
        async () => {
          const restoreResult = await handleRestore();
          if (restoreResult.success) {
            toast.success(t('contacts.contactRestored'));
            navigate(`/contacts/${id}`);
          } else {
            toast.error(t(restoreResult.errorKey));
          }
        },
        { duration: UNDO_WINDOW_MS, undoLabel: t('common.undo') }
      );
    } else {
      toast.error(t(result.errorKey));
    }
  }, [confirmDelete, handleRestore, navigate, id, t, toast]);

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

  const notesApi = useEntityNotes({
    entityId: id,
    onInteractionChanged: refreshContactAndGaps,
  });

  const openEditModal = useCallback(() => setIsEditModalOpen(true), []);
  const gapHost = useProfileGapHost({
    refreshKey: gapRefreshKey,
    onActionCompleted: bumpGapRefreshKey,
    setActiveTab,
    openNoteDialog: notesApi.openNoteDialog,
    openEditModal,
    jobTitle: contact?.jobTitle || contact?.position || '',
    isLoadingNotes: notesApi.isLoadingNotes,
    refreshAfterLink: refreshContactAndGaps,
  });

  const { updateField, canUndo, undo, clearUndoStack } = useContactInlineEdit({
    contact,
    setContact,
  });
  useContactUndoKeyboard({ canUndo, undo });

  const { handleNameSave, handleJobTitleSave } = useContactDetailNameEdit({
    lastName: contact?.lastName,
    updateField,
  });

  const { trackVisit } = useTrackNavigation();
  useEffect(() => {
    if (contact?.id && contact?.firstName) {
      trackVisit(
        contact.id,
        'Contact',
        `${contact.firstName} ${contact.lastName || ''}`.trim()
      );
    }
  }, [contact?.id, contact?.firstName, contact?.lastName, trackVisit]);

  useEffect(() => {
    clearUndoStack();
  }, [id, clearUndoStack]);

  useEffect(() => {
    // Story 11-3: the Activity tab expands note rows from these notes too.
    if (activeTab === 'notes' || activeTab === 'activity') {
      notesApi.refreshNotes();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, id]);

  const handleBack = () => navigate('/contacts');
  const handleEdit = () => {
    setIsEditModalOpen(true);
    logger.info('Opening edit modal for contact:', { contactId: id });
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

  const jobTitle = employment?.position || contact.jobTitle || contact.position;

  return (
    <ErrorBoundary
      onError={(err, errorInfo) => {
        logger.error('ContactDetail ErrorBoundary caught error', {
          error: err.message,
          componentStack: errorInfo.componentStack,
        });
      }}
    >
      <ContactDetailLoadedView
        model={{
          contactId: id || '',
          contact,
          setContact,
          company,
          employment,
          employmentHistory,
          lastInteraction,
          displayName: getDisplayName(contact),
          jobTitle: jobTitle ?? undefined,
          t,
          activeTab,
          setActiveTab,
          isAddTagDialogOpen,
          setIsAddTagDialogOpen,
          isEditModalOpen,
          setIsEditModalOpen: (open: boolean) => {
            setIsEditModalOpen(open);
            if (!open) gapHost.clearEditFocusField();
          },
          editFocusField: gapHost.editFocusField,
          isLinkCompanyDialogOpen: gapHost.isLinkCompanyDialogOpen,
          setIsLinkCompanyDialogOpen: gapHost.setIsLinkCompanyDialogOpen,
          profileGapActions: gapHost.profileGapActions,
          onDialogCloseAutoFocus: gapHost.handleDialogCloseAutoFocus,
          onCompanyLinked: gapHost.handleCompanyLinked,
          onNoteDialogCloseAutoFocus: gapHost.handleNoteDialogCloseAutoFocus,
          onBack: handleBack,
          onEdit: handleEdit,
          onAddTag: () => setIsAddTagDialogOpen(true),
          onNameSave: handleNameSave,
          onJobTitleSave: handleJobTitleSave,
          onRefresh: refreshContactAndGaps,
          navigateToPrevious,
          navigateToNext,
          hasPrevious,
          hasNext,
          currentPosition,
          totalItems,
          notes: notesApi.notes,
          isLoadingNotes: notesApi.isLoadingNotes,
          isNoteDialogOpen: notesApi.isNoteDialogOpen,
          editingNote: notesApi.editingNote,
          openNoteDialog: notesApi.openNoteDialog,
          openEditNoteDialog: notesApi.openEditNoteDialog,
          closeNoteDialog: notesApi.closeNoteDialog,
          handleNoteAdded: notesApi.handleNoteAdded,
          handleNoteDeleted: notesApi.handleNoteDeleted,
          handleNoteUpdated: notesApi.handleNoteUpdated,
          deleteDialogOpen,
          handleDeleteDialogOpenChange,
          handleDeleteConfirm,
          isDeleting,
          isLoadingCascadeImpact,
          cascadeImpact,
          cascadeImpactError,
        }}
      />
    </ErrorBoundary>
  );
};

export { ContactDetail };
