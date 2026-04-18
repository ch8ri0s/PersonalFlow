// SPDX-License-Identifier: EUPL-1.2
/**
 * Company Detail View Component
 * Tab-based detail view with Information, Contacts, and Notes tabs
 */

/* eslint-disable max-lines, max-lines-per-function, sonarjs/no-identical-functions */
/* Complex detail view component with necessary depth for comprehensive company information display */

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useEntityNavigation } from '../../hooks';
import {
  ArrowLeft,
  UserPlus,
  Edit,
  Trash2,
  FileText,
  Building2,
  Mail,
  Phone,
  Users,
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../ui';
import { EmptyState } from '../ui/EmptyState';
import { CompanyDetailSkeleton } from '../ui/CompanyDetailSkeleton';
import { DetailPageHeader, EntityCard } from '../DetailPage/DetailPageHeader';
import { NoteEditorDialog } from './AddNoteDialog';
import type { NoteData } from './AddNoteDialog';
import { NotesList } from './NotesList';
import { CompanyInfoTab } from './tabs/CompanyInfoTab';
import { AddTagDialog } from '../ContactDetail/components/AddTagDialog';
import type { Company } from '../../types/domain/company';
import type { Note } from '../../types/entities';
import {
  getContactDisplayName,
  getContactInitials,
} from '../../utils/contactUtils';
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

interface CompanyDetailViewProps {
  company: Company | null;
  setCompany: React.Dispatch<React.SetStateAction<Company | null>>;
  contacts: ContactWithEmployment[];
  currentContacts: ContactWithEmployment[];
  formerContacts: ContactWithEmployment[];
  totalCurrent: number;
  totalFormer: number;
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
  setCompany,
  contacts,
  currentContacts,
  formerContacts,
  totalCurrent,
  totalFormer,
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
  const [isNoteDialogOpen, setIsNoteDialogOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<NoteData | null>(null);
  const [isAddTagDialogOpen, setIsAddTagDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  // Use unified navigation hook
  const {
    navigateToPrevious,
    navigateToNext,
    hasPrevious,
    hasNext,
    currentPosition,
    totalItems,
  } = useEntityNavigation({
    entityType: 'Company',
    currentEntityId: company?.id,
    basePath: '/companies',
  });

  const handleBack = () => {
    navigate('/companies');
  };

  const handleEdit = () => {
    if (onEdit) {
      onEdit();
    }
  };

  const handleDeleteConfirm = () => {
    if (onDelete) {
      onDelete();
    }
    setDeleteDialogOpen(false);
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
    setEditingNote(null);
    setIsNoteDialogOpen(true);
  };

  const handleEditNote = (note: NoteData) => {
    setEditingNote(note);
    setIsNoteDialogOpen(true);
  };

  const handleNoteAdded = () => {
    if (onNotesRefresh) {
      onNotesRefresh();
    }
  };

  const handleNoteUpdated = () => {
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
    setIsAddTagDialogOpen(true);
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
    return <CompanyDetailSkeleton />;
  }

  if (!company) {
    return (
      <div
        className="flex flex-col items-center justify-center h-96 space-y-4"
        role="alert"
        data-testid="company-detail-not-found"
      >
        <Building2
          className="h-12 w-12 text-muted-foreground"
          aria-hidden="true"
        />
        <div className="text-muted-foreground">{t('companies.notFound')}</div>
        <Button
          onClick={handleBack}
          variant="outline"
          aria-label={t('accessibility.goBackToCompanies')}
          data-testid="company-back-button"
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
    <div className="flex flex-col h-full" data-testid="company-detail-page">
      {/* Header */}
      <DetailPageHeader
        backLabel={t('companies.backToCompanies')}
        onBack={handleBack}
        actions={[
          {
            label: t('companies.addNote'),
            icon: <FileText className="mr-2 h-4 w-4" />,
            onClick: handleAddNote,
            'data-testid': 'company-add-note-button',
          },
          {
            label: t('contacts.addTag'),
            icon: <TagIcon className="mr-2 h-4 w-4" />,
            onClick: handleAddTag,
            'data-testid': 'company-add-tag-button',
            render: () => (
              <AddTagDialog
                open={isAddTagDialogOpen}
                onOpenChange={setIsAddTagDialogOpen}
                entityId={company.id}
                currentTags={company.tags || []}
                onTagsUpdated={(newTags) => {
                  setCompany((prev) =>
                    prev ? { ...prev, tags: newTags } : prev
                  );
                }}
                t={t}
                trigger={
                  <Button
                    variant="outline"
                    size="sm"
                    data-testid="company-add-tag-button"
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
            onClick: () => setDeleteDialogOpen(true),
            variant: 'outline',
            className: 'text-destructive hover:text-destructive',
            'data-testid': 'company-delete-button',
          },
          {
            label: t('companies.editCompany'),
            icon: <Edit className="mr-2 h-4 w-4" />,
            onClick: handleEdit,
            'data-testid': 'company-edit-button',
          },
        ]}
        onPrevious={navigateToPrevious}
        onNext={navigateToNext}
        hasPrevious={hasPrevious}
        hasNext={hasNext}
        currentPosition={currentPosition}
        totalItems={totalItems}
        data-testid="company-detail-header"
      >
        <EntityCard
          avatar={
            <Avatar className="h-16 w-16" data-testid="company-avatar">
              <AvatarFallback
                className="text-lg bg-muted"
                data-testid="company-avatar-fallback"
              >
                {getInitials(company.name)}
              </AvatarFallback>
            </Avatar>
          }
          name={company.name}
          status="active"
          subtitle={subtitle}
          tags={companyTags.length > 0 ? companyTags : undefined}
          data-testid="company-entity-card"
        />
      </DetailPageHeader>

      {/* Tabs */}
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
            className="grid w-full grid-cols-3 mb-6"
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
          </TabsList>

          {/* Information Tab */}
          <TabsContent
            value="information"
            className="space-y-6"
            data-testid="company-information-tab"
          >
            <CompanyInfoTab company={company} setCompany={setCompany} />
          </TabsContent>

          {/* Contacts Tab */}
          <TabsContent value="contacts" data-testid="company-contacts-tab">
            <Card data-testid="company-contacts-card">
              <CardHeader className="flex flex-row items-center justify-between">
                <h2 className="text-lg font-semibold" id="contacts-heading">
                  {t('companies.contactsTab')}
                </h2>
                <Button
                  size="sm"
                  onClick={handleAddContact}
                  aria-label={t('accessibility.addNewContact')}
                  data-testid="company-add-contact-button"
                >
                  <UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />
                  {t('contacts.addContact')}
                </Button>
              </CardHeader>
              <CardContent>
                {contacts.length > 0 ? (
                  <div
                    className="space-y-4"
                    role="list"
                    aria-labelledby="contacts-heading"
                    data-testid="company-contacts-list"
                  >
                    {/* Current Employees Section */}
                    {currentContacts.length > 0 && (
                      <div>
                        <h3
                          className="text-sm font-medium text-muted-foreground mb-2"
                          data-testid="current-employees-heading"
                        >
                          {t('companies.currentEmployees', 'Current Employees')}{' '}
                          - {totalCurrent}
                        </h3>
                        <div className="space-y-2">
                          {currentContacts.map((contact) => {
                            const contactName = getContactDisplayName(contact);
                            const contactTitle =
                              contact.position ||
                              contact.employment?.title ||
                              t('contacts.noTitle');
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
                                aria-label={`${contactName}, ${contactTitle}, current employee${contactInfo ? `, ${contactInfo}` : ''}`}
                                className="flex items-center justify-between p-3 rounded-lg border hover:bg-accent cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                                onClick={() => handleContactClick(contact.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    handleContactClick(contact.id);
                                  }
                                }}
                                data-testid={`company-contact-current-${contact.id}`}
                              >
                                <div className="flex items-center space-x-3">
                                  <div
                                    className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center"
                                    aria-hidden="true"
                                  >
                                    <span className="text-sm font-semibold">
                                      {getContactInitials(contact)}
                                    </span>
                                  </div>
                                  <div>
                                    <div className="flex items-center gap-2">
                                      <p className="font-medium">
                                        {contactName}
                                      </p>
                                      <Badge
                                        variant="default"
                                        className="text-xs"
                                      >
                                        {t('companies.current', 'Current')}
                                      </Badge>
                                    </div>
                                    {(contact.position ||
                                      contact.employment?.title) && (
                                      <p className="text-sm text-muted-foreground">
                                        {contact.position ||
                                          contact.employment?.title}
                                      </p>
                                    )}
                                  </div>
                                </div>
                                <div
                                  className="flex items-center space-x-2 text-muted-foreground"
                                  aria-hidden="true"
                                >
                                  {contact.email && (
                                    <Mail className="h-4 w-4" />
                                  )}
                                  {contact.phone && (
                                    <Phone className="h-4 w-4" />
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Former Employees Section */}
                    {formerContacts.length > 0 && (
                      <div className={currentContacts.length > 0 ? 'mt-4' : ''}>
                        <h3
                          className="text-sm font-medium text-muted-foreground mb-2"
                          data-testid="former-employees-heading"
                        >
                          {t('companies.formerEmployees', 'Former Employees')} -{' '}
                          {totalFormer}
                        </h3>
                        <div className="space-y-2">
                          {formerContacts.map((contact) => {
                            const contactName = getContactDisplayName(contact);
                            const contactTitle =
                              contact.position ||
                              contact.employment?.title ||
                              t('contacts.noTitle');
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
                                aria-label={`${contactName}, ${contactTitle}, former employee${contactInfo ? `, ${contactInfo}` : ''}`}
                                className={cn(
                                  'flex items-center justify-between p-3 rounded-lg border hover:bg-accent cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2',
                                  'opacity-70'
                                )}
                                onClick={() => handleContactClick(contact.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    handleContactClick(contact.id);
                                  }
                                }}
                                data-testid={`company-contact-former-${contact.id}`}
                              >
                                <div className="flex items-center space-x-3">
                                  <div
                                    className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center"
                                    aria-hidden="true"
                                  >
                                    <span className="text-sm font-semibold">
                                      {getContactInitials(contact)}
                                    </span>
                                  </div>
                                  <div>
                                    <div className="flex items-center gap-2">
                                      <p className="font-medium">
                                        {contactName}
                                      </p>
                                      <Badge
                                        variant="secondary"
                                        className="text-xs"
                                      >
                                        {t('companies.former', 'Former')}
                                      </Badge>
                                    </div>
                                    {(contact.position ||
                                      contact.employment?.title) && (
                                      <p className="text-sm text-muted-foreground">
                                        {contact.position ||
                                          contact.employment?.title}
                                      </p>
                                    )}
                                  </div>
                                </div>
                                <div
                                  className="flex items-center space-x-2 text-muted-foreground"
                                  aria-hidden="true"
                                >
                                  {contact.email && (
                                    <Mail className="h-4 w-4" />
                                  )}
                                  {contact.phone && (
                                    <Phone className="h-4 w-4" />
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <EmptyState
                    icon={Users}
                    title={t('companies.noContactsYet')}
                    description={t('companies.noContactsDescription')}
                    action={{
                      label: t('companies.addFirstContact'),
                      onClick: handleAddContact,
                      icon: UserPlus,
                    }}
                    size="md"
                    data-testid="company-no-contacts-empty-state"
                  />
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Notes Tab */}
          <TabsContent value="notes" data-testid="company-notes-tab">
            <Card data-testid="company-notes-card">
              <CardHeader className="flex flex-row items-center justify-between">
                <h2 className="text-lg font-semibold" id="notes-heading">
                  {t('companies.notesTab')}
                </h2>
                <Button
                  size="sm"
                  onClick={handleAddNote}
                  aria-label={t('accessibility.addNote')}
                  data-testid="company-add-note-header-button"
                >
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
                  onEditNote={handleEditNote}
                />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      {/* Note Editor Dialog (create + edit) */}
      {company && (
        <NoteEditorDialog
          open={isNoteDialogOpen}
          onOpenChange={setIsNoteDialogOpen}
          entityId={company.id}
          entityType="Company"
          entityName={company.name}
          editNote={editingNote}
          onNoteAdded={handleNoteAdded}
          onNoteUpdated={handleNoteUpdated}
        />
      )}

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent data-testid="company-delete-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('companies.deleteCompany')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('companies.deleteConfirmation', { name: company?.name })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="company-delete-cancel">
              {t('common.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteConfirm}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              data-testid="company-delete-confirm"
            >
              {t('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Add Tag Dialog is now rendered inline via header action render function */}
    </div>
  );
};
