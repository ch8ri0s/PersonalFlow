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
import { EditContactModal } from '../components/EditContactModal';
import { Toaster, toast } from 'react-hot-toast';
// import { enhanceContact } from '../utils/contactEnhancement';
import { ContactDetailsSidebar } from '../components/SidePanel';
import EnhancedEnhancementSidebar from '../components/ContactEnhancement/EnhancedEnhancementSidebar';
import { SidebarContext } from '../App';
import '../styles/ContactDetail.css';
import '../styles/ContactDetailPage.css';
import { LinkedInEnhancementService } from '../services/LinkedInEnhancementService';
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
  const [contact, setContact] = useState<Contact | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [isLinkedInModalOpen, setIsLinkedInModalOpen] =
    useState<boolean>(false);
  const [contacts, setContacts] = useState<Contact[]>([]);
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

  // Get all contacts for navigation
  useEffect(() => {
    const fetchContacts = async () => {
      try {
        logger.debug('Fetching contacts for navigation...');
        const result = await window.api.invoke('contact:getAll');
        logger.debug('Raw API result:', {
          success: result ? 'response received' : 'no response',
          type: typeof result,
          isArray: Array.isArray(result),
          hasData: result && 'data' in result,
          hasSuccess: result && 'success' in result,
        });

        let contactsArray: any[] = [];

        // Handle different response formats
        if (Array.isArray(result)) {
          // Direct array response
          contactsArray = result;
          logger.debug('Using direct array format');
        } else if (
          result &&
          typeof result === 'object' &&
          'success' in result
        ) {
          // SystemResponse format
          const systemResponse = result as {
            success: boolean;
            data?: any;
            message?: string;
          };
          if (systemResponse.success && Array.isArray(systemResponse.data)) {
            contactsArray = systemResponse.data;
            logger.debug('Using SystemResponse format');
          } else {
            logger.error('API returned error:', {
              message: systemResponse.message,
            });
            return;
          }
        } else if (
          result &&
          typeof result === 'object' &&
          'contacts' in result
        ) {
          // Legacy format with contacts property
          contactsArray = (result as any).contacts || [];
          logger.debug('Using legacy format');
        } else {
          logger.error('Unexpected API response format:', {
            hasResult: !!result,
            resultType: typeof result,
          });
          return;
        }

        logger.debug('Extracted contacts array:', {
          contactCount: contactsArray.length,
          sanitizedContacts: sanitizeContactsForLog(contactsArray.slice(0, 3)), // Only log first 3 for brevity
        });

        if (contactsArray.length === 0) {
          logger.warn('No contacts found in API response');
          setContacts([]);
          return;
        }

        const mappedContacts = contactsArray.map(mapDBContactToUIContact);
        logger.debug('Mapped contacts:', {
          mappedCount: mappedContacts.length,
          sampleMappedContacts: sanitizeContactsForLog(
            mappedContacts.slice(0, 2)
          ),
        });
        setContacts(mappedContacts);

        logger.debug('Contacts loaded:', {
          count: mappedContacts.length,
          currentId: id,
        });

        // Set current contact index after contacts are loaded
        if (id && mappedContacts.length > 0) {
          const index = mappedContacts.findIndex((c: Contact) => c.id === id);
          logger.debug('Setting current contact index:', {
            id,
            index,
            found: index !== -1,
          });
          setCurrentContactIndex(index);
        }
      } catch (error) {
        logger.error('Error loading contacts:', {
          error: error instanceof Error ? error.message : String(error),
          stack: error instanceof Error ? error.stack : undefined,
        });
      }
    };
    fetchContacts();
  }, [id]); // Add id as dependency to re-fetch when contact changes

  // Find current contact index - Update when id or contacts change
  useEffect(() => {
    if (contacts.length > 0 && id) {
      const index = contacts.findIndex((c) => c.id === id);
      if (index !== currentContactIndex) {
        logger.debug('Updating contact index:', {
          id,
          oldIndex: currentContactIndex,
          newIndex: index,
        });
        setCurrentContactIndex(index);
      }
    }
  }, [contacts, id, currentContactIndex]);

  // Load contact data
  const loadContact = useCallback(async () => {
    if (!id) return;

    try {
      setIsLoading(true);
      const result = await window.api.invoke('contact:getById', id);
      if (result?.success && result.data) {
        const mappedContact = mapDBContactToUIContact(result.data);
        setContact(mappedContact);
        setSelectedData?.(mappedContact);
      }
    } catch (error) {
      logger.error('Error reloading contact:', { error });
    } finally {
      setIsLoading(false);
    }
  }, [id, setSelectedData]);

  // Load notes for the current contact
  const loadNotes = useCallback(async () => {
    if (!contact?.id) return;

    try {
      const notesResult = await window.api.invoke(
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

  // Handle contact updates
  const handleUpdateContact = useCallback(
    async (updatedData: Partial<Contact>) => {
      if (!contact?.id) return;

      try {
        const result = await window.api.invoke(
          'contact:update',
          contact.id,
          updatedData
        );
        if (result?.success) {
          await loadContact();
          toast.success('Contact updated successfully');
        } else {
          toast.error('Failed to update contact');
        }
      } catch (error) {
        logger.error('Error updating contact:', { error });
        toast.error('Error updating contact');
      }
    },
    [contact?.id, loadContact]
  );

  // Load contact data on mount and when ID changes
  useEffect(() => {
    if (id) {
      // call inside effect without referencing functions in dependency to avoid pre-declaration warnings
      (async () => {
        await Promise.all([loadContact(), loadNotes()]);
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Clear selected data when component unmounts
  useEffect(() => {
    return () => {
      setSelectedData?.(null);
    };
  }, [setSelectedData]);

  // Navigate between contacts
  const navigateToContact = useCallback(
    (direction: 'prev' | 'next') => {
      if (contacts.length <= 1 || currentContactIndex === -1) {
        logger.debug('Navigation disabled:', {
          contactsLength: contacts.length,
          currentIndex: currentContactIndex,
        });
        return;
      }

      let newIndex;
      if (direction === 'prev') {
        newIndex =
          currentContactIndex <= 0
            ? contacts.length - 1
            : currentContactIndex - 1;
      } else {
        newIndex =
          currentContactIndex >= contacts.length - 1
            ? 0
            : currentContactIndex + 1;
      }

      const nextContact = contacts[newIndex];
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
    [contacts, currentContactIndex, navigate]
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
        windowApiAvailable: !!window.api,
        invokeAvailable: typeof window.api.invoke,
      });

      // Check if LinkedIn credentials are set
      const credentialsSet =
        await LinkedInEnhancementService.areCredentialsSet();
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
      const result = await window.api.invoke('linkedin:scrapeProfileEnhanced', {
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

    // Update the contact with enhanced information
    setContact(enhancedContact);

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
      const response = await window.api.invoke('contact:delete', contact.id);
      if (!response.success) {
        const errorMsg = response.error || 'Unknown error';
        toast.error(`Failed to delete contact: ${errorMsg}`);
        throw new Error(errorMsg);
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

  // Loading state
  if (isLoading) {
    return (
      <div className="container mx-auto p-8">
        <div className="text-center">
          <p>Loading contact details...</p>
        </div>
      </div>
    );
  }

  // Not found state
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
        totalContacts={contacts.length}
        onNavigateContact={navigateToContact}
        isNavigationDisabled={
          contacts.length <= 1 || currentContactIndex === -1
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
            onContactUpdate={loadContact}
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
      {isEditModalOpen && (
        <EditContactModal
          contact={contact as any}
          open={isEditModalOpen}
          onOpenChange={(open) => setIsEditModalOpen(open)}
          onSubmit={handleUpdateContact as any}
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
