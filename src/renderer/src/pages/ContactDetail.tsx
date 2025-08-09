import React, { useState, useEffect, useContext, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Edit,
  Trash,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Mail,
  Phone,
  Building,
  UserCircle,
  MapPin,
  Tag,
  Video,
  Calendar,
} from 'lucide-react';
import type {
  Contact,
  Note,
  EnhancementResult,
  Relationship,
} from '../types/contacts';
import { mapDBContactToUIContact } from '../types/contacts';
import { EditContactModal } from '../components/EditContactModal';
// LinkedInCredentialsModal removed - using public scraping only
import { Button } from '../components/ui/button';
import ConfirmationModal from '../components/ui/ConfirmationModal';
import { Toaster, toast } from 'react-hot-toast';
import { enhanceContact } from '../utils/contactEnhancement';
import { ContactDetailsSidebar } from '../components/SidePanel';
import EnhancedEnhancementSidebar from '../components/ContactEnhancement/EnhancedEnhancementSidebar';
import InlineEnhancementView from '../components/ContactEnhancement/InlineEnhancementView';
import { EnrichmentHistoryPanel } from '../components/ContactEnrichment/EnrichmentHistoryPanel';
import { SidebarContext } from '../App';
import '../styles/ContactDetail.css';
import '../styles/ContactDetailPage.css';
import { LinkedInEnhancementService } from '../services/LinkedInEnhancementService';
import { sanitizeContactsForLog } from '../../../utils/piiSanitizer';
import { logger } from '../utils/logger';

// (removed unused MeetingID interface)

interface ContactDetailProps {
  setSelectedData?: (data: any) => void;
}

// Remove old FormData interface - using Contact type directly

// Helper function to synchronize contact methods
const syncContactMethods = async (
  contactId: string,
  methodType: string,
  newValues: string[],
  defaultSubtype: string
) => {
  try {
    // Get existing contact methods of this type
    logger.info(
      `Getting existing ${methodType} methods for contact ${contactId}`
    );
    const existingResult = await window.api.invoke(
      'contact:getContactMethods',
      contactId,
      methodType
    );
    logger.info(`Existing ${methodType} methods result:`, existingResult);
    const existingMethods = existingResult?.success ? existingResult.data : [];

    // Remove contact methods that are no longer in the new values
    for (const existing of existingMethods) {
      if (!newValues.includes(existing.value)) {
        logger.info(`Removing ${methodType} method:`, existing);
        const removeResult = await window.api.invoke(
          'contact:removeContactMethod',
          existing.id
        );
        logger.info(`Remove ${methodType} result:`, removeResult);

        if (!removeResult?.success) {
          throw new Error(
            `Failed to remove ${methodType}: ${removeResult?.error || removeResult?.message || 'Unknown error'}`
          );
        }
      }
    }

    // Add new contact methods that don't exist yet
    for (let i = 0; i < newValues.length; i++) {
      const value = newValues[i];
      const exists = existingMethods.some(
        (existing: any) => existing.value === value
      );

      if (!exists) {
        logger.info(`Adding new ${methodType}:`, {
          value,
          is_primary: i === 0,
        });
        const addResult = await window.api.invoke(
          'contact:addContactMethod',
          contactId,
          {
            method_type: methodType,
            subtype: defaultSubtype,
            value: value,
            is_primary: i === 0, // First item is primary
          }
        );
        logger.info(`Add ${methodType} result:`, addResult);

        if (!addResult?.success) {
          throw new Error(
            `Failed to add ${methodType}: ${addResult?.error || addResult?.message || 'Unknown error'}`
          );
        }
      } else {
        // Update primary status if needed
        const existingMethod = existingMethods.find(
          (existing: any) => existing.value === value
        );
        const shouldBePrimary = i === 0;

        if (existingMethod && existingMethod.is_primary !== shouldBePrimary) {
          logger.info(`Updating ${methodType} primary status:`, {
            id: existingMethod.id,
            is_primary: shouldBePrimary,
          });
          const updateResult = await window.api.invoke(
            'contact:updateContactMethod',
            existingMethod.id,
            {
              is_primary: shouldBePrimary,
            }
          );
          logger.info(`Update ${methodType} result:`, updateResult);

          if (!updateResult?.success) {
            throw new Error(
              `Failed to update ${methodType} primary status: ${updateResult?.error || updateResult?.message || 'Unknown error'}`
            );
          }
        }
      }
    }
  } catch (error) {
    logger.error(`Error syncing ${methodType} methods:`, { error });
    throw error;
  }
};

