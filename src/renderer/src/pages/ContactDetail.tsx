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
import {
  Edit,
  Trash2,
  FileText,
  Briefcase,
  Tag as TagIcon,
  Loader2,
} from 'lucide-react';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Avatar,
  AvatarFallback,
  AvatarImage,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Button,
} from '../ui';
import { cn } from '../utils/cn';
import { ContactDetailSkeleton } from '../components/ui/ContactDetailSkeleton';
import {
  DetailPageHeader,
  EntityCard,
} from '../components/DetailPage/DetailPageHeader';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ErrorState } from '../components/ErrorState';
import {
  ContactInfoTab,
  CompanyTab,
  LinkedInTab,
} from '../components/ContactDetail';
import { AddTagDialog } from '../components/ContactDetail/components/AddTagDialog';
import { EntityNotesTab } from '../components/Notes';
import { NoteEditorDialog } from '../components/CompanyDetail';
import type { EmploymentData } from '../components/Employment';
import { logger } from '../utils/logger';
import { contactClient } from '../ipc/clients';
import type { Contact } from '../types/contacts';
import type { Company } from '../types/entities';
import type { CascadeImpact } from '../hooks/domain/useContactDelete';
import { UNDO_WINDOW_MS } from '../hooks/domain/useContactDelete';
import type { LastInteraction } from '../hooks/domain/useLastInteraction';

/** Extracted component for cascade impact display in delete dialog */
interface CascadeImpactSectionProps {
  isLoading: boolean;
  hasError: boolean;
  impact: CascadeImpact | null;
  t: (key: string, options?: Record<string, unknown>) => string;
}

