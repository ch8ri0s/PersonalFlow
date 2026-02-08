/**
 * Contact Detail Page (Feature: 006-contact-details-page)
 * Tab-based detail view with Information, Company, and Notes tabs
 *
 * Uses useContactDetail hook for centralized data fetching with employment
 */

/* Complex detail view component with necessary depth for comprehensive contact information display */

import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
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
  UserPlus,
  Edit,
  Trash2,
  FileText,
  Building2,
  Briefcase,
  Tag as TagIcon,
  Loader2,
} from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../ui';
import { EmptyState } from '../components/ui/EmptyState';
import { ContactDetailSkeleton } from '../components/ui/ContactDetailSkeleton';
import {
  DetailPageHeader,
  EntityCard,
} from '../components/DetailPage/DetailPageHeader';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ErrorState } from '../components/ErrorState';
import { ContactInfoTab } from '../components/ContactDetail';
import { EntityNotesTab } from '../components/Notes';
import { EmploymentHistoryCard } from '../components/Employment';
import { ContactConnectionsSection } from '../components/Connections';
import { AddNoteDialog } from '../components/CompanyDetail';
import type { EmploymentData } from '../components/Employment';
import { logger } from '../utils/logger';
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
    const response = await window.kg.contact.getDetail({
      id,
      includeEmployment: true,
      includeLastInteraction: true,
    });
    if (!response.success || !response.data) {
      throw new Error('Contact not found');
    }
    const {
      contact: c,
      employment: emp,
      lastInteraction: li,
    } = response.data;
    setContact(c as Contact);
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
    setLastInteraction(li || null);
  }, [id]);

  // Notes management using custom hook
  const {
    notes,
    isLoadingNotes,
    refreshNotes,
    isAddNoteDialogOpen,
    openAddNoteDialog,
    closeAddNoteDialog,
    handleNoteAdded,
    handleNoteDeleted,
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
      const displayName = `${contact.firstName} ${contact.lastName || ''}`.trim();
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
  const handleAddTag = () => logger.info('Add tag to contact:', { id });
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
      <div className="flex flex-col h-full" data-testid="contact-detail-page">
        {/* Header */}
        <DetailPageHeader
          backLabel={t('contacts.backToContacts')}
          onBack={handleBack}
          actions={[
            {
              label: t('contacts.addNote'),
              icon: <FileText className="mr-2 h-4 w-4" />,
              onClick: openAddNoteDialog,
              'data-testid': 'contact-add-note-button',
            },
            {
              label: t('contacts.addTag'),
              icon: <TagIcon className="mr-2 h-4 w-4" />,
              onClick: handleAddTag,
              'data-testid': 'contact-add-tag-button',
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

        {/* Tabs */}
        <div
          className="flex-1 overflow-auto p-6"
          data-testid="contact-detail-content"
        >
          <Tabs
            value={activeTab}
            onValueChange={setActiveTab}
            data-testid="contact-detail-tabs"
          >
            <TabsList
              className="grid w-full grid-cols-3 mb-6"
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
                {t('contacts.notes')} ({notes.length})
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

            {/* Company Tab */}
            <TabsContent value="company" data-testid="contact-company-tab">
              <div className="space-y-6">
                {company ? (
                  <Card data-testid="contact-company-card">
                    <CardHeader>
                      <div className="flex items-center justify-between">
                        <h2 className="text-lg font-semibold">
                          {t('contacts.companyDetails')}
                        </h2>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => navigate(`/companies/${company.id}`)}
                          data-testid="contact-company-view-profile-button"
                          aria-label={t('contacts.viewFullProfile')}
                        >
                          {t('contacts.viewFullProfile')}
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div
                        className="flex items-start space-x-3"
                        data-testid="contact-company-name"
                      >
                        <Building2
                          className="h-5 w-5 text-muted-foreground mt-0.5"
                          aria-hidden="true"
                        />
                        <div>
                          <p className="text-sm font-medium text-muted-foreground">
                            {t('contacts.companyName')}
                          </p>
                          <Link
                            to={`/companies/${company.id}`}
                            className="text-lg font-semibold text-primary hover:underline"
                            data-testid="contact-company-link"
                          >
                            {company.name}
                          </Link>
                        </div>
                      </div>

                      {(employment?.position || contact.jobTitle) && (
                        <div
                          className="flex items-start space-x-3"
                          data-testid="contact-company-position"
                        >
                          <Briefcase
                            className="h-5 w-5 text-muted-foreground mt-0.5"
                            aria-hidden="true"
                          />
                          <div>
                            <p className="text-sm font-medium text-muted-foreground">
                              {t('contacts.position')}
                            </p>
                            <p className="text-sm">
                              {employment?.position || contact.jobTitle}
                            </p>
                          </div>
                        </div>
                      )}

                      {company.industry && (
                        <div data-testid="contact-company-industry">
                          <p className="text-sm font-medium text-muted-foreground mb-2">
                            {t('companies.industry')}
                          </p>
                          <Badge variant="secondary">{company.industry}</Badge>
                        </div>
                      )}

                      {company.description && (
                        <div data-testid="contact-company-description">
                          <p className="text-sm font-medium text-muted-foreground mb-2">
                            {t('contacts.about')}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            {company.description}
                          </p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ) : (
                  <EmptyState
                    icon={Building2}
                    title={t('contacts.noCompanyAssociated')}
                    description={t('contacts.noCompanyDescription')}
                    action={{
                      label: t('contacts.linkToCompany'),
                      onClick: () => {
                        // TODO: Implement link to company dialog
                        logger.info('Link to company:', { contactId: id });
                      },
                      icon: UserPlus,
                    }}
                    size="md"
                    data-testid="contact-no-company-empty-state"
                  />
                )}

                {/* Employment History Card - Story 1.8: Added onRefresh for edit capability */}
                <EmploymentHistoryCard
                  contactId={id || ''}
                  employment={employmentHistory}
                  t={t}
                  onRefresh={refetchContactDetails}
                />

                {/* Connection Network - Story 3.6: Explore 2nd and 3rd Degree Connections */}
                <ContactConnectionsSection
                  contactId={id || ''}
                  t={t}
                />
              </div>
            </TabsContent>

            {/* Notes Tab */}
            <TabsContent value="notes" data-testid="contact-notes-tab">
              <EntityNotesTab
                entityId={id || ''}
                entityType="Contact"
                entityName={getDisplayName(contact)}
                notes={notes}
                isLoadingNotes={isLoadingNotes}
                isAddNoteDialogOpen={isAddNoteDialogOpen}
                onOpenAddNoteDialog={openAddNoteDialog}
                onCloseAddNoteDialog={closeAddNoteDialog}
                onNoteAdded={handleNoteAdded}
                onNoteDeleted={handleNoteDeleted}
                t={t}
                data-testid="contact-entity-notes"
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
            variant="form"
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
              companyName: contact.company || undefined,
              notes: contact.notes || undefined,
              emails: contact.emails?.map(
                (e: { email: string; isPrimary: boolean; type?: string }) => ({
                  value: e.email,
                  isPrimary: e.isPrimary,
                  type: e.type || 'work',
                })
              ),
              phones: contact.phones?.map(
                (p: { phone: string; isPrimary: boolean; type?: string }) => ({
                  value: p.phone,
                  isPrimary: p.isPrimary,
                  type: p.type || 'work',
                })
              ),
              linkedinUrl: contact.linkedin || undefined,
            }}
          />
        )}

        {/* Add Note Dialog */}
        <AddNoteDialog
          open={isAddNoteDialogOpen}
          onOpenChange={closeAddNoteDialog}
          entityId={id || ''}
          entityType="Contact"
          entityName={contact ? getDisplayName(contact) : undefined}
          onNoteAdded={handleNoteAdded}
        />
      </div>
    </ErrorBoundary>
  );
};

export { ContactDetail };
