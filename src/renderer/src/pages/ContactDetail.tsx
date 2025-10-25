/**
 * Contact Detail Page
 * Tab-based detail view with Information, Company, and Notes tabs
 */

/* eslint-disable max-lines, max-lines-per-function, complexity, react/jsx-max-depth */
/* Complex detail view component with necessary depth for comprehensive contact information display */

import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useEntityNavigation } from '../hooks/useEntityNavigation';
import { useEntityNotes } from '../hooks/useEntityNotes';
import {
  UserPlus,
  Edit,
  Trash2,
  FileText,
  MapPin,
  Building2,
  Briefcase,
  Tag as TagIcon,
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
} from '../ui';
import {
  DetailPageHeader,
  EntityCard,
} from '../components/DetailPage/DetailPageHeader';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ErrorState } from '../components/ErrorState';
import { ContactMethodsList } from '../components/ContactMethods';
import { EntityNotesTab } from '../components/Notes';
import { EmploymentHistoryCard } from '../components/Employment';
import { InteractionTimeline } from '../components/Interaction';
import { logger } from '../utils/logger';
import type { Contact } from '../types/contacts';
import type { Company } from '../types/entities';

const ContactDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('information');

  // Data state
  const [contact, setContact] = useState<Contact | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  // Navigation using custom hook
  const { navigateToPrevious, navigateToNext, hasPrevious, hasNext } =
    useEntityNavigation({
      entityType: 'Contact',
      currentEntityId: id,
      basePath: '/contacts',
    });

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
    entityType: 'Contact',
    autoLoad: false, // We'll manually trigger when notes tab is active
  });

  // Fetch contact details
  useEffect(() => {
    const fetchContactDetails = async () => {
      if (!id) return;

      try {
        setIsLoading(true);
        setError(null);

        // Fetch contact
        const contactResponse = await window.kg.entity.get({ id });
        if (!contactResponse.success || !contactResponse.data) {
          throw new Error('Contact not found');
        }
        setContact(contactResponse.data as Contact);

        // Fetch company if contact has one
        const contactData = contactResponse.data as Contact;
        if (contactData.companyId) {
          const companyResponse = await window.kg.entity.get({
            id: contactData.companyId,
          });
          if (companyResponse.success && companyResponse.data) {
            setCompany(companyResponse.data as Company);
          }
        }
      } catch (err) {
        logger.error('Failed to fetch contact details:', { error: err });
        setError(err instanceof Error ? err : new Error('Unknown error'));
      } finally {
        setIsLoading(false);
      }
    };

    fetchContactDetails();
  }, [id]);

  useEffect(() => {
    if (activeTab === 'notes') {
      refreshNotes();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, id]);

  const handleBack = () => {
    navigate('/contacts');
  };

  const handleEdit = () => {
    // TODO: Open edit modal
    logger.info('Edit contact:', { contactId: id });
  };

  const handleDelete = async () => {
    if (!id) return;

    try {
      await window.kg.entity.delete({ id });
      navigate('/contacts');
    } catch (err) {
      logger.error('Failed to delete contact:', { error: err });
    }
  };

  const handleAddTag = () => {
    // TODO: Implement tag addition
    logger.info('Add tag to contact:', { id });
  };

  const getDisplayName = (contact: Contact): string => {
    const firstName = contact.firstName || '';
    const lastName = contact.lastName || '';
    return `${firstName} ${lastName}`.trim() || t('contacts.unnamedContact');
  };

  const getInitials = (contact: Contact): string => {
    const first = contact.firstName?.[0] || '';
    const last = contact.lastName?.[0] || '';
    return `${first}${last}`.toUpperCase() || '?';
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
      />
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-muted-foreground">
          {t('contacts.loadingDetails')}
        </div>
      </div>
    );
  }

  if (!contact) {
    return (
      <div className="flex flex-col items-center justify-center h-96 space-y-4">
        <div className="text-muted-foreground">{t('contacts.notFound')}</div>
      </div>
    );
  }

  const fullName = getDisplayName(contact);
  const jobTitle = contact.jobTitle || contact.position;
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
      <div className="flex flex-col h-full">
        {/* Header */}
        <DetailPageHeader
          backLabel={t('contacts.backToContacts')}
          onBack={handleBack}
          actions={[
            {
              label: t('contacts.addNote'),
              icon: <FileText className="mr-2 h-4 w-4" />,
              onClick: openAddNoteDialog,
            },
            {
              label: t('contacts.addTag'),
              icon: <TagIcon className="mr-2 h-4 w-4" />,
              onClick: handleAddTag,
            },
            {
              label: t('common.delete'),
              icon: <Trash2 className="mr-2 h-4 w-4" />,
              onClick: handleDelete,
              variant: 'outline',
              className: 'text-destructive hover:text-destructive',
            },
            {
              label: t('contacts.editContact'),
              icon: <Edit className="mr-2 h-4 w-4" />,
              onClick: handleEdit,
            },
          ]}
          onPrevious={navigateToPrevious}
          onNext={navigateToNext}
          hasPrevious={hasPrevious}
          hasNext={hasNext}
        >
          <EntityCard
            avatar={
              <Avatar className="h-16 w-16">
                <AvatarImage
                  src={contact.avatarUrl || undefined}
                  alt={fullName}
                />
                <AvatarFallback className="text-lg bg-muted">
                  {getInitials(contact)}
                </AvatarFallback>
              </Avatar>
            }
            name={fullName}
            status="active"
            subtitle={subtitle}
            tags={contact.tags || []}
          />
        </DetailPageHeader>

        {/* Tabs */}
        <div className="flex-1 overflow-auto p-6">
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList className="grid w-full grid-cols-3 mb-6">
              <TabsTrigger value="information">
                {t('contacts.information')}
              </TabsTrigger>
              <TabsTrigger value="company">{t('contacts.company')}</TabsTrigger>
              <TabsTrigger value="notes">
                {t('contacts.notes')} ({notes.length})
              </TabsTrigger>
            </TabsList>

            {/* Information Tab */}
            <TabsContent value="information" className="space-y-6">
              <Card>
                <CardHeader>
                  <h2 className="text-lg font-semibold">
                    {t('forms.contactInformation')}
                  </h2>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Contact Methods (Emails, Phones & Video Platforms) */}
                  <ContactMethodsList
                    emails={contact.emails}
                    phones={contact.phones}
                    meetingIds={contact.meetingIds}
                    legacyEmail={contact.email}
                    legacyPhone={contact.phone}
                    t={t}
                  />

                  {/* Location */}
                  {contact.location && (
                    <div className="flex items-start space-x-3">
                      <MapPin className="h-5 w-5 text-muted-foreground mt-0.5" />
                      <div>
                        <p className="text-sm font-medium text-muted-foreground">
                          {t('companies.location')}
                        </p>
                        <p className="text-sm">{contact.location}</p>
                      </div>
                    </div>
                  )}

                  {/* Bio */}
                  {contact.bio && (
                    <div>
                      <p className="text-sm font-medium text-muted-foreground mb-2">
                        {t('contacts.bio')}
                      </p>
                      <p className="text-sm">{contact.bio}</p>
                    </div>
                  )}

                  {/* Tags */}
                  {contact.tags && contact.tags.length > 0 && (
                    <div>
                      <p className="text-sm font-medium text-muted-foreground mb-2">
                        {t('contacts.tags')}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {contact.tags.map((tag: string, index: number) => (
                          <Badge key={index} variant="outline">
                            {tag}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Employment History */}
              <EmploymentHistoryCard contactId={id || ''} t={t} />

              {/* Interaction Timeline */}
              <InteractionTimeline contactId={id || ''} t={t} />

              {/* Metadata */}
              <Card>
                <CardHeader>
                  <h2 className="text-lg font-semibold">
                    {t('contacts.metadata')}
                  </h2>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">
                      {t('contacts.created')}
                    </p>
                    <p className="text-sm">
                      {contact.createdAt
                        ? new Date(contact.createdAt).toLocaleDateString()
                        : 'Unknown'}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">
                      {t('contacts.lastUpdated')}
                    </p>
                    <p className="text-sm">
                      {contact.updatedAt
                        ? new Date(contact.updatedAt).toLocaleDateString()
                        : 'Unknown'}
                    </p>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* Company Tab */}
            <TabsContent value="company">
              {company ? (
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <h2 className="text-lg font-semibold">
                        {t('contacts.companyDetails')}
                      </h2>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate(`/companies/${company.id}`)}
                      >
                        {t('contacts.viewFullProfile')}
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-start space-x-3">
                      <Building2 className="h-5 w-5 text-muted-foreground mt-0.5" />
                      <div>
                        <p className="text-sm font-medium text-muted-foreground">
                          {t('contacts.companyName')}
                        </p>
                        <Link
                          to={`/companies/${company.id}`}
                          className="text-lg font-semibold text-primary hover:underline"
                        >
                          {company.name}
                        </Link>
                      </div>
                    </div>

                    {contact.jobTitle && (
                      <div className="flex items-start space-x-3">
                        <Briefcase className="h-5 w-5 text-muted-foreground mt-0.5" />
                        <div>
                          <p className="text-sm font-medium text-muted-foreground">
                            {t('contacts.position')}
                          </p>
                          <p className="text-sm">{contact.jobTitle}</p>
                        </div>
                      </div>
                    )}

                    {company.industry && (
                      <div>
                        <p className="text-sm font-medium text-muted-foreground mb-2">
                          {t('companies.industry')}
                        </p>
                        <Badge variant="secondary">{company.industry}</Badge>
                      </div>
                    )}

                    {company.description && (
                      <div>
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
                <Card>
                  <CardContent className="text-center py-12">
                    <Building2 className="h-12 w-12 mx-auto mb-3 text-muted-foreground/50" />
                    <p className="text-muted-foreground">
                      {t('contacts.noCompanyAssociated')}
                    </p>
                    <Button variant="outline" size="sm" className="mt-4">
                      <UserPlus className="mr-2 h-4 w-4" />
                      {t('contacts.linkToCompany')}
                    </Button>
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            {/* Notes Tab */}
            <TabsContent value="notes">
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
              />
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </ErrorBoundary>
  );
};

export default ContactDetail;