const CascadeImpactSection: React.FC<CascadeImpactSectionProps> = ({
  isLoading,
  hasError,
  impact,
  t,
}) => {
  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>{t('contacts.loadingDeleteImpact')}</span>
      </div>
    );
  }

  if (hasError) {
    return (
      <div className="text-sm text-muted-foreground italic">
        {t('contacts.cascadeImpactUnavailable')}
      </div>
    );
  }

  if (impact && (impact.relationCount > 0 || impact.observationCount > 0)) {
    return (
      <div className="rounded-md bg-muted p-3 text-sm">
        <p className="font-medium text-foreground">
          {t('contacts.deleteImpact')}
        </p>
        <ul className="mt-2 list-inside list-disc text-muted-foreground">
          {impact.relationCount > 0 && (
            <li>
              {t('contacts.relationCount', {
                count: impact.relationCount,
              })}
            </li>
          )}
          {impact.observationCount > 0 && (
            <li>
              {t('contacts.observationCount', {
                count: impact.observationCount,
              })}
            </li>
          )}
        </ul>
      </div>
    );
  }

  return null;
};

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
  const getDisplayName = (c: Contact): string => {
    // Prefer displayName (from entity.name) over firstName/lastName
    if (c.displayName && c.displayName !== t('contacts.unnamedContact')) {
      return c.displayName;
    }

    // Fallback to firstName/lastName
    const firstName = c.firstName || '';
    const lastName = c.lastName || '';
    const fullName = `${firstName} ${lastName}`.trim();
    if (fullName) return fullName;

    // Fallback to primary email
    const primaryEmail =
      c.emails?.find((e) => e.isPrimary)?.email ||
      c.emails?.[0]?.email ||
      c.email;
    if (primaryEmail) return primaryEmail;

    return t('contacts.unnamedContact');
  };

  // Toast notifications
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
  const getInitials = (c: Contact): string =>
    `${c.firstName?.[0] || ''}${c.lastName?.[0] || ''}`.toUpperCase() || '?';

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
          actions={[
            {
              label: t('contacts.addNote'),
              icon: <FileText className="mr-2 h-4 w-4" />,
              onClick: openNoteDialog,
              'data-testid': 'contact-add-note-button',
            },
            {
              label: t('contacts.addTag'),
              icon: <TagIcon className="mr-2 h-4 w-4" />,
              onClick: handleAddTag,
              'data-testid': 'contact-add-tag-button',
              render: () => (
                <AddTagDialog
                  open={isAddTagDialogOpen}
                  onOpenChange={setIsAddTagDialogOpen}
                  entityId={id || ''}
                  currentTags={contact?.tags || []}
                  onTagsUpdated={() => refetchContactDetails()}
                  t={t}
                  trigger={
                    <Button
                      variant="outline"
                      size="sm"
                      data-testid="contact-add-tag-button"
                    >
                      <TagIcon className="mr-2 h-4 w-4" />
                      {t('contacts.addTag')}
                    </Button>
                  }
                />
              ),
            },
            {
              label: t('common.delete'),
              icon: <Trash2 className="mr-2 h-4 w-4" />,
              onClick: () => handleDeleteDialogOpenChange(true),
              variant: 'outline',
              className: 'text-destructive hover:text-destructive',
              'data-testid': 'contact-delete-button',
            },
            {
              label: t('contacts.editContact'),
              icon: <Edit className="mr-2 h-4 w-4" />,
              onClick: handleEdit,
              'data-testid': 'contact-edit-button',
            },
          ]}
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
                  {getInitials(contact)}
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
          <Tabs
            value={activeTab}
            onValueChange={setActiveTab}
            data-testid="contact-detail-tabs"
          >
            <TabsList
              className="grid w-full grid-cols-4 mb-6"
              data-testid="contact-tabs-list"
            >
              <TabsTrigger
                value="information"
                data-testid="contact-tab-information"
              >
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
              <TabsTrigger value="linkedin" data-testid="contact-tab-linkedin">
                {t('linkedinTab.tabLabel')}
              </TabsTrigger>
            </TabsList>

            {/* Information Tab - Using extracted ContactInfoTab component */}
            <TabsContent value="information">
              <ContactInfoTab
                contact={contact}
                setContact={setContact}
                contactId={id || ''}
                onEdit={handleEdit}
              />
            </TabsContent>

            {/* Company Tab - Extracted to CompanyTab component for ESLint max-lines */}
            <TabsContent value="company" data-testid="contact-company-tab">
              <CompanyTab
                contactId={id || ''}
                contact={contact}
                company={company}
                employment={employment}
                employmentHistory={employmentHistory}
                onRefresh={refetchContactDetails}
                t={t}
              />
            </TabsContent>

            {/* Notes Tab */}
            <TabsContent value="notes" data-testid="contact-notes-tab">
              <EntityNotesTab
                entityId={id || ''}
                entityType="Contact"
                entityName={getDisplayName(contact)}
                notes={notes}
                isLoadingNotes={isLoadingNotes}
                isAddNoteDialogOpen={isNoteDialogOpen}
                onOpenAddNoteDialog={openNoteDialog}
                onCloseAddNoteDialog={closeNoteDialog}
                onNoteAdded={handleNoteAdded}
                onNoteDeleted={handleNoteDeleted}
                onEditNote={openEditNoteDialog}
                t={t}
                data-testid="contact-entity-notes"
              />
            </TabsContent>

            {/* LinkedIn Tab (Story 44.1) — embedded WebContentsView shell */}
            {/* Story 44.2 (D2): thread the stored linkedinUrl + an */}
            {/* onUrlSaved callback so the parent's Contact record stays */}
            {/* in sync after Save URL without depending on kg:change. */}
            <TabsContent value="linkedin" data-testid="contact-linkedin-tab">
              <LinkedInTab
                contactId={contact.id}
                isActive={activeTab === 'linkedin'}
                contactLinkedInUrl={
                  contact.linkedinUrl ?? contact.linkedin ?? null
                }
                onUrlSaved={(url) =>
                  setContact((prev) =>
                    prev ? { ...prev, linkedinUrl: url } : prev
                  )
                }
                onContactRefreshed={() => {
                  // Story 44.3: after a diff apply (or no-changes
                  // observation write), re-fetch the contact so the
                  // employment block + last-updated reflect the new
                  // state. Fire-and-forget — log on failure, never
                  // throw out of the callback.
                  refetchContactDetails().catch((error) => {
                    logger.warn(
                      'ContactDetail: refetch after LinkedIn diff failed',
                      { error: (error as Error).message }
                    );
                  });
                }}
              />
            </TabsContent>
          </Tabs>
        </div>

        {/* Delete Confirmation Dialog */}
        <AlertDialog
          open={deleteDialogOpen}
          onOpenChange={handleDeleteDialogOpenChange}
        >
          <AlertDialogContent data-testid="contact-delete-dialog">
            <AlertDialogHeader>
              <AlertDialogTitle>{t('contacts.deleteContact')}</AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-3">
                  <p>
                    {t('contacts.deleteModalMessage', {
                      name: getDisplayName(contact),
                    })}
                  </p>

                  {/* Cascade Impact Section */}
                  <CascadeImpactSection
                    isLoading={isLoadingCascadeImpact}
                    hasError={cascadeImpactError}
                    impact={cascadeImpact}
                    t={t}
                  />

                  <p className="text-sm text-muted-foreground">
                    {t('contacts.undoAvailable')}
                  </p>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel
                data-testid="contact-delete-cancel"
                disabled={isDeleting}
              >
                {t('common.cancel')}
              </AlertDialogCancel>
              <AlertDialogAction
                onClick={handleDeleteConfirm}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                data-testid="contact-delete-confirm"
                disabled={isDeleting || isLoadingCascadeImpact}
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {t('common.deleting')}
                  </>
                ) : (
                  t('common.delete')
                )}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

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
