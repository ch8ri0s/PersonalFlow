import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  FaArrowLeft,
  FaEdit,
  FaTrash,
  FaEnvelope,
  FaPhone,
  FaGlobe,
  FaMapMarkerAlt,
  FaBuilding,
  FaChevronLeft,
  FaChevronRight,
  FaMagic
} from 'react-icons/fa';
import '../styles/ContactDetail.css';
import type { Contact as UIContact, Note, Reminder } from '../types';
import { EditContactModal } from '../components/EditContactModal';
import { EnhancementSidebar } from '../components/ContactEnhancement';
import { Button } from '../components/ui/button';
import { toast } from 'react-hot-toast';
import { enhanceContact } from '../utils/contactEnhancement';

const ContactDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [contact, setContact] = useState<UIContact | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [contacts, setContacts] = useState<UIContact[]>([]);
  const [currentContactIndex, setCurrentContactIndex] = useState<number>(-1);
  const [showEnhancementSidebar, setShowEnhancementSidebar] = useState(false);
  const [loadingEnhancement, setLoadingEnhancement] = useState(false);
  const [activeTab, setActiveTab] = useState<'details' | 'notes'>('details');

  // Get all contacts for navigation
  useEffect(() => {
    const fetchContacts = async () => {
      try {
        const result = await window.api.getContacts();
        if (Array.isArray(result)) {
          setContacts(result);
        } else if (result && 'data' in result && Array.isArray(result.data)) {
          setContacts(result.data);
        }
      } catch (error) {
        console.error("Error loading contacts:", error);
      }
    };
    fetchContacts();
  }, []);

  // Find current contact index
  useEffect(() => {
    if (contacts.length > 0 && id) {
      const index = contacts.findIndex(c => c.id === id);
      setCurrentContactIndex(index);
    }
  }, [contacts, id]);

  // Load contact details
  useEffect(() => {
    const loadContactDetails = async () => {
      setIsLoading(true);
      try {
        const contactResult = await window.api.getContactById(id!);
        
        if (contactResult) {
          if ('data' in contactResult && contactResult.success) {
            setContact(contactResult.data);
          } else {
            setContact(contactResult as UIContact);
          }
        }

        try {
          const notesResult = await window.api.getNotesByContactId(id!);
          if (Array.isArray(notesResult)) {
            setNotes(notesResult);
          } else if (notesResult && 'data' in notesResult && Array.isArray(notesResult.data)) {
            setNotes(notesResult.data);
          }
        } catch (error) {
          console.error("Error loading notes:", error);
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
  }, [id]);  // Navigate between contacts
  const navigateToContact = (direction: 'prev' | 'next') => {
    if (contacts.length <= 1 || currentContactIndex === -1) {
      return;
    }

    let newIndex;
    if (direction === 'prev') {
      newIndex = currentContactIndex <= 0 ? contacts.length - 1 : currentContactIndex - 1;
    } else {
      newIndex = currentContactIndex >= contacts.length - 1 ? 0 : currentContactIndex + 1;
    }
    
    navigate(`/contacts/${contacts[newIndex].id}`);
  };

  // Handle enhancement
  const handleOpenEnhancement = async () => {
    if (!contact) return;
    
    setLoadingEnhancement(true);
    setShowEnhancementSidebar(true);
    
    try {
      const result = await enhanceContact(contact.id, contact);
      if (!result || !result.success) {
        throw new Error(result?.message || 'Enhancement failed');
      }
    } catch (error) {
      console.error('Error enhancing contact:', error);
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setLoadingEnhancement(false);
    }
  };

  // Handle contact update
  const handleUpdateContact = async (formData: any) => {
    try {
      if (!contact || !contact.id) {
        toast.error('Cannot update - contact data is missing');
        return;
      }
      
      const contactData = {
        first_name: formData.first_name || '',
        last_name: formData.last_name || '',
        email: formData.email || formData.emails?.[0] || '',
        phone: formData.phone || formData.phones?.[0] || '',
        company: formData.company || '',
        job_title: formData.job_title || '',
        updated_at: Date.now()
      };

      // Optimistically update the contact in state
      setContact(prev => prev ? { ...prev, ...contactData } : null);
      setIsEditModalOpen(false);
      
      try {
        const result = await window.api.updateContact(contact.id, contactData);
        
        if (result && result.success) {
          toast.success('Contact updated successfully');
        } else {
          console.error('API returned error:', result);
          toast.error('Failed to update contact');
        }
        
        if (contacts.length > 0) {
          setContacts(prevContacts => prevContacts.map(c => 
            c.id === contact.id ? { ...c, ...contactData } : c
          ));
        }
      } catch (apiError) {
        console.error('API error:', apiError);
        toast.error('Error updating contact');
      }
    } catch (error) {
      console.error('Error updating contact:', error);
      toast.error('Error updating contact');
    }
  };  // Loading state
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
            <FaArrowLeft className="inline mr-2" /> Back to Contacts
          </Link>
        </div>
      </div>
    );
  }

  const contactFullName = `${contact.first_name || ''} ${contact.last_name || ''}`.trim() || 'Unnamed Contact';

  return (
    <div className="min-h-screen">
      {/* Header */}
      <div className="p-6 border-b border-gray-200 dark:border-gray-800">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <Link to="/contacts" className="text-gray-600 hover:text-gray-900">
              <FaArrowLeft />
            </Link>
            <h1 className="text-2xl font-bold">{contactFullName}</h1>
          </div>

          <div className="flex items-center space-x-3">
            <Button 
              variant="outline" 
              size="sm"
              onClick={() => navigateToContact('prev')}
              disabled={contacts.length <= 1}
            >
              <FaChevronLeft className="mr-1" />
            </Button>
            <Button 
              variant="outline" 
              size="sm"
              onClick={() => navigateToContact('next')}
              disabled={contacts.length <= 1}
            >
              <FaChevronRight className="mr-1" />
            </Button>
            <Button 
              variant="default" 
              size="sm"
              onClick={handleOpenEnhancement}
              disabled={loadingEnhancement}
            >
              <FaMagic className="mr-1" /> {loadingEnhancement ? 'Enhancing...' : 'Enhance'}
            </Button>
          </div>
        </div>
      </div>      {/* Main content */}
      <div className="container mx-auto p-6">
        {/* Contact card */}
        <div className="mb-8 bg-white dark:bg-gray-800 rounded-lg shadow p-6">
          <div className="flex flex-col md:flex-row md:items-start gap-6">
            {/* Basic info */}
            <div className="flex-1">
              <h2 className="text-xl font-semibold mb-2">{contactFullName}</h2>
              {contact.company && (
                <div className="flex items-center text-gray-500 mb-4">
                  <FaBuilding className="mr-1" />
                  <span>{contact.company}</span>
                  {contact.job_title && (
                    <>
                      <span className="mx-1">•</span>
                      <span>{contact.job_title}</span>
                    </>
                  )}
                </div>
              )}
              
              {/* Contact methods */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {contact.email && (
                  <div className="flex items-center">
                    <FaEnvelope className="mr-2 text-gray-400" />
                    <a href={`mailto:${contact.email}`}>{contact.email}</a>
                  </div>
                )}
                
                {contact.phone && (
                  <div className="flex items-center">
                    <FaPhone className="mr-2 text-gray-400" />
                    <a href={`tel:${contact.phone}`}>{contact.phone}</a>
                  </div>
                )}
                
                {contact.website && (
                  <div className="flex items-center">
                    <FaGlobe className="mr-2 text-gray-400" />
                    <a href={contact.website}>{contact.website.replace(/^https?:\/\//, '')}</a>
                  </div>
                )}
                
                {contact.address && (
                  <div className="flex items-center">
                    <FaMapMarkerAlt className="mr-2 text-gray-400" />
                    <span>{contact.address}</span>
                  </div>
                )}
              </div>
            </div>
            
            {/* Actions */}
            <div className="flex space-x-2">
              <Button 
                variant="outline" 
                size="sm"
                onClick={() => {
                  setIsEditModalOpen(true);
                }}
                className="dark:text-gray-300 dark:hover:bg-gray-700 dark:border-gray-700"
              >
                <FaEdit className="mr-1" /> Edit
              </Button>
            </div>
          </div>
        </div>        
        {/* Tabs */}
        <div className="mb-4 border-b border-gray-200">
          <div className="flex">
            <button
              className={`py-2 px-4 ${activeTab === 'details' ? 'border-b-2 border-blue-500 font-medium' : 'text-gray-500'}`}
              onClick={() => setActiveTab('details')}
            >
              Details
            </button>
            <button
              className={`py-2 px-4 ${activeTab === 'notes' ? 'border-b-2 border-blue-500 font-medium' : 'text-gray-500'}`}
              onClick={() => setActiveTab('notes')}
            >
              Notes ({notes.length})
            </button>
          </div>
        </div>
        
        {/* Tab content */}
        <div>
          {activeTab === 'details' && (
            <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
              <h3 className="text-lg font-medium mb-4">Contact Information</h3>
              <div className="space-y-4">
                {Object.entries(contact).map(([key, value]) => {
                  // Skip already displayed fields and internal fields
                  if (['id', 'firstName', 'lastName', 'email', 'phone', 'company', 'jobTitle', 'website', 'address', 'first_name', 'last_name', 'job_title'].includes(key)) {
                    return null;
                  }
                  
                  // Skip empty values and objects/arrays
                  if (!value || typeof value === 'object') {
                    return null;
                  }
                  
                  // Format the key for display
                  const formattedKey = key
                    .replace(/_/g, ' ')
                    .split(' ')
                    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
                    .join(' ');
                  
                  return (
                    <div key={key} className="flex">
                      <div className="w-32 font-medium text-gray-600">{formattedKey}:</div>
                      <div>{value}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}          
          {activeTab === 'notes' && (
            <div>
              {notes.length === 0 ? (
                <div className="text-center py-8 text-gray-500">
                  No notes yet. Add your first note.
                </div>
              ) : (
                <div className="space-y-4">
                  {notes.map(note => (
                    <div key={note.id} className="bg-white dark:bg-gray-800 rounded-lg shadow p-4">
                      <div className="text-sm text-gray-500 mb-2">
                        {new Date(note.created_at).toLocaleDateString()}
                      </div>
                      <div dangerouslySetInnerHTML={{ __html: note.content }} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      
      {/* Edit Modal */}
      {isEditModalOpen && (
        <EditContactModal
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          onSubmit={handleUpdateContact}
          contact={contact}
        />
      )}
      
      {/* Enhancement Sidebar */}
      {showEnhancementSidebar && (
        <EnhancementSidebar
          open={showEnhancementSidebar}
          onClose={() => setShowEnhancementSidebar(false)}
          contact={contact}
          onAccept={() => {}}
          onReject={() => setShowEnhancementSidebar(false)}
        />
      )}
    </div>
  );
};

export default ContactDetail;