// Helper function for contact methods with custom subtypes (like meetings)
const syncContactMethodsWithSubtype = async (
  contactId: string,
  methodType: string,
  newValues: Array<{ value: string; subtype: string }>
) => {
  try {
    // Get existing contact methods of this type
    const existingResult = await window.api.invoke(
      'contact:getContactMethods',
      contactId,
      methodType
    );
    const existingMethods = existingResult?.success ? existingResult.data : [];

    // Remove contact methods that are no longer in the new values
    for (const existing of existingMethods) {
      const stillExists = newValues.some((nv) => nv.value === existing.value);
      if (!stillExists) {
        await window.api.invoke('contact:removeContactMethod', existing.id);
      }
    }

    // Add new contact methods that don't exist yet
    for (let i = 0; i < newValues.length; i++) {
      const { value, subtype } = newValues[i];
      const exists = existingMethods.some(
        (existing: any) => existing.value === value
      );

      if (!exists) {
        await window.api.invoke('contact:addContactMethod', contactId, {
          method_type: methodType,
          subtype: subtype,
          value: value,
          is_primary: i === 0, // First item is primary
        });
      } else {
        // Update existing method if needed
        const existingMethod = existingMethods.find(
          (existing: any) => existing.value === value
        );
        const shouldBePrimary = i === 0;

        if (
          existingMethod &&
          (existingMethod.is_primary !== shouldBePrimary ||
            existingMethod.subtype !== subtype)
        ) {
          await window.api.invoke(
            'contact:updateContactMethod',
            existingMethod.id,
            {
              is_primary: shouldBePrimary,
              subtype: subtype,
            }
          );
        }
      }
    }
  } catch (error) {
    logger.error(`Error syncing ${methodType} methods with subtype:`, {
      error,
    });
    throw error;
  }
};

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
  const [activeTab, setActiveTab] = useState<
    'details' | 'notes' | 'enrichment'
  >('details');
  const [enhancementResults, setEnhancementResults] = useState<
    EnhancementResult[]
  >([]);
  const [relationships, setRelationships] = useState<Relationship[]>([]);
  const [showInlineEnhancement, setShowInlineEnhancement] = useState(false);

  // Delete confirmation modal state
  const [deleteModal, setDeleteModal] = useState<{
    isOpen: boolean;
    isDeleting: boolean;
  }>({
    isOpen: false,
    isDeleting: false,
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

  // Load contact details
  useEffect(() => {
    const loadContactDetails = async () => {
      setIsLoading(true);
      try {
        if (!id) return;

        const contactResult = await window.api.invoke('contact:getById', id);

        // Handle ServiceResult format
        if (
          contactResult &&
          typeof contactResult === 'object' &&
          'success' in contactResult
        ) {
          if (contactResult.success && contactResult.data) {
            const mappedContact = mapDBContactToUIContact(contactResult.data);
            logger.info('Contact loaded:', {
              id,
              rawData: contactResult.data,
              mappedContact,
              emails: mappedContact.emails,
              email: mappedContact.email,
            });
            setContact(mappedContact);
            setSelectedData?.(mappedContact);
          } else {
            throw new Error(contactResult.message || 'Failed to load contact');
          }
        } else if (contactResult) {
          // Fallback for raw contact data
          const mappedContact = mapDBContactToUIContact(contactResult);
          logger.info('Contact loaded (fallback):', { id, mappedContact });
          setContact(mappedContact);
          setSelectedData?.(mappedContact);
        }

        // Get notes for this contact
        const notesResult = await window.api.invoke(
          'get-notes-by-contact-id',
          id
        );
        if (Array.isArray(notesResult)) {
          setNotes(notesResult);
        }
      } catch (error) {
        logger.error('Error loading contact details:', { error });
      } finally {
        setIsLoading(false);
      }
    };

    if (id) {
      loadContactDetails();
    }
  }, [id, setSelectedData]);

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
        const basicResult = await enhanceContact(contact.id, contact);

        if (basicResult.success) {
          if (basicResult.data?.changes) {
            setEnhancementResults(basicResult.data.changes);
          }
          if (basicResult.data?.relationships) {
            setRelationships(basicResult.data.relationships);
          }
        } else {
          throw new Error(basicResult.message || 'Enhancement failed');
        }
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

  // Handle contact update - unified format only
  const handleUpdateContact = async (contactData: Partial<Contact>) => {
    try {
      if (!contact || !contact.id) {
        toast.error('Cannot update - contact data is missing');
        return;
      }

      // Add timestamp to the contact data
      const updatedContactData: Partial<Contact> = {
        ...contactData,
        updated_at: new Date().toISOString(),
      };

      // Optimistically update the contact in state, preserving tags
      setContact((prev) =>
        prev
          ? ({
              ...prev,
              ...updatedContactData,
              tags: prev.tags, // Preserve existing tags
            } as Contact)
          : null
      );
      setIsEditModalOpen(false);

      try {
        // Log the data being sent
        logger.info('Updating contact with data:', {
          contactId: contact.id,
          contactData: updatedContactData,
        });

        // Send update for core contact data
        const result = await window.api.invoke(
          'contact:update',
          contact.id,
          updatedContactData
        );

        if (result && result.success) {
          try {
            // Log before syncing contact methods
            logger.info('Syncing contact methods:', {
              emails: contactData.emails,
              phones: contactData.phones,
              meetings: contactData.meeting_ids,
            });

            // Synchronize all contact methods in order
            // Extract email and phone strings from Contact objects
            const emailsToSync = (contactData.emails || [])
              .map((email) => (typeof email === 'string' ? email : email.email))
              .filter((email) => email && email.trim().length > 0);
            const phonesToSync = (contactData.phones || [])
              .map((phone) => (typeof phone === 'string' ? phone : phone.phone))
              .filter((phone) => phone && phone.trim().length > 0);

            logger.info('About to sync contact methods:', {
              emailsToSync,
              phonesToSync,
              originalEmails: contactData.emails,
              originalPhones: contactData.phones,
            });

            await syncContactMethods(contact.id, 'email', emailsToSync, 'work');
            await syncContactMethods(contact.id, 'phone', phonesToSync, 'work');

            // Handle meeting IDs - unified format
            if (contactData.meeting_ids && contactData.meeting_ids.length > 0) {
              const meetingValues = contactData.meeting_ids.map((m) => ({
                value: m.meeting_id,
                subtype:
                  m.platform === 'google_meet' ? 'google_meet' : m.platform, // Map back to DB format
              }));
              await syncContactMethodsWithSubtype(
                contact.id,
                'meeting',
                meetingValues
              );
            } else {
              await syncContactMethods(contact.id, 'meeting', [], 'zoom');
            }
          } catch (syncError) {
            logger.error('Error syncing contact methods:', { syncError });
            toast.error('Failed to update contact methods. Please try again.');

            // Reload contact to revert optimistic updates
            const reloadResult = await window.api.invoke(
              'contact:getById',
              contact.id
            );
            if (reloadResult?.success && reloadResult.data) {
              setContact(mapDBContactToUIContact(reloadResult.data));
            }
            return;
          }

          toast.success('Contact updated successfully');

          // Small delay to ensure database operations are committed
          await new Promise((resolve) => setTimeout(resolve, 100));

          // Reload the contact to get the latest data
          const updatedContactResult = await window.api.invoke(
            'contact:getById',
            contact.id
          );
          if (updatedContactResult?.success && updatedContactResult.data) {
            setContact(mapDBContactToUIContact(updatedContactResult.data));
            // Update the contacts list
            if (contacts.length > 0) {
              setContacts((prevContacts) =>
                prevContacts.map((c) =>
                  c.id === contact.id
                    ? mapDBContactToUIContact(updatedContactResult.data!)
                    : c
                )
              );
            }
          }
        } else {
          logger.error('API returned error:', {
            result,
            contactData,
            contactId: contact.id,
          });
          toast.error(
            `Failed to update contact: ${result.error || result.message || 'Unknown error'}`
          );
        }
      } catch (apiError) {
        logger.error('API error:', { error: apiError });
        toast.error('Error updating contact');
      }
    } catch (error) {
      logger.error('Error updating contact:', { error });
      toast.error('Error updating contact');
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
    setDeleteModal({
      isOpen: true,
      isDeleting: false,
    });
  };

  const handleDeleteCancel = () => {
    setDeleteModal({
      isOpen: false,
      isDeleting: false,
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
      {/* Header */}
      <div className="p-4 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
        <div className="flex items-center justify-between">
          <div className="flex flex-col">
            <div className="flex items-center space-x-4">
              <Link
                to="/contacts"
                className="text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200 p-1"
              >
                <ArrowLeft size={18} />
              </Link>
              <h1 className="text-lg font-semibold text-gray-900 dark:text-white">
                {contactFullName}
              </h1>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                logger.debug('Prev button clicked:', {
                  contacts: contacts.length,
                  currentIndex: currentContactIndex,
                });
                navigateToContact('prev');
              }}
              disabled={contacts.length <= 1 || currentContactIndex === -1}
              className="text-gray-700 dark:text-gray-300 h-8 px-2"
              title={`Previous contact (${currentContactIndex > 0 ? currentContactIndex : contacts.length}/${contacts.length})`}
            >
              <ChevronLeft size={16} />
            </Button>

            {/* Show current position and debug info */}
            {contacts.length > 1 && currentContactIndex !== -1 && (
              <span className="text-xs text-gray-500 dark:text-gray-400 min-w-[3rem] text-center">
                {currentContactIndex + 1} / {contacts.length}
              </span>
            )}

            {/* Debug info when buttons are disabled */}
            {(contacts.length <= 1 || currentContactIndex === -1) && (
              <span className="text-xs text-red-500 dark:text-red-400 min-w-[8rem] text-center">
                Nav disabled:{' '}
                {contacts.length <= 1 ? 'few contacts' : 'no index'}
              </span>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                logger.debug('Next button clicked:', {
                  contacts: contacts.length,
                  currentIndex: currentContactIndex,
                });
                navigateToContact('next');
              }}
              disabled={contacts.length <= 1 || currentContactIndex === -1}
              className="text-gray-700 dark:text-gray-300 h-8 px-2"
              title={`Next contact (${currentContactIndex < contacts.length - 1 ? currentContactIndex + 2 : 1}/${contacts.length})`}
            >
              <ChevronRight size={16} />
            </Button>
          </div>
        </div>
      </div>

      {/* Main content area */}
      <div className="p-6 contact-detail-content">
        {/* Tabs navigation */}
        <div className="contact-tabs">
          <button
            onClick={() => setActiveTab('details')}
            className={`contact-tab ${activeTab === 'details' ? 'active' : ''}`}
          >
            Contact
          </button>
          <button
            onClick={() => setActiveTab('notes')}
            className={`contact-tab ${activeTab === 'notes' ? 'active' : ''}`}
          >
            Notes
          </button>
          <button
            onClick={() => setActiveTab('enrichment')}
            className={`contact-tab ${activeTab === 'enrichment' ? 'active' : ''}`}
          >
            Enrichment History
          </button>
        </div>

        {activeTab === 'details' && (
          <div
            className={`contact-information-section ${document.documentElement.classList.contains('dark') ? 'dark' : ''}`}
          >
            <div className="contact-actions">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowInlineEnhancement(true)}
                className="flex items-center gap-2 bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100 dark:bg-blue-950 dark:border-blue-800 dark:text-blue-300 dark:hover:bg-blue-900"
              >
                <Sparkles size={16} />
                <span>Enhance</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsEditModalOpen(true)}
                className="flex items-center gap-2"
              >
                <Edit size={16} />
                <span>Edit</span>
              </Button>
              <Button 
                variant="destructive"
                size="sm"
                type="button"
                onClick={handleDeleteClick}
                className="flex items-center gap-2"
              >
                <Trash size={16} />
                <span tabIndex={0}>Delete</span>
              </Button>
            </div>

            {/* Inline Enhancement View */}
            {showInlineEnhancement && (
              <InlineEnhancementView
                contact={contact}
                onApplyChanges={async (changes) => {
                  try {
                    // Apply the changes to the contact
                    const updatedContact = { ...contact, ...changes };
                    setContact(updatedContact);

                    // Save changes to backend
                    const result = await window.api.invoke(
                      'contact:update',
                      contact.id,
                      changes
                    );
                    if (result.success) {
                      toast.success('Contact enhanced successfully');
                      setShowInlineEnhancement(false);

                      // Reload contact to get latest data
                      const reloadResult = await window.api.invoke(
                        'contact:getById',
                        contact.id
                      );
                      if (reloadResult?.success && reloadResult.data) {
                        setContact(mapDBContactToUIContact(reloadResult.data));
                      }
                    } else {
                      toast.error('Failed to save changes');
                    }
                  } catch (error) {
                    toast.error('Error applying changes');
                    logger.error('Error applying enhancement changes:', {
                      error,
                    });
                  }
                }}
                onCancel={() => setShowInlineEnhancement(false)}
              />
            )}

            <h2 className="contact-section-title mb-4">Contact information</h2>

            <div className="contact-information-grid">
              {/* Email field */}
              <div className="contact-field">
                <div className="contact-field-label">
                  <Mail
                    size={14}
                    className="mr-2 text-gray-500 dark:text-gray-400"
                  />
                  <span>
                    Email
                    {contact.emails && contact.emails.length > 1 ? 's' : ''}
                  </span>
                </div>
                <div className="contact-field-value">
                  {contact.emails && contact.emails.length > 0 ? (
                    <div className="space-y-1">
                      {contact.emails.map((emailObj, index) => (
                        <div
                          key={emailObj.id || index}
                          className="flex items-center gap-2"
                        >
                          <a
                            href={`mailto:${emailObj.email}`}
                            className="contact-field-value email text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300"
                          >
                            {emailObj.email}
                          </a>
                          {/* Email type badge */}
                          {emailObj.type && (
                            <span className="px-2 py-0.5 text-xs bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400 rounded-full">
                              {String(emailObj.type).charAt(0).toUpperCase() +
                                String(emailObj.type).slice(1)}
                            </span>
                          )}
                          {emailObj.is_primary && (
                            <span className="px-2 py-0.5 text-xs bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200 rounded-full">
                              Primary
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : contact.email ? (
                    <a
                      href={`mailto:${contact.email}`}
                      className="contact-field-value email text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300"
                    >
                      {contact.email}
                    </a>
                  ) : (
                    <span className="text-gray-500 dark:text-gray-400">
                      No email
                    </span>
                  )}
                </div>
              </div>

              {/* Phone field */}
              <div className="contact-field">
                <div className="contact-field-label">
                  <Phone
                    size={14}
                    className="mr-2 text-gray-500 dark:text-gray-400"
                  />
                  <span>
                    Phone
                    {contact.phones && contact.phones.length > 1 ? 's' : ''}
                  </span>
                </div>
                <div className="contact-field-value">
                  {contact.phones && contact.phones.length > 0 ? (
                    <div className="space-y-1">
                      {contact.phones.map((phoneObj, index) => (
                        <div
                          key={phoneObj.id || index}
                          className="flex items-center gap-2"
                        >
                          <a
                            href={`tel:${phoneObj.phone}`}
                            className="contact-field-value phone text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300"
                          >
                            {phoneObj.phone}
                          </a>
                          {phoneObj.is_primary && (
                            <span className="px-2 py-0.5 text-xs bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200 rounded-full">
                              Primary
                            </span>
                          )}
                          {phoneObj.type && phoneObj.type !== 'other' && (
                            <span className="px-2 py-0.5 text-xs bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400 rounded-full">
                              {String(phoneObj.type).charAt(0).toUpperCase() +
                                String(phoneObj.type).slice(1)}
                            </span>
                          )}
                          {phoneObj.is_whatsapp && (
                            <span className="px-2 py-0.5 text-xs bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200 rounded-full">
                              WhatsApp
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : contact.phone ? (
                    <a
                      href={`tel:${contact.phone}`}
                      className="contact-field-value phone text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300"
                    >
                      {contact.phone}
                    </a>
                  ) : (
                    <span className="text-gray-500 dark:text-gray-400">
                      No phone
                    </span>
                  )}
                </div>
              </div>

              {/* Meeting IDs field */}
              {contact.meeting_ids && contact.meeting_ids.length > 0 && (
                <div className="contact-field col-span-2">
                  <div className="contact-field-label">
                    <Video
                      size={14}
                      className="mr-2 text-gray-500 dark:text-gray-400"
                    />
                    <span>
                      Meeting{contact.meeting_ids.length > 1 ? 's' : ''}
                    </span>
                  </div>
                  <div className="contact-field-value">
                    <div className="space-y-1">
                      {contact.meeting_ids.map((meetingObj, index) => (
                        <div
                          key={meetingObj.id || index}
                          className="flex items-center gap-2"
                        >
                          <div className="flex items-center gap-2">
                            <Calendar size={12} className="text-gray-400" />
                            <span className="font-mono text-sm">
                              {meetingObj.meeting_id}
                            </span>
                          </div>
                          {meetingObj.is_primary && (
                            <span className="px-2 py-0.5 text-xs bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200 rounded-full">
                              Primary
                            </span>
                          )}
                          <span className="px-2 py-0.5 text-xs bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200 rounded-full">
                            {(() => {
                              const p = String(meetingObj.platform);
                              if (p === 'zoom') return 'Zoom';
                              if (p === 'google_meet') return 'Google_meet';
                              return p.charAt(0).toUpperCase() + p.slice(1);
                            })()}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Company field */}
              <div className="contact-field">
                <div className="contact-field-label">
                  <Building
                    size={14}
                    className="mr-2 text-gray-500 dark:text-gray-400"
                  />
                  <span>Company</span>
                </div>
                <div className="contact-field-value">
                  {contact.company || 'No company'}
                </div>
              </div>

              {/* Job title field */}
              <div className="contact-field">
                <div className="contact-field-label">
                  <UserCircle
                    size={14}
                    className="mr-2 text-gray-500 dark:text-gray-400"
                  />
                  <span>Job title</span>
                </div>
                <div className="contact-field-value">
                  {contact.job_title || 'No job title'}
                </div>
              </div>

              {/* Address field */}
              {formattedAddress.length > 0 && (
                <div className="contact-field col-span-2">
                  <div className="contact-field-label">
                    <MapPin
                      size={14}
                      className="mr-2 text-gray-500 dark:text-gray-400"
                    />
                    <span>Business address</span>
                  </div>
                  <div className="contact-address-value">
                    {formattedAddress.map((line, index) => (
                      <span
                        key={index}
                        className={
                          index === 0 ? 'text-blue-600 dark:text-blue-400' : ''
                        }
                      >
                        {line}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Tags field */}
              {contact.tags && contact.tags.length > 0 && (
                <div className="contact-field col-span-2">
                  <div className="contact-field-label">
                    <Tag
                      size={14}
                      className="mr-2 text-gray-500 dark:text-gray-400"
                    />
                    <span>Tags</span>
                  </div>
                  <div className="contact-tags-container">
                    {contact.tags.map((tag, index) => (
                      <span key={index} className="contact-tag">
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'notes' && (
          <div
            className={`contact-information-section ${document.documentElement.classList.contains('dark') ? 'dark' : ''}`}
          >
            <div className="flex justify-between items-center mb-6">
              <h2 className="contact-section-title">Notes</h2>
              <Button
                variant="default"
                size="sm"
                className="bg-blue-600 hover:bg-blue-700 text-white"
              >
                Add Note
              </Button>
            </div>
            {notes.length > 0 ? (
              <div className="notes-container">
                {notes.map((note) => (
                  <div key={note.id} className="note-item">
                    <p className="note-content">{note.content}</p>
                    <p className="note-timestamp">
                      {new Date(note.created_at).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-notes">
                No notes available for this contact.
              </div>
            )}
          </div>
        )}

        {activeTab === 'enrichment' && (
          <div
            className={`contact-information-section ${document.documentElement.classList.contains('dark') ? 'dark' : ''}`}
          >
            <EnrichmentHistoryPanel contactId={contact.id} className="mt-4" />
          </div>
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
          open={isEditModalOpen}
          onOpenChange={(open) => setIsEditModalOpen(open)}
          onSubmit={handleUpdateContact}
          contact={contact}
        />
      )}

      {/* LinkedIn credentials modal removed - using public scraping only */}

      {/* Delete Confirmation Modal */}
        <ConfirmationModal
        isOpen={deleteModal.isOpen}
        onClose={handleDeleteCancel}
        onConfirm={handleDeleteConfirm}
        title="Delete Contact"
        message={
          contact
            ? ((contact.first_name?.trim() || contact.last_name?.trim())
                ? `Are you sure you want to delete ${contact.first_name} ${contact.last_name}? This action cannot be undone and will remove all associated data including notes, relationships, and contact methods.`
                : 'Are you sure you want to delete this contact? This action cannot be undone.')
            : 'Are you sure you want to delete this contact? This action cannot be undone.'
        }
        confirmText="Delete Contact"
        cancelText="Cancel"
        variant="danger"
        isLoading={deleteModal.isDeleting}
      />
    </div>
  );
};

export default ContactDetail;
