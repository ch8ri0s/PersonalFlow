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
  Linkedin
} from 'lucide-react';
import type { Contact, Note, EnhancementResult, Relationship } from '../types/Contacts';
import { mapDBContactToUIContact } from '../types/Contacts';
import type { ServiceResult } from '../../../types/services';
import { EditContactModal } from '../components/EditContactModal';
import { LinkedInCredentialsModal } from '../components/LinkedInCredentialsModal';
import { Button } from '../components/ui/button';
import { Toaster, toast } from 'react-hot-toast';
import { enhanceContact } from '../utils/ContactEnhancement';
import { 
  ContactDetailsSidebar 
} from '../components/SidePanel';
import EnhancedEnhancementSidebar from '../components/ContactEnhancement/EnhancedEnhancementSidebar';
import { SidebarContext } from '../App';
import '../styles/ContactDetail.css';
import '../styles/ContactDetailPage.css';
import { LinkedInEnhancementService } from '../services/LinkedInEnhancementService';
import type { NotesAPI } from '../types/electron';

interface FormData {
  first_name: string;
  last_name?: string;
  email?: string;
  emails?: string[];
  phone?: string;
  phones?: string[];
  company?: string;
  job_title?: string;
}

const ContactDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [contact, setContact] = useState<Contact | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [isLinkedInModalOpen, setIsLinkedInModalOpen] = useState<boolean>(false);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [currentContactIndex, setCurrentContactIndex] = useState<number>(-1);
  const [loadingEnhancement, setLoadingEnhancement] = useState(false);
  const [activeTab, setActiveTab] = useState<'details' | 'notes'>('details');
  const [enhancementResults, setEnhancementResults] = useState<EnhancementResult[]>([]);
  const [relationships, setRelationships] = useState<Relationship[]>([]);
  
  // Use sidebar context to manage sidebars state
  const { 
    detailsSidebarOpen, 
    enhancementSidebarOpen,
    setDetailsSidebarOpen,
    setEnhancementSidebarOpen
  } = useContext(SidebarContext);

  // Get all contacts for navigation
  useEffect(() => {
    const fetchContacts = async () => {
      try {
        console.log('Fetching contacts for navigation...');
        const result = await window.api.invoke('contact:getAll');
        console.log('Raw API result:', result);
        console.log('Result type:', typeof result, 'Is array:', Array.isArray(result));
        
        let contactsArray: any[] = [];
        
        // Handle different response formats
        if (Array.isArray(result)) {
          // Direct array response
          contactsArray = result;
          console.log('Using direct array format');
        } else if (result && typeof result === 'object' && 'success' in result) {
          // SystemResponse format
          const systemResponse = result as { success: boolean; data?: any; message?: string };
          if (systemResponse.success && Array.isArray(systemResponse.data)) {
            contactsArray = systemResponse.data;
            console.log('Using SystemResponse format');
          } else {
            console.error('API returned error:', systemResponse.message);
            return;
          }
        } else if (result && typeof result === 'object' && 'contacts' in result) {
          // Legacy format with contacts property
          contactsArray = (result as any).contacts || [];
          console.log('Using legacy format');
        } else {
          console.error('Unexpected API response format:', result);
          return;
        }
        
        console.log('Extracted contacts array:', contactsArray);
        console.log('Contacts array length:', contactsArray.length);
        
        if (contactsArray.length === 0) {
          console.warn('No contacts found in API response');
          setContacts([]);
          return;
        }
        
        const mappedContacts = contactsArray.map(mapDBContactToUIContact);
        console.log('Mapped contacts:', mappedContacts);
        setContacts(mappedContacts);
        
        console.log('Contacts loaded:', { count: mappedContacts.length, currentId: id });
        
        // Set current contact index after contacts are loaded
        if (id && mappedContacts.length > 0) {
          const index = mappedContacts.findIndex((c: Contact) => c.id === id);
          console.log('Setting current contact index:', { id, index, found: index !== -1 });
          setCurrentContactIndex(index);
        }
      } catch (error) {
        console.error("Error loading contacts:", error);
        console.error("Error details:", error instanceof Error ? error.message : String(error));
      }
    };
    fetchContacts();
  }, [id]); // Add id as dependency to re-fetch when contact changes

  // Find current contact index - Update when id or contacts change
  useEffect(() => {
    if (contacts.length > 0 && id) {
      const index = contacts.findIndex(c => c.id === id);
      if (index !== currentContactIndex) {
        console.log('Updating contact index:', { id, oldIndex: currentContactIndex, newIndex: index });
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
        if (contactResult && typeof contactResult === 'object' && 'success' in contactResult) {
          if (contactResult.success && contactResult.data) {
            setContact(mapDBContactToUIContact(contactResult.data));
          } else {
            throw new Error(contactResult.message || 'Failed to load contact');
          }
        } else if (contactResult) {
          // Fallback for raw contact data
          setContact(mapDBContactToUIContact(contactResult));
        }

        // Get notes for this contact
        const notesResult = await window.api.invoke('get-notes-by-contact-id', id);
        if (Array.isArray(notesResult)) {
          setNotes(notesResult);
        }
      } catch (error) {
        console.error("Error loading contact details:", error);
      } finally {
        setIsLoading(false);
      }
    };

    if (id) {
      loadContactDetails();
    }
  }, [id]);

  // Navigate between contacts
  const navigateToContact = useCallback((direction: 'prev' | 'next') => {
    if (contacts.length <= 1 || currentContactIndex === -1) {
      console.log('Navigation disabled:', { contactsLength: contacts.length, currentIndex: currentContactIndex });
      return;
    }

    let newIndex;
    if (direction === 'prev') {
      newIndex = currentContactIndex <= 0 ? contacts.length - 1 : currentContactIndex - 1;
    } else {
      newIndex = currentContactIndex >= contacts.length - 1 ? 0 : currentContactIndex + 1;
    }
    
    const nextContact = contacts[newIndex];
    if (nextContact && nextContact.id) {
      console.log(`Navigating ${direction} from index ${currentContactIndex} to ${newIndex}, contact:`, nextContact.id);
      navigate(`/contacts/${nextContact.id}`);
    } else {
      console.error('Invalid contact at index:', newIndex);
    }
  }, [contacts, currentContactIndex, navigate]);

  // Add keyboard navigation
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Only handle navigation if no modal is open and not typing in an input
      if (isEditModalOpen || isLinkedInModalOpen || 
          (event.target as HTMLElement)?.tagName === 'INPUT' || 
          (event.target as HTMLElement)?.tagName === 'TEXTAREA') {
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
  const handleOpenEnhancement = async () => {
    if (!contact) return;
    
    setLoadingEnhancement(true);
    setEnhancementSidebarOpen(true);
    
    try {
      console.log('[DEBUG] Starting LinkedIn enhancement...');
      console.log('[DEBUG] window.api available:', !!window.api);
      console.log('[DEBUG] window.api.invoke available:', typeof window.api.invoke);
      
      // Check if LinkedIn credentials are set
      const credentialsSet = await LinkedInEnhancementService.areCredentialsSet();
      console.log('[DEBUG] Credentials set:', credentialsSet);
      
      // If credentials not set, show the credential modal
      if (!credentialsSet) {
        console.log('[DEBUG] Opening credentials modal');
        setIsLinkedInModalOpen(true);
        toast('LinkedIn enhancement requires credentials. Please set up your LinkedIn credentials first.', {
          icon: 'ℹ️',
          duration: 5000
        });
        setLoadingEnhancement(false);
        return;
      }

      // Build search query from contact information
      const searchQuery = `${contact.first_name || ''} ${contact.last_name || ''} ${contact.company || ''}`.trim();
      console.log('[DEBUG] Search query:', searchQuery);
      
      // Call enhanced LinkedIn scraping
      console.log('[DEBUG] Calling enhanced LinkedIn scraping...');
      const result = await window.api.invoke('linkedin:scrapeProfileEnhanced', {
        query: searchQuery,
        options: {
          debug: false, // Set to true for debugging
          visible: false, // Set to true to see browser
        }
      });

      console.log('[DEBUG] LinkedIn scraping result:', result);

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
          { linkedin: 'profileUrl', contact: 'linkedin', label: 'LinkedIn URL' }
        ];

        // Helper function to get nested object values
        const getNestedValue = (obj: any, path: string): any => {
          return path.split('.').reduce((current, key) => current?.[key], obj);
        };

        fieldMappings.forEach(mapping => {
          const linkedInValue = getNestedValue(linkedInData, mapping.linkedin);
          const currentValue = getNestedValue(contact, mapping.contact);
          
          if (linkedInValue && linkedInValue !== currentValue) {
            newEnhancementResults.push({
              field: mapping.contact,
              oldValue: currentValue || null,
              newValue: linkedInValue,
              confidence: 0.85 // LinkedIn scraping has high confidence
            });
          }
        });

        setEnhancementResults(newEnhancementResults);
        toast.success(`Found ${newEnhancementResults.length} potential updates from LinkedIn!`);

      } else {
        // Fallback to basic enhancement if LinkedIn scraping fails
        console.log('LinkedIn scraping failed, falling back to basic enhancement');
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
      console.error('Error enhancing contact:', error);
      const errorMessage = error instanceof Error ? error.message : String(error);
      toast.error(`Enhancement failed: ${errorMessage}`);
    } finally {
      setLoadingEnhancement(false);
    }
  };

  // Handle contact update
  const handleUpdateContact = async (formData: FormData) => {
    try {
      if (!contact || !contact.id) {
        toast.error('Cannot update - contact data is missing');
        return;
      }
      
      const contactData: Partial<Contact> = {
        first_name: formData.first_name,
        last_name: formData.last_name || undefined,
        email: formData.email || formData.emails?.[0] || undefined,
        phone: formData.phone || formData.phones?.[0] || undefined,
        company: formData.company || undefined,
        job_title: formData.job_title || undefined,
        updated_at: new Date().toISOString(),
        user_id: contact.user_id // Preserve the user_id from the original contact
      };

      // Optimistically update the contact in state, preserving tags
      setContact(prev => prev ? { 
        ...prev, 
        ...contactData,
        tags: prev.tags // Preserve existing tags
      } as Contact : null);
      setIsEditModalOpen(false);
      
      try {
        // Send update without tags
        const result = await window.api.invoke('contact:update', contact.id, contactData);
        
        if (result && result.success) {
          toast.success('Contact updated successfully');
          // Update the contact with the returned data
          if (result.data) {
            setContact(result.data);
            // Update the contacts list
            if (contacts.length > 0) {
              setContacts(prevContacts => prevContacts.map(c => 
                c.id === contact.id ? result.data! : c
              ));
            }
          }
        } else {
          console.error('API returned error:', result);
          toast.error('Failed to update contact');
        }
      } catch (apiError) {
        console.error('API error:', apiError);
        toast.error('Error updating contact');
      }
    } catch (error) {
      console.error('Error updating contact:', error);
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
          <Link to="/contacts" className="inline-block mt-4 px-4 py-2 bg-blue-600 text-white rounded">
            <ArrowLeft className="inline mr-2" /> Back to Contacts
          </Link>
        </div>
      </div>
    );
  }

  const contactFullName = `${contact.first_name || ''} ${contact.last_name || ''}`.trim() || 'Unnamed Contact';

  // Format address if it exists
  const formattedAddress = contact?.address 
    ? (contact.address as string).split(',').map((part: string) => part.trim())
    : [];

  return (
    <div className={`min-h-screen contact-detail-page ${enhancementSidebarOpen ? 'enhancement-sidebar-open' : ''}`}>
      <Toaster position="top-right" />
      {/* Header */}
      <div className="p-4 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
        <div className="flex items-center justify-between">
          <div className="flex flex-col">
            <div className="flex items-center space-x-4">
              <Link to="/contacts" className="text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200 p-1">
                <ArrowLeft size={18} />
              </Link>
              <h1 className="text-lg font-semibold text-gray-900 dark:text-white">{contactFullName}</h1>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <Button 
              variant="outline" 
              size="sm"
              onClick={() => {
                console.log('Prev button clicked:', { contacts: contacts.length, currentIndex: currentContactIndex });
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
                Nav disabled: {contacts.length <= 1 ? 'few contacts' : 'no index'}
              </span>
            )}
            
            <Button 
              variant="outline" 
              size="sm"
              onClick={() => {
                console.log('Next button clicked:', { contacts: contacts.length, currentIndex: currentContactIndex });
                navigateToContact('next');
              }}
              disabled={contacts.length <= 1 || currentContactIndex === -1}
              className="text-gray-700 dark:text-gray-300 h-8 px-2"
              title={`Next contact (${currentContactIndex < contacts.length - 1 ? currentContactIndex + 2 : 1}/${contacts.length})`}
            >
              <ChevronRight size={16} />
            </Button>
            <Button 
              variant="default" 
              size="sm"
              onClick={handleOpenEnhancement}
              disabled={loadingEnhancement}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white h-8 px-3"
            >
              <Sparkles size={16} />
              <span>{loadingEnhancement ? 'Enhancing...' : 'Enhance'}</span>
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
        </div>

        {activeTab === 'details' && (
          <div className={`contact-information-section ${document.documentElement.classList.contains('dark') ? 'dark' : ''}`}>
            <div className="contact-actions">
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
                className="flex items-center gap-2"
              >
                <Trash size={16} />
                <span>Delete</span>
              </Button>
            </div>

            <h2 className="contact-section-title mb-4">Contact information</h2>
            
            <div className="contact-information-grid">
              {/* Email field */}
              <div className="contact-field">
                <div className="contact-field-label">
                  <Mail size={14} className="mr-2 text-gray-500 dark:text-gray-400" />
                  <span>Email</span>
                </div>
                <a 
                  href={`mailto:${contact.email}`} 
                  className="contact-field-value email"
                >
                  {contact.email || 'No email'}
                </a>
              </div>
              
              {/* Phone field */}
              <div className="contact-field">
                <div className="contact-field-label">
                  <Phone size={14} className="mr-2 text-gray-500 dark:text-gray-400" />
                  <span>Work phone</span>
                </div>
                <div className="contact-field-value phone">
                  {contact.phone || 'No phone'}
                </div>
              </div>
              
              {/* Company field */}
              <div className="contact-field">
                <div className="contact-field-label">
                  <Building size={14} className="mr-2 text-gray-500 dark:text-gray-400" />
                  <span>Company</span>
                </div>
                <div className="contact-field-value">
                  {contact.company || 'No company'}
                </div>
              </div>
              
              {/* Job title field */}
              <div className="contact-field">
                <div className="contact-field-label">
                  <UserCircle size={14} className="mr-2 text-gray-500 dark:text-gray-400" />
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
                    <MapPin size={14} className="mr-2 text-gray-500 dark:text-gray-400" />
                    <span>Business address</span>
                  </div>
                  <div className="contact-address-value">
                    {formattedAddress.map((line, index) => (
                      <span key={index} className={index === 0 ? 'text-blue-600 dark:text-blue-400' : ''}>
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
                    <Tag size={14} className="mr-2 text-gray-500 dark:text-gray-400" />
                    <span>Tags</span>
                  </div>
                  <div className="contact-tags-container">
                    {contact.tags.map((tag, index) => (
                      <span key={index} className="contact-tag">{tag}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'notes' && (
          <div className={`contact-information-section ${document.documentElement.classList.contains('dark') ? 'dark' : ''}`}>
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
          console.log('View graph clicked');
          toast.success('Opening relationship graph...');
        }}
        onSaveRelationship={(id) => toast.success(`Saved relationship: ${id}`)}
        onIgnoreRelationship={(id) => toast.success(`Ignored relationship: ${id}`)}
        autoEnhance={true} // Enable auto-enhancement when sidebar opens
      />

      {/* Edit modal */}
      {isEditModalOpen && (
        <EditContactModal
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          onSubmit={handleUpdateContact}
          contact={contact}
        />
      )}
      
      {/* LinkedIn credentials modal */}
      {isLinkedInModalOpen && (
        <LinkedInCredentialsModal
          isOpen={isLinkedInModalOpen}
          onClose={() => setIsLinkedInModalOpen(false)}
        />
      )}
    </div>
  );
};

export default ContactDetail;