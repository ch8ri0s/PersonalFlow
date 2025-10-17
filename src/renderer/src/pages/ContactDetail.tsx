/**
 * Contact Detail Page
 * Tab-based detail view with Information, Company, and Notes tabs
 */

import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Edit,
  Trash2,
  UserPlus,
  FileText,
  Sparkles,
  Mail,
  Phone,
  MapPin,
  Building2,
  Briefcase,
  Calendar,
  Tag as TagIcon,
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
  AvatarImage,
} from '../ui';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ErrorState } from '../components/ErrorState';
import { AddNoteDialog } from '../components/CompanyDetail/AddNoteDialog';
import { NotesList } from '../components/CompanyDetail/NotesList';
import { logger } from '../utils/logger';
import type { Contact } from '../types/contacts';
import type { Company, Note } from '../types/entities';

const ContactDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('information');

  // Data state
  const [contact, setContact] = useState<Contact | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingNotes, setIsLoadingNotes] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  // Modal state
  const [isAddNoteDialogOpen, setIsAddNoteDialogOpen] = useState(false);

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
        if (contactData.company_id) {
          const companyResponse = await window.kg.entity.get({ id: contactData.company_id });
          if (companyResponse.success && companyResponse.data) {
            setCompany(companyResponse.data as Company);
          }
        }
      } catch (err) {
        logger.error('Failed to fetch contact details:', err);
        setError(err instanceof Error ? err : new Error('Unknown error'));
      } finally {
        setIsLoading(false);
      }
    };

    fetchContactDetails();
  }, [id]);

  // Fetch notes
  const fetchNotes = async () => {
    if (!id) return;

    try {
      setIsLoadingNotes(true);
      const notesResponse = await window.kg.relation.findRelations({
        fromEntityId: id,
        relationType: 'has_note',
      });

      if (notesResponse.success && notesResponse.data) {
        const noteIds = notesResponse.data.map((rel: any) => rel.to_entity_id);
        const notesData = await Promise.all(
          noteIds.map(async (noteId: string) => {
            const noteResponse = await window.kg.entity.get({ id: noteId });
            return noteResponse.data;
          })
        );
        setNotes(notesData.filter(Boolean) as Note[]);
      }
    } catch (err) {
      logger.error('Failed to fetch notes:', err);
    } finally {
      setIsLoadingNotes(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'notes') {
      fetchNotes();
    }
  }, [activeTab, id]);

  const handleBack = () => {
    navigate('/contacts');
  };

  const handleEdit = () => {
    // TODO: Open edit modal
    logger.info('Edit contact:', id);
  };

  const handleDelete = async () => {
    if (!id) return;

    try {
      await window.kg.entity.delete({ id });
      navigate('/contacts');
    } catch (err) {
      logger.error('Failed to delete contact:', err);
    }
  };

  const handleAddNote = () => {
    setIsAddNoteDialogOpen(true);
  };

  const handleEnhance = async () => {
    // TODO: Implement enhancement
    logger.info('Enhance contact:', id);
  };

  const handleAddTag = () => {
    // TODO: Implement tag addition
    logger.info('Add tag to contact:', id);
  };

  const getInitials = (contact: Contact): string => {
    const first = contact.first_name?.[0] || '';
    const last = contact.last_name?.[0] || '';
    return `${first}${last}`.toUpperCase() || '?';
  };

  const getDisplayName = (contact: Contact): string => {
    const firstName = contact.first_name || '';
    const lastName = contact.last_name || '';
    return `${firstName} ${lastName}`.trim() || 'Unnamed Contact';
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
        <div className="text-muted-foreground">Loading contact details...</div>
      </div>
    );
  }

  if (!contact) {
    return (
      <div className="flex flex-col items-center justify-center h-96 space-y-4">
        <div className="text-muted-foreground">Contact not found</div>
        <Button onClick={handleBack} variant="outline">
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Contacts
        </Button>
      </div>
    );
  }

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
        <div className="flex items-center justify-between p-6 border-b">
          <div className="flex items-center space-x-4">
            <Button
              variant="ghost"
              size="icon"
              onClick={handleBack}
              className="hover:bg-accent"
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <Avatar className="h-12 w-12">
              <AvatarImage src={contact.avatar_url || undefined} alt={getDisplayName(contact)} />
              <AvatarFallback className="text-lg bg-blue-accent text-blue-primary">
                {getInitials(contact)}
              </AvatarFallback>
            </Avatar>
            <div>
              <h1 className="text-2xl font-semibold">{getDisplayName(contact)}</h1>
              {contact.job_title && (
                <p className="text-sm text-muted-foreground mt-1">{contact.job_title}</p>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center space-x-2">
            <Button onClick={handleEdit} variant="outline" size="sm">
              <Edit className="mr-2 h-4 w-4" />
              Edit
            </Button>
            <Button onClick={handleDelete} variant="outline" size="sm">
              <Trash2 className="mr-2 h-4 w-4" />
              Delete
            </Button>
            <Button onClick={handleAddNote} variant="outline" size="sm">
              <FileText className="mr-2 h-4 w-4" />
              Add Note
            </Button>
            <Button onClick={handleAddTag} variant="outline" size="sm">
              <TagIcon className="mr-2 h-4 w-4" />
              Tag
            </Button>
            <Button onClick={handleEnhance} variant="default" size="sm">
              <Sparkles className="mr-2 h-4 w-4" />
              Enhance
            </Button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex-1 overflow-auto p-6">
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList className="grid w-full grid-cols-3 mb-6">
              <TabsTrigger value="information">Information</TabsTrigger>
              <TabsTrigger value="company">Company</TabsTrigger>
              <TabsTrigger value="notes">Notes ({notes.length})</TabsTrigger>
            </TabsList>

            {/* Information Tab */}
            <TabsContent value="information" className="space-y-6">
              <Card>
                <CardHeader>
                  <h2 className="text-lg font-semibold">Contact Information</h2>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Email */}
                  {contact.email && (
                    <div className="flex items-start space-x-3">
                      <Mail className="h-5 w-5 text-muted-foreground mt-0.5" />
                      <div>
                        <p className="text-sm font-medium text-muted-foreground">Email</p>
                        <a
                          href={`mailto:${contact.email}`}
                          className="text-sm text-primary hover:underline"
                        >
                          {contact.email}
                        </a>
                      </div>
                    </div>
                  )}

                  {/* Phone */}
                  {contact.phone && (
                    <div className="flex items-start space-x-3">
                      <Phone className="h-5 w-5 text-muted-foreground mt-0.5" />
                      <div>
                        <p className="text-sm font-medium text-muted-foreground">Phone</p>
                        <a
                          href={`tel:${contact.phone}`}
                          className="text-sm text-foreground hover:text-primary"
                        >
                          {contact.phone}
                        </a>
                      </div>
                    </div>
                  )}

                  {/* Location */}
                  {contact.location && (
                    <div className="flex items-start space-x-3">
                      <MapPin className="h-5 w-5 text-muted-foreground mt-0.5" />
                      <div>
                        <p className="text-sm font-medium text-muted-foreground">Location</p>
                        <p className="text-sm">{contact.location}</p>
                      </div>
                    </div>
                  )}

                  {/* Bio */}
                  {contact.bio && (
                    <div>
                      <p className="text-sm font-medium text-muted-foreground mb-2">Bio</p>
                      <p className="text-sm">{contact.bio}</p>
                    </div>
                  )}

                  {/* Tags */}
                  {contact.tags && contact.tags.length > 0 && (
                    <div>
                      <p className="text-sm font-medium text-muted-foreground mb-2">Tags</p>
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

              {/* Metadata */}
              <Card>
                <CardHeader>
                  <h2 className="text-lg font-semibold">Metadata</h2>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Created</p>
                    <p className="text-sm">
                      {contact.created_at
                        ? new Date(contact.created_at).toLocaleDateString()
                        : 'Unknown'}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Last Updated</p>
                    <p className="text-sm">
                      {contact.updated_at
                        ? new Date(contact.updated_at).toLocaleDateString()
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
                      <h2 className="text-lg font-semibold">Company Details</h2>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate(`/companies/${company.id}`)}
                      >
                        View Full Profile
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-start space-x-3">
                      <Building2 className="h-5 w-5 text-muted-foreground mt-0.5" />
                      <div>
                        <p className="text-sm font-medium text-muted-foreground">Company Name</p>
                        <Link
                          to={`/companies/${company.id}`}
                          className="text-lg font-semibold text-primary hover:underline"
                        >
                          {company.name}
                        </Link>
                      </div>
                    </div>

                    {contact.job_title && (
                      <div className="flex items-start space-x-3">
                        <Briefcase className="h-5 w-5 text-muted-foreground mt-0.5" />
                        <div>
                          <p className="text-sm font-medium text-muted-foreground">Position</p>
                          <p className="text-sm">{contact.job_title}</p>
                        </div>
                      </div>
                    )}

                    {company.industry && (
                      <div>
                        <p className="text-sm font-medium text-muted-foreground mb-2">Industry</p>
                        <Badge variant="secondary">{company.industry}</Badge>
                      </div>
                    )}

                    {company.description && (
                      <div>
                        <p className="text-sm font-medium text-muted-foreground mb-2">About</p>
                        <p className="text-sm text-muted-foreground">{company.description}</p>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ) : (
                <Card>
                  <CardContent className="text-center py-12">
                    <Building2 className="h-12 w-12 mx-auto mb-3 text-muted-foreground/50" />
                    <p className="text-muted-foreground">No company associated</p>
                    <Button variant="outline" size="sm" className="mt-4">
                      <UserPlus className="mr-2 h-4 w-4" />
                      Link to Company
                    </Button>
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            {/* Notes Tab */}
            <TabsContent value="notes">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <h2 className="text-lg font-semibold">Notes</h2>
                  <Button size="sm" onClick={handleAddNote}>
                    <FileText className="mr-2 h-4 w-4" />
                    Add Note
                  </Button>
                </CardHeader>
                <CardContent>
                  <NotesList
                    notes={notes}
                    isLoading={isLoadingNotes}
                    onNoteDeleted={fetchNotes}
                    onAddNote={handleAddNote}
                  />
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>

        {/* Add Note Dialog */}
        {contact && (
          <AddNoteDialog
            open={isAddNoteDialogOpen}
            onOpenChange={setIsAddNoteDialogOpen}
            entityId={contact.id}
            entityType="Contact"
            entityName={getDisplayName(contact)}
            onNoteAdded={fetchNotes}
          />
        )}
      </div>
    </ErrorBoundary>
  );
};

export default ContactDetail;
