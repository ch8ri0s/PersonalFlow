/**
 * Company Detail View Component
 * Tab-based detail view with Information, Contacts, and Notes tabs
 */

/* eslint-disable max-lines, max-lines-per-function, complexity, react/jsx-max-depth, sonarjs/no-identical-functions */
/* Complex detail view component with necessary depth for comprehensive company information display */

import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  UserPlus,
  Edit,
  Trash2,
  FileText,
  Globe,
  MapPin,
  Users,
  Building2,
  Mail,
  Phone,
  ExternalLink,
  Tag as TagIcon,
  Briefcase,
} from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  Badge,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Avatar,
  AvatarFallback,
} from '../../ui';
import { DetailPageHeader, EntityCard } from '../DetailPage/DetailPageHeader';
import { AddNoteDialog } from './AddNoteDialog';
import { NotesList } from './NotesList';
import { Company, Contact, Note } from '../../types/entities';

interface CompanyDetailViewProps {
  company: Company | null;
  contacts: Contact[];
  notes: Note[];
  isLoading: boolean;
  isLoadingNotes: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  onAddContact?: () => void;
  onContactClick?: (contactId: string) => void;
  onNotesRefresh?: () => void;
}

export const CompanyDetailView: React.FC<CompanyDetailViewProps> = ({
  company,
  contacts,
  notes,
  isLoading,
  isLoadingNotes,
  onEdit,
  onDelete,
  onAddContact,
  onContactClick,
  onNotesRefresh,
}) => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('information');
  const [isAddNoteDialogOpen, setIsAddNoteDialogOpen] = useState(false);

  // Navigation state
  const [allCompanyIds, setAllCompanyIds] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(-1);

  // Fetch all company IDs for navigation
  useEffect(() => {
    const fetchAllCompanyIds = async () => {
      try {
        const searchResponse = await window.kg.entity.query({
          type: 'Company',
          limit: 1000,
        });

        if (searchResponse.success && searchResponse.data) {
          const ids = searchResponse.data.map((entity: any) => entity.id);
          setAllCompanyIds(ids);

          // Find current company's index
          if (company?.id) {
            const idx = ids.indexOf(company.id);
            setCurrentIndex(idx);
          }
        }
      } catch (err) {
        // Failed to fetch company IDs for navigation
        // eslint-disable-next-line no-console
        console.error('Failed to fetch company IDs:', err);
      }
    };

    if (company?.id) {
      fetchAllCompanyIds();
    }
  }, [company?.id]);

  const handleBack = () => {
    navigate('/companies');
  };

  const handleEdit = () => {
    if (onEdit) {
      onEdit();
    }
  };

  const handleDelete = () => {
    if (onDelete) {
      onDelete();
    }
  };

  const handleAddContact = () => {
    if (onAddContact) {
      onAddContact();
    } else if (company) {
      navigate(`/contacts/new?companyId=${company.id}`);
    }
  };

  const handleContactClick = (contactId: string) => {
    if (onContactClick) {
      onContactClick(contactId);
    } else {
      navigate(`/contacts/${contactId}`);
    }
  };

  const handleAddNote = () => {
    setIsAddNoteDialogOpen(true);
  };

  const handleNoteAdded = () => {
    if (onNotesRefresh) {
      onNotesRefresh();
    }
  };

  const handleNoteDeleted = () => {
    if (onNotesRefresh) {
      onNotesRefresh();
    }
  };

  const handleAddTag = () => {
    // TODO: Implement add tag functionality
    // eslint-disable-next-line no-console
    console.log('Add tag to company:', company?.id);
  };

  const navigateToPrevious = () => {
    if (currentIndex > 0) {
      const prevId = allCompanyIds[currentIndex - 1];
      navigate(`/companies/${prevId}`);
    }
  };

  const navigateToNext = () => {
    if (currentIndex < allCompanyIds.length - 1) {
      const nextId = allCompanyIds[currentIndex + 1];
      navigate(`/companies/${nextId}`);
    }
  };

  const getInitials = (name: string): string => {
    return name
      .split(' ')
      .map((word) => word[0])
      .join('')
      .toUpperCase()
      .substring(0, 2);
  };

  if (isLoading) {
    return (
      <div
        className="flex items-center justify-center h-96"
        role="status"
        aria-live="polite"
      >
        <div className="text-muted-foreground">
          {t('companies.loadingDetails')}
        </div>
      </div>
    );
  }

  if (!company) {
    return (
      <div
        className="flex flex-col items-center justify-center h-96 space-y-4"
        role="alert"
      >
        <Building2
          className="h-12 w-12 text-muted-foreground"
          aria-hidden="true"
        />
        <div className="text-muted-foreground">{t('companies.notFound')}</div>
        <Button
          onClick={handleBack}
          variant="outline"
          aria-label="Go back to companies list"
        >
          <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
          {t('companies.backToCompanies')}
        </Button>
      </div>
    );
  }

  const subtitle = company.industry ? (
    <>
      <Briefcase className="h-4 w-4" />
      {company.industry}
    </>
  ) : undefined;

  const companyTags: string[] = [];
  if (company.type) companyTags.push(company.type);
  if (company.size) companyTags.push(company.size);

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <DetailPageHeader
        backLabel={t('companies.backToCompanies')}
        onBack={handleBack}
        actions={[
          {
            label: t('companies.addNote'),
            icon: <FileText className="mr-2 h-4 w-4" />,
            onClick: handleAddNote,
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
            label: t('companies.editCompany'),
            icon: <Edit className="mr-2 h-4 w-4" />,
            onClick: handleEdit,
          },
        ]}
        onPrevious={navigateToPrevious}
        onNext={navigateToNext}
        hasPrevious={currentIndex > 0}
        hasNext={currentIndex < allCompanyIds.length - 1}
      >
        <EntityCard
          avatar={
            <Avatar className="h-16 w-16">
              <AvatarFallback className="text-lg bg-muted">
                {getInitials(company.name)}
              </AvatarFallback>
            </Avatar>
          }
          name={company.name}
          status="active"
          subtitle={subtitle}
          tags={companyTags.length > 0 ? companyTags : undefined}
        />
      </DetailPageHeader>

      {/* Tabs */}
      <div className="flex-1 overflow-auto p-6">
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="grid w-full grid-cols-3 mb-6">
            <TabsTrigger value="information">
              {t('companies.information')}
            </TabsTrigger>
            <TabsTrigger value="contacts">
              {t('companies.contactsTab')} ({contacts.length})
            </TabsTrigger>
            <TabsTrigger value="notes">
              {t('companies.notesTab')} ({notes.length})
            </TabsTrigger>
          </TabsList>

          {/* Information Tab */}
          <TabsContent value="information" className="space-y-6">
            <Card>
              <CardHeader>
                <h2 className="text-lg font-semibold" id="company-info-heading">
                  {t('companies.companyInformation')}
                </h2>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Description */}
                {company.description && (
                  <div>
                    <p className="text-sm font-medium text-muted-foreground mb-2">
                      {t('companies.description')}
                    </p>
                    <p className="text-sm">{company.description}</p>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4">
                  {/* Website */}
                  {company.website && (
                    <div>
                      <p className="text-sm font-medium text-muted-foreground mb-2 flex items-center">
                        <Globe className="h-4 w-4 mr-2" aria-hidden="true" />
                        {t('companies.website')}
                      </p>
                      <a
                        href={company.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm text-primary hover:underline flex items-center gap-1"
                        aria-label={`Visit ${company.name} website`}
                      >
                        {company.website}
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </div>
                  )}

                  {/* Location */}
                  {company.location && (
                    <div>
                      <p className="text-sm font-medium text-muted-foreground mb-2 flex items-center">
                        <MapPin className="h-4 w-4 mr-2" aria-hidden="true" />
                        {t('companies.location')}
                      </p>
                      <p className="text-sm">{company.location}</p>
                    </div>
                  )}

                  {/* Size */}
                  {company.size && (
                    <div>
                      <p className="text-sm font-medium text-muted-foreground mb-2 flex items-center">
                        <Users className="h-4 w-4 mr-2" aria-hidden="true" />
                        {t('companies.size')}
                      </p>
                      <p className="text-sm">{company.size}</p>
                    </div>
                  )}

                  {/* Founded */}
                  {company.founded && (
                    <div>
                      <p className="text-sm font-medium text-muted-foreground mb-2">
                        {t('companies.founded')}
                      </p>
                      <p className="text-sm">{company.founded}</p>
                    </div>
                  )}
                </div>

                {/* Specialties */}
                {company.specialties && company.specialties.length > 0 && (
                  <div>
                    <p className="text-sm font-medium text-muted-foreground mb-2">
                      {t('companies.specialties')}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {company.specialties.map(
                        (specialty: string, index: number) => (
                          <Badge key={index} variant="secondary">
                            {specialty}
                          </Badge>
                        )
                      )}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Metadata */}
            <Card>
              <CardHeader>
                <h2 className="text-lg font-semibold" id="metadata-heading">
                  {t('contacts.metadata')}
                </h2>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">
                    {t('contacts.created')}
                  </p>
                  <p className="text-sm">
                    {company.createdAt
                      ? new Date(company.createdAt).toLocaleDateString()
                      : 'Unknown'}
                  </p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">
                    {t('contacts.lastUpdated')}
                  </p>
                  <p className="text-sm">
                    {company.updatedAt
                      ? new Date(company.updatedAt).toLocaleDateString()
                      : 'Unknown'}
                  </p>
                </div>
                {company.source && (
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">
                      Source
                    </p>
                    <p className="text-sm">{company.source}</p>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Tags */}
            {company.tags && company.tags.length > 0 && (
              <Card>
                <CardHeader>
                  <h2 className="text-lg font-semibold" id="tags-heading">
                    {t('contacts.tags')}
                  </h2>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-2">
                    {company.tags.map((tag: string, index: number) => (
                      <Badge key={index} variant="outline">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {/* Contacts Tab */}
          <TabsContent value="contacts">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <h2 className="text-lg font-semibold" id="contacts-heading">
                  {t('companies.contactsTab')} ({contacts.length})
                </h2>
                <Button
                  size="sm"
                  onClick={handleAddContact}
                  aria-label="Add new contact"
                >
                  <UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />
                  {t('contacts.addContact')}
                </Button>
              </CardHeader>
              <CardContent>
                {contacts.length > 0 ? (
                  <div
                    className="space-y-3"
                    role="list"
                    aria-labelledby="contacts-heading"
                  >
                    {contacts.map((contact) => {
                      const contactName = `${contact.firstName} ${contact.lastName}`;
                      const contactTitle =
                        contact.position || t('contacts.noTitle');
                      const hasEmail = contact.email ? 'has email' : '';
                      const hasPhone = contact.phone ? 'has phone' : '';
                      const contactInfo = [hasEmail, hasPhone]
                        .filter(Boolean)
                        .join(', ');

                      return (
                        <div
                          key={contact.id}
                          role="listitem"
                          tabIndex={0}
                          aria-label={`${contactName}, ${contactTitle}${contactInfo ? `, ${contactInfo}` : ''}`}
                          className="flex items-center justify-between p-3 rounded-lg border hover:bg-accent cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                          onClick={() => handleContactClick(contact.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleContactClick(contact.id);
                            }
                          }}
                        >
                          <div className="flex items-center space-x-3">
                            <div
                              className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center"
                              aria-hidden="true"
                            >
                              <span className="text-sm font-semibold">
                                {contact.firstName?.[0]}
                                {contact.lastName?.[0]}
                              </span>
                            </div>
                            <div>
                              <p className="font-medium">
                                {contact.firstName} {contact.lastName}
                              </p>
                              {contact.position && (
                                <p className="text-sm text-muted-foreground">
                                  {contact.position}
                                </p>
                              )}
                            </div>
                          </div>
                          <div
                            className="flex items-center space-x-2 text-muted-foreground"
                            aria-hidden="true"
                          >
                            {contact.email && <Mail className="h-4 w-4" />}
                            {contact.phone && <Phone className="h-4 w-4" />}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-center py-8 text-muted-foreground">
                    <Users
                      className="h-12 w-12 mx-auto mb-3 text-muted-foreground/50"
                      aria-hidden="true"
                    />
                    <p>{t('companies.noContactsYet')}</p>
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-3"
                      onClick={handleAddContact}
                      aria-label="Add your first contact"
                    >
                      {t('companies.addFirstContact')}
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Notes Tab */}
          <TabsContent value="notes">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <h2 className="text-lg font-semibold" id="notes-heading">
                  {t('companies.notesTab')} ({notes.length})
                </h2>
                <Button size="sm" onClick={handleAddNote} aria-label="Add note">
                  <FileText className="mr-2 h-4 w-4" aria-hidden="true" />
                  {t('companies.addNote')}
                </Button>
              </CardHeader>
              <CardContent>
                <NotesList
                  notes={notes}
                  isLoading={isLoadingNotes}
                  onNoteDeleted={handleNoteDeleted}
                  onAddNote={handleAddNote}
                />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      {/* Add Note Dialog */}
      {company && (
        <AddNoteDialog
          open={isAddNoteDialogOpen}
          onOpenChange={setIsAddNoteDialogOpen}
          entityId={company.id}
          entityType="Company"
          entityName={company.name}
          onNoteAdded={handleNoteAdded}
        />
      )}
    </div>
  );
};
