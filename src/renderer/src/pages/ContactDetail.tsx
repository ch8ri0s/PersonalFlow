import React, { useState, useEffect, useContext, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import type {
  Contact,
  Note,
  EnhancementResult,
  Relationship,
} from '../types/contacts';
import { mapDBContactToUIContact } from '../types/contacts';

// Import unified data hooks
import { useContact, useContacts, useUnifiedMutation } from '../hooks/useUnifiedData';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ErrorMessage } from '../components/ErrorMessage';
import { StreamlinedContactModal } from '../components/contact/StreamlinedContactModal';
import { Toaster, toast } from 'react-hot-toast';
// import { enhanceContact } from '../utils/contactEnhancement';
import { ContactDetailsSidebar } from '../components/SidePanel';
import EnhancedEnhancementSidebar from '../components/ContactEnhancement/EnhancedEnhancementSidebar';
import { SidebarContext } from '../App';
// LinkedIn enhancement now handled through OAuth in main process
import { sanitizeContactsForLog } from '../../../utils/piiSanitizer';
import { logger } from '../utils/logger';
import PageHeader from '../components/molecules/PageHeader';

// Import decomposed components
import { ContactDetailHeader } from '../components/ContactDetail/ContactDetailHeader';
import {
  ContactDetailTabs,
  type TabType,
} from '../components/ContactDetail/ContactDetailTabs';
import { ContactDetailsTab } from '../components/ContactDetail/ContactDetailsTab';
import { ContactNotesTab } from '../components/ContactDetail/ContactNotesTab';
import { ContactEnhancementTab } from '../components/ContactDetail/ContactEnhancementTab';
import { ContactDeleteModal } from '../components/ContactDetail/ContactDeleteModal';
import {
  syncContactMethods,
  syncContactMethodsWithSubtype,
} from '../components/ContactDetail/ContactMethodsManager';

// (removed unused MeetingID interface)

interface ContactDetailProps {
  setSelectedData?: (data: any) => void;
}

// Remove old FormData interface - using Contact type directly

const ContactDetail: React.FC<ContactDetailProps> = ({ setSelectedData }) => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  
  // Use unified data for single contact
  const { data: contact, loading: isLoading, error: contactError, refetch: refetchContact } = useContact(id || '', ['phones', 'emails']);
  const { data: allContacts } = useContacts();
  const { mutate: updateContactMutation } = useUnifiedMutation();
  const { mutate: deleteContactMutation } = useUnifiedMutation();
  
  const [notes, setNotes] = useState<Note[]>([]);
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [isLinkedInModalOpen, setIsLinkedInModalOpen] =
    useState<boolean>(false);
  const [currentContactIndex, setCurrentContactIndex] = useState<number>(-1);
  const [loadingEnhancement, setLoadingEnhancement] = useState(false);
  const [activeTab, setActiveTab] = useState<TabType>('details');
  const [enhancementResults, setEnhancementResults] = useState<
    EnhancementResult[]
  >([]);
  const [relationships, setRelationships] = useState<Relationship[]>([]);
  const [showInlineEnhancement, setShowInlineEnhancement] = useState(false);

  // Delete confirmation modal state
  const [deleteModal, setDeleteModal] = useState<{
    isOpen: boolean;
    contact: Contact | null;
    contactName: string;
    isDeleting: boolean;
    hasRelatedData: boolean;
  }>({
    isOpen: false,
    contact: null,
    contactName: '',
    isDeleting: false,
    hasRelatedData: false,
  });

  // Use sidebar context to manage sidebars state
  const _sidebarContext = useContext(SidebarContext) as any;
  const {
    detailsSidebarOpen,
    enhancementSidebarOpen,
    setDetailsSidebarOpen,
    setEnhancementSidebarOpen,
  } = _sidebarContext ?? {
    detailsSidebarOpen: false,
    enhancementSidebarOpen: false,
    setDetailsSidebarOpen: () => {},
    setEnhancementSidebarOpen: () => {},
  };

  // Contacts are now loaded via useContacts hook
  // No need for manual fetching

  // Find current contact index - Update when id or allContacts change
  useEffect(() => {
    if (allContacts && allContacts.length > 0 && id) {
      const index = allContacts.findIndex((c: Contact) => c.id === id);
      if (index !== currentContactIndex) {
        logger.debug('Updating contact index:', {
          id,
          oldIndex: currentContactIndex,
          newIndex: index,
        });
        setCurrentContactIndex(index);
      }
    }
  }, [allContacts, id, currentContactIndex]);

  // Contact data is now loaded via useContact hook
  // Update setSelectedData when contact changes
  useEffect(() => {
    if (contact) {
      setSelectedData?.(contact);
    }
  }, [contact, setSelectedData]);

  // Load notes for the current contact
  const loadNotes = useCallback(async () => {
    if (!contact?.id) return;

    try {
      const notesResult = await window.kg.invoke(
        'get-notes-by-contact-id',
        contact.id
      );
      if (Array.isArray(notesResult)) {
        setNotes(notesResult);
      }
    } catch (error) {
      logger.error('Error loading notes:', { error });
    }
  }, [contact?.id]);

  // Handle contact updates using unified data
  const handleUpdateContact = useCallback(
    async (updatedData: Partial<Contact>) => {
      if (!contact?.id) return;

      try {
        const result = await updateContactMutation({
          entityType: 'contact',
          operation: 'update',
          id: contact.id,
          data: updatedData
        });
        
        if (result) {
          await refetchContact();
          toast.success('Contact updated successfully');
        } else {
          toast.error('Failed to update contact');
        }
      } catch (error) {
        logger.error('Error updating contact:', { error });
        toast.error('Error updating contact');
      }
    },
    [contact?.id, updateContactMutation, refetchContact]
  );

  // Load notes when contact changes
  useEffect(() => {
    if (contact?.id) {
      loadNotes();
    }
  }, [contact?.id, loadNotes]);

  // Clear selected data when component unmounts
  useEffect(() => {
    return () => {
      setSelectedData?.(null);
    };
  }, [setSelectedData]);

  // Navigate between contacts
  const navigateToContact = useCallback(
    (direction: 'prev' | 'next') => {
      if (!allContacts || allContacts.length <= 1 || currentContactIndex === -1) {
        logger.debug('Navigation disabled:', {
          contactsLength: allContacts?.length || 0,
          currentIndex: currentContactIndex,
        });
        return;
      }

      let newIndex;
      if (direction === 'prev') {
        newIndex =
          currentContactIndex <= 0
            ? allContacts.length - 1
            : currentContactIndex - 1;
      } else {
        newIndex =
          currentContactIndex >= allContacts.length - 1
            ? 0
            : currentContactIndex + 1;
      }

      const nextContact = allContacts[newIndex];
      if (nextContact && nextContact.id) {
        logger.debug('Navigating contact', {
          direction,
          from: currentContactIndex,
          to: newIndex,
          contactId: nextContact.id,
        });
        navigate(`/contacts/${nextContact.id}`);
      } else {
        logger.error('Invalid contact at index:', { index: newIndex });
      }
    },
    [allContacts, currentContactIndex, navigate]
  );

  // Add keyboard navigation
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Only handle navigation if no modal is open and not typing in an input
      if (
        isEditModalOpen ||
        isLinkedInModalOpen ||
        (event.target as HTMLElement)?.tagName === 'INPUT' ||
        (event.target as HTMLElement)?.tagName === 'TEXTAREA'
      ) {
        return;
      }

      if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
        event.preventDefault();
        navigateToContact('prev');
      } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
        event.preventDefault();
        navigateToContact('next');
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [navigateToContact, isEditModalOpen, isLinkedInModalOpen]);

  // Enhanced LinkedIn enhancement with progress tracking
  const _handleOpenEnhancement = async () => {
    if (!contact) return;

    setLoadingEnhancement(true);
    setEnhancementSidebarOpen(true);

    try {
      logger.debug('Starting LinkedIn enhancement...', {
        windowApiAvailable: !!window.kg,
        invokeAvailable: typeof window.kg.invoke,
      });

      // Check if LinkedIn credentials are set
      // LinkedIn OAuth check through main process
      const credentialsSet = false; // OAuth status checked below
      logger.debug('Credentials set:', { credentialsSet });

      // If credentials not set, show the credential modal
      if (!credentialsSet) {
        logger.debug('Opening credentials modal');
        setIsLinkedInModalOpen(true);
        toast(
          'LinkedIn enhancement requires credentials. Please set up your LinkedIn credentials first.',
          {
            icon: 'ℹ️',
            duration: 5000,
          }
        );
        setLoadingEnhancement(false);
        return;
      }

      // Build search query from contact information
      const searchQuery =
        `${contact.first_name || ''} ${contact.last_name || ''} ${contact.company || ''}`.trim();
      logger.debug('Search query:', { searchQuery });

      // Call enhanced LinkedIn scraping
      logger.debug('Calling enhanced LinkedIn scraping...');
      const result = await window.kg.invoke('linkedin:scrapeProfileEnhanced', {
        query: searchQuery,
        options: {
          debug: false, // Set to true for debugging
          visible: false, // Set to true to see browser
        },
      });

      logger.debug('LinkedIn scraping result:', { result });

      if (result.success && result.data) {
        // Transform LinkedIn data to enhancement results
        const linkedInData = result.data;
        const newEnhancementResults: any[] = [];

        // Map LinkedIn fields to contact fields
        const fieldMappings = [
          { linkedin: 'title', contact: 'job_title', label: 'Job Title' },
          { linkedin: 'headline', contact: 'job_title', label: 'Job Title' },
          { linkedin: 'company.name', contact: 'company', label: 'Company' },
          { linkedin: 'location.name', contact: 'location', label: 'Location' },
          {
            linkedin: 'profileUrl',
            contact: 'linkedin',
            label: 'LinkedIn URL',
          },
        ];

        // Helper function to get nested object values
        const getNestedValue = (obj: any, path: string): any => {
          return path.split('.').reduce((current, key) => current?.[key], obj);
        };

        fieldMappings.forEach((mapping) => {
          const linkedInValue = getNestedValue(linkedInData, mapping.linkedin);
          const currentValue = getNestedValue(contact, mapping.contact);

          if (linkedInValue && linkedInValue !== currentValue) {
            newEnhancementResults.push({
              field: mapping.contact,
              oldValue: currentValue || null,
              newValue: linkedInValue,
              confidence: 0.85, // LinkedIn scraping has high confidence
            });
          }
        });

        setEnhancementResults(newEnhancementResults);
        toast.success(
          `Found ${newEnhancementResults.length} potential updates from LinkedIn!`
        );
      } else {
        // Fallback to basic enhancement if LinkedIn scraping fails
        logger.info(
          'LinkedIn scraping failed, falling back to basic enhancement'
        );
        // Basic fallback disabled; keep UI responsive without changes
        toast.error('LinkedIn enrichment failed; no fallback available');
      }
    } catch (error) {
      logger.error('Error enhancing contact:', { error });
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      toast.error(`Enhancement failed: ${errorMessage}`);
    } finally {
      setLoadingEnhancement(false);
    }
  };

  // Handle enhanced contact acceptance
  const handleAcceptEnhancement = (enhancedContact: Contact) => {
    if (!contact) return;

    // Enhanced contact information is automatically updated via unified data subscriptions
    logger.info('Contact enhancement accepted', { contactId: enhancedContact.id });

    // Save to backend (this would be an API call in a real app)
    toast.success('Contact enhanced successfully');
    setEnhancementSidebarOpen(false);
  };

  // Delete handlers
  const handleDeleteClick = () => {
    const contactName = contact
      ? `${contact.first_name || ''} ${contact.last_name || ''}`.trim() ||
        'Unnamed Contact'
      : 'Contact';

    setDeleteModal({
      isOpen: true,
      contact: contact,
      contactName: contactName,
      isDeleting: false,
      hasRelatedData: Boolean(notes.length > 0 || relationships.length > 0),
    });
  };

  const handleDeleteCancel = () => {
    setDeleteModal({
      isOpen: false,
      contact: null,
      contactName: '',
      isDeleting: false,
      hasRelatedData: false,
    });
  };

  const handleDeleteConfirm = async () => {
    if (!contact || !contact.id) {
      return;
    }

    setDeleteModal((prev) => ({ ...prev, isDeleting: true }));

    try {
      const result = await deleteContactMutation({
        entityType: 'contact',
        operation: 'delete',
        id: contact.id
      });
      
      if (!result) {
        throw new Error('Delete failed');
      }

      toast.success(
        `${contact.first_name} ${contact.last_name} has been deleted`
      );

      logger.info('Contact deleted successfully', {
        contactId: contact.id,
        contactName: `${contact.first_name} ${contact.last_name}`,
      });

      // Navigate back to contacts list
      navigate('/contacts');
    } catch (error) {
      logger.error('Failed to delete contact', {
        error: error instanceof Error ? error.message : 'Unknown error',
        contactId: contact.id,
      });

      // Keep modal open but stop loading state
      setDeleteModal((prev) => ({ ...prev, isDeleting: false }));
    }
  };

  // Loading and error states handled by unified data hooks
  if (isLoading) return <LoadingSpinner />;
  if (contactError) return <ErrorMessage message={contactError} />;
  if (!contact) {
    return (
      <div className="container mx-auto p-8">
        <div className="text-center">
          <p>Contact not found.</p>
          <Link
            to="/contacts"
            className="inline-block mt-4 px-4 py-2 bg-blue-600 text-white rounded"
          >
            <ArrowLeft className="inline mr-2" /> Back to Contacts
          </Link>
        </div>
      </div>
    );
  }

  const contactFullName =
    `${contact.first_name || ''} ${contact.last_name || ''}`.trim() ||
    'Unnamed Contact';

  // Format address if it exists
  const formattedAddress = contact?.address
    ? (contact.address as string).split(',').map((part: string) => part.trim())
    : [];

  return (
    <div
      className={`min-h-screen contact-detail-page ${enhancementSidebarOpen ? 'enhancement-sidebar-open' : ''}`}
    >
      <Toaster position="top-right" />
      <PageHeader
        title={contactFullName}
        description="Contact details and enrichment"
      />
      {/* Header */}
      <ContactDetailHeader
        contact={contact}
        currentContactIndex={currentContactIndex}
        totalContacts={allContacts?.length || 0}
        onNavigateContact={navigateToContact}
        isNavigationDisabled={
          !allContacts || allContacts.length <= 1 || currentContactIndex === -1
        }
      />

      {/* Main content area */}
      <div className="p-6 contact-detail-content">
        {/* Tabs navigation */}
        <ContactDetailTabs activeTab={activeTab} onTabChange={setActiveTab} />

        {/* Tab Content */}
        {activeTab === 'details' && (
          <ContactDetailsTab
            contact={contact}
            onEdit={() => setIsEditModalOpen(true)}
            onDelete={handleDeleteClick}
            onEnhance={() => setEnhancementSidebarOpen(true)}
            loadingEnhancement={loadingEnhancement}
          />
        )}

        {activeTab === 'notes' && (
          <ContactNotesTab
            contact={contact}
            notes={notes}
            onNotesUpdate={loadNotes}
          />
        )}

        {activeTab === 'enrichment' && (
          <ContactEnhancementTab
            contact={contact}
            onContactUpdate={refetchContact}
          />
        )}
      </div>

      {/* Contact Details Sidebar */}
      <ContactDetailsSidebar
        open={detailsSidebarOpen}
        onClose={() => setDetailsSidebarOpen(false)}
        contact={contact}
      />

      {/* Enhanced Contact Enhancement Sidebar */}
      <EnhancedEnhancementSidebar
        open={enhancementSidebarOpen}
        onClose={() => setEnhancementSidebarOpen(false)}
        contact={contact}
        enrichedContact={contact}
        enhancementResults={enhancementResults}
        relationships={relationships}
        loading={loadingEnhancement}
        onAccept={handleAcceptEnhancement}
        onReject={() => {
          toast.success('Enhancement rejected');
          setEnhancementSidebarOpen(false);
        }}
        onViewGraph={() => {
          logger.debug('View graph clicked');
          toast.success('Opening relationship graph...');
        }}
        onSaveRelationship={(id) => toast.success(`Saved relationship: ${id}`)}
        onIgnoreRelationship={(id) =>
          toast.success(`Ignored relationship: ${id}`)
        }
        autoEnhance={true} // Enable auto-enhancement when sidebar opens
      />
      {/* Edit modal */}
      {isEditModalOpen && contact && (
        <StreamlinedContactModal
          open={isEditModalOpen}
          onOpenChange={(open) => setIsEditModalOpen(open)}
          onSuccess={(result) => {
            logger.info('Contact updated successfully', { result });
            setIsEditModalOpen(false);
            // Refresh contact data
            if (id) {
              refetchContact();
            }
          }}
          mode="simple"
          isEditMode={true}
          contactId={contact.id}
          initialData={{
            firstName: contact.first_name,
            lastName: contact.last_name,
            jobTitle: contact.job_title || undefined,
            company: contact.company || undefined,
            notes: contact.notes || undefined,
            emails: contact.emails?.map((e: any) => ({ value: e.email, isPrimary: e.is_primary })) || [],
            phones: contact.phones?.map((p: any) => ({ value: p.phone, isPrimary: p.is_primary })) || [],
            linkedinUrl: contact.linkedin || undefined
          }}
        />
      )}

      {/* LinkedIn credentials modal removed - using public scraping only */}

      {/* Delete Confirmation Modal */}
      <ContactDeleteModal
        deleteModal={deleteModal}
        onClose={handleDeleteCancel}
        onConfirm={handleDeleteConfirm}
      />
    </div>
  );
};

export default ContactDetail;
