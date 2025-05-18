import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  FaArrowLeft,
  FaEdit,
  FaTrash,
  FaPlus,
  FaSyncAlt,
  FaEnvelope,
  FaPhone,
  FaGlobe,
  FaMapMarkerAlt,
  FaClock,
  FaStar,
  FaShare,
  FaComment,
  FaFileAlt,
  FaLink,
  FaSearch,
  FaTimes,
  FaBuilding,
  FaCheck,
  FaCopy,
} from 'react-icons/fa';
import '../styles/ContactDetail.css';
import '../styles/EnhancementFix.css'; // Import the enhancement fix styles
import '../styles/SidebarOverrides.css'; // Import the sidebar override styles
import { Contact, Note, Reminder, EnhancementResult, Relationship } from '../../../types/database';
import { EditContactModal } from '../components/EditContactModal';
import { EnhancementSidebar } from '../components/ContactEnhancement';
import { Button } from '../components/ui/button';
import { toast } from 'react-hot-toast';
import { enhanceContact } from '../utils/contactEnhancement';

interface ContactDetailProps {
  contact: Contact;
  onClose: () => void;
}

interface EnhancementResponse {
  success: boolean;
  data?: {
    contact: Contact;
    changes: EnhancementResult[];
    relationships: Relationship[];
    rawOutput: string;
  };
  message?: string;
}

interface ContactUpdateResponse {
  success: boolean;
  data?: Contact;
  message?: string;
}

interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data?: T;
}

const ContactDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [contact, setContact] = useState<Contact | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isNoteDrawerOpen, setIsNoteDrawerOpen] = useState<boolean>(false);
  const [isConnectionDrawerOpen, setIsConnectionDrawerOpen] = useState<boolean>(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [currentNote, setCurrentNote] = useState<string>('');
  const [searchNotes, setSearchNotes] = useState<string>('');
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [currentContactIndex, setCurrentContactIndex] = useState<number>(-1);
  const [showEnhancementSidebar, setShowEnhancementSidebar] = useState(false);
  const [loadingEnhancement, setLoadingEnhancement] = useState(false);
  const [enhancementStep, setEnhancementStep] = useState<string>('initialize');
  const [enhancementProgress, setEnhancementProgress] = useState(0);
  const [enhancementResults, setEnhancementResults] = useState<EnhancementResult[]>([]);
  const [relationships, setRelationships] = useState<Relationship[]>([]);
  const [acceptedFields, setAcceptedFields] = useState<Record<string, boolean>>({});
  const [rejectedFields, setRejectedFields] = useState<Record<string, boolean>>({});
  const [rawAIOutput, setRawAIOutput] = useState<string>('');

  // Get all contacts for navigation
  useEffect(() => {
    const fetchContacts = async () => {
      try {
        window.api.log('debug', 'Fetching all contacts for navigation');
        const result = await window.api.getContacts();
        
        // Handle different response formats
        if (result) {
          if (!Array.isArray(result) && typeof result === 'object' && 'success' in result && Array.isArray((result as any).data)) {
            window.api.log('debug', `Loaded ${(result as any).data.length} contacts for navigation`);
            setContacts((result as any).data);
          } else if (Array.isArray(result)) {
            window.api.log('debug', `Loaded ${result.length} contacts for navigation`);
            setContacts(result);
          } else {
            window.api.log('error', 'Unexpected contacts response format');
            setContacts([]);
          }
        } else {
          window.api.log('error', 'Failed to load contacts: undefined response');
          setContacts([]);
        }
      } catch (error) {
        window.api.log('error', `Error loading contacts: ${error instanceof Error ? error.message : String(error)}`);
        setContacts([]);
      }
    };

    fetchContacts();
  }, []);

  // Find current contact index
  useEffect(() => {
    if (contacts.length > 0 && id) {
      const index = contacts.findIndex(c => c.id === id);
      window.api.log('debug', `Current contact index: ${index} out of ${contacts.length} contacts`);
      setCurrentContactIndex(index);
    }
  }, [contacts, id]);

  const navigateToContact = (direction: 'prev' | 'next') => {
    if (contacts.length <= 1 || currentContactIndex === -1) {
      window.api.log('debug', 'Cannot navigate: insufficient contacts or invalid index');
      return;
    }

    let newIndex;
    if (direction === 'prev') {
      newIndex = currentContactIndex <= 0 ? contacts.length - 1 : currentContactIndex - 1;
    } else {
      newIndex = currentContactIndex >= contacts.length - 1 ? 0 : currentContactIndex + 1;
    }

    window.api.log('debug', `Navigating ${direction} from index ${currentContactIndex} to ${newIndex}`);
    window.api.log('debug', `Target contact ID: ${contacts[newIndex].id}`);
    
    navigate(`/contacts/${contacts[newIndex].id}`);
  };

  useEffect(() => {
    const loadContactDetails = async () => {
      setIsLoading(true);
      try {
        // Load contact
        const contactResult = await window.api.getContactById(id!);

        if (contactResult) {
          if (!Array.isArray(contactResult) && typeof contactResult === 'object' && 'success' in contactResult && (contactResult as any).success === true && (contactResult as any).data) {
            setContact((contactResult as any).data);
          } else if (!Array.isArray(contactResult) && typeof contactResult === 'object' && 'success' in contactResult && (contactResult as any).success === false) {
            window.api.log('error', `Failed to load contact: ${(contactResult as any).message}`);
          } else {
            setContact(contactResult as Contact);
          }
        } else {
          window.api.log('error', 'Failed to load contact: undefined');
        }

        // Load notes
        try {
          const notesResult = await window.api.getNotesByContactId(id!);
          window.api.log('debug', 'Notes fetch result received');

          if (notesResult) {
            if (!Array.isArray(notesResult) && typeof notesResult === 'object' && 'success' in notesResult && (notesResult as any).success === true && Array.isArray((notesResult as any).data)) {
              setNotes((notesResult as any).data);
            } else if (!Array.isArray(notesResult) && typeof notesResult === 'object' && 'success' in notesResult && (notesResult as any).success === false) {
              window.api.log('error', `Failed to load notes: ${(notesResult as any).message}`);
              setNotes([]);
            } else if (Array.isArray(notesResult)) {
              setNotes(notesResult);
            } else {
              window.api.log('error', 'Unexpected notes response format');
              setNotes([]);
            }
          } else {
            window.api.log('error', 'Failed to load notes: undefined response');
            setNotes([]);
          }
        } catch (error) {
          window.api.log('error', `Error loading notes: ${error instanceof Error ? error.message : String(error)}`);
          setNotes([]);
        }

        // Load reminders
        try {
          const remindersResult = await window.api.getRemindersByContactId(id!);

          if (remindersResult) {
            if (!Array.isArray(remindersResult) && typeof remindersResult === 'object' && 'success' in remindersResult && (remindersResult as any).success === true && Array.isArray((remindersResult as any).data)) {
              setReminders((remindersResult as any).data);
            } else if (!Array.isArray(remindersResult) && typeof remindersResult === 'object' && 'success' in remindersResult && (remindersResult as any).success === false) {
              window.api.log('error', `Failed to load reminders: ${(remindersResult as any).message}`);
              setReminders([]);
            } else if (Array.isArray(remindersResult)) {
              setReminders(remindersResult);
            } else {
              window.api.log('error', 'Unexpected reminders response format');
              setReminders([]);
            }
          } else {
            window.api.log('error', 'Failed to load reminders: undefined response');
            setReminders([]);
          }
        } catch (error) {
          window.api.log('error', `Error loading reminders: ${error instanceof Error ? error.message : String(error)}`);
          setReminders([]);
        }
      } catch (error) {
        window.api.log('error', `Error loading contact details: ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        setIsLoading(false);
      }
    };

    if (id) {
      loadContactDetails();
    }
  }, [id]);

  const handleDelete = async () => {
    if (!id) return;

    if (window.confirm('Are you sure you want to delete this contact?')) {
      try {
        const result = await window.api.deleteContact(id);
        if (!Array.isArray(result) && typeof result === 'object' && 'success' in result && (result as any).success) {
          navigate('/contacts');
        } else if (!Array.isArray(result) && typeof result === 'object' && 'message' in result) {
          alert('Failed to delete contact: ' + (result as any).message);
        } else {
          alert('Failed to delete contact: Unknown error');
        }
      } catch (error) {
        window.api.log('error', `Error deleting contact: ${error instanceof Error ? error.message : String(error)}`);
        alert(
          'Error deleting contact: ' +
            (error instanceof Error ? error.message : 'Unknown error')
        );
      }
    }
  };

  const handleUpdateContact = async (formData: any) => {
    try {
      // Make sure we have a contact to update
      if (!contact || !contact.id) {
        console.error('No contact to update');
        alert('Cannot update - contact data is missing');
        return;
      }
      
      // Ultra safe: only include the most basic fields that are almost certainly in the database
      const contactData = {
        first_name: formData.first_name || '',
        last_name: formData.last_name || '',
        email: formData.emails?.[0] || '',
        phone: formData.phones?.[0] || '',
        updated_at: new Date().toISOString()
      };

      // Optimistically update the contact in state
      setContact(prev => prev ? { ...prev, ...contactData } : null);
      setIsEditModalOpen(false);

      console.log('Updating contact with data:', contactData);
      
      try {
        const result = await window.api.updateContact(contact.id, contactData);
        console.log('Update result:', result);
        
        if (result && result.success) {
          window.api.log('debug', `Successfully updated contact ${contact?.id}`);
          console.log('Contact updated successfully');
        } else {
          console.error('API returned error:', result);
          window.api.log('error', `API error: ${result?.error || 'Unknown error'}`);
        }
        if (contacts.length > 0) {
          setContacts(prevContacts => prevContacts.map(c => 
            c.id === contact.id ? { ...c, ...contactData } : c
          ));
        }
      } catch (apiError) {
        console.error('API error:', apiError);
        window.api.log('error', `API error updating contact: ${apiError instanceof Error ? apiError.message : String(apiError)}`);
        console.log('Keeping optimistic update despite API error');
      }
    } catch (error) {
      console.error('Outer error:', error);
      window.api.log('error', `Error updating contact: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const handleAddNote = async () => {
    if (!currentNote.trim() || !id) return;

    try {
      const newNote = {
        contact_id: id,
        content: currentNote,
        created_at: Date.now(),
      };
      
      const result = await window.api.createNote(newNote);
      
      if (!Array.isArray(result) && typeof result === 'object' && 'success' in result && (result as any).success && (result as any).data) {
        setNotes(prevNotes => [(result as any).data, ...prevNotes]);
        setCurrentNote('');
        setIsNoteDrawerOpen(false);
      } else if (!Array.isArray(result) && typeof result === 'object' && 'message' in result) {
        alert('Failed to create note: ' + (result as any).message);
      } else {
        alert('Failed to create note: Unknown error');
      }
    } catch (error) {
      window.api.log('error', `Error creating note: ${error instanceof Error ? error.message : String(error)}`);
      alert('Error creating note: ' + (error instanceof Error ? error.message : 'Unknown error'));
    }
  };

  // Filter notes based on search
  const filteredNotes = notes.filter(note => 
    note.content.toLowerCase().includes(searchNotes.toLowerCase())
  );

  const handleOpenEnhancement = async () => {
    if (!contact) return;
    
    setLoadingEnhancement(true);
    setShowEnhancementSidebar(true);
    setEnhancementStep('initialize');
    setEnhancementProgress(0);
    
    try {
      // Step 1: Initialize enhancement
      setEnhancementStep('analyzing');
      setEnhancementProgress(25);
      
      // Step 2: Call enhancement service with fallback
      console.log('Using enhanced contact enhancement with fallback');
      const result = await enhanceContact(contact.id, contact);
      
      // Log the result for debugging
      console.log('Enhancement result:', result);
      
      if (!result || !result.success) {
        throw new Error(result?.message || 'Enhancement failed');
      }
      
      // Step 3: Process results
      setEnhancementStep('reviewing');
      setEnhancementProgress(75);
      
      // Update state with enhancement results
      setEnhancementResults(result.data?.changes || []);
      setRelationships(result.data?.relationships || []);
      setRawAIOutput(result.data?.rawOutput || '');
      
      // Reset accepted/rejected fields
      setAcceptedFields({});
      setRejectedFields({});
      
      // Step 4: Complete
      setEnhancementStep('complete');
      setEnhancementProgress(100);
    } catch (error) {
      console.error('Error enhancing contact:', error);
      setEnhancementStep('error');
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setLoadingEnhancement(false);
    }
  };

  const handleAcceptChange = async (field: string) => {
    if (!contact || !enhancementResults) return;
    
    const change = enhancementResults.find(c => c.field === field);
    if (!change || !change.newValue) return;
    
    try {
      const updated = await window.api.updateContact(contact.id, {
        [field]: change.newValue
      });
      
      if (updated.success && updated.data) {
        setContact(updated.data);
        setAcceptedFields(prev => ({ ...prev, [field]: true }));
        setRejectedFields(prev => {
          const copy = { ...prev };
          delete copy[field];
          return copy;
        });
        toast.success(`Updated ${field}`);
      } else {
        throw new Error(updated.message || 'Failed to update contact');
      }
    } catch (error) {
      console.error('Error updating contact:', error);
      toast.error(`Error updating ${field}`);
    }
  };

  const handleRejectChange = (field: string) => {
    setRejectedFields(prev => ({ ...prev, [field]: true }));
    setAcceptedFields(prev => {
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });
  };

  const handleAcceptAllChanges = async () => {
    if (!contact || !enhancementResults) return;
    
    try {
      const updates = enhancementResults.reduce((acc, change) => {
        if (change.newValue && !rejectedFields[change.field]) {
          acc[change.field] = change.newValue;
        }
        return acc;
      }, {} as Record<string, string>);
      
      const updated = await window.api.updateContact(contact.id, updates);
      
      if (updated.success && updated.data) {
        setContact(updated.data);
        const accepted = enhancementResults.reduce((acc, change) => {
          if (!rejectedFields[change.field]) {
            acc[change.field] = true;
          }
          return acc;
        }, {} as Record<string, boolean>);
        setAcceptedFields(accepted);
        toast.success('Applied all changes');
      } else {
        throw new Error(updated.message || 'Failed to update contact');
      }
    } catch (error) {
      console.error('Error updating contact:', error);
      toast.error('Error applying changes');
    }
  };

  if (isLoading) {
    return (
      <div className="loading-container">
        <p>Loading contact details...</p>
      </div>
    );
  }

  if (!contact) {
    return (
      <div className="error-container">
        <p>Contact not found.</p>
        <Link to="/contacts" className="btn-primary">
          <FaArrowLeft /> Back to Contacts
        </Link>
      </div>
    );
  }

  const contactFullName = `${contact.first_name || ''} ${contact.last_name || ''}`.trim();
  const contactInitials = contactFullName
    .split(' ')
    .map(name => name.charAt(0))
    .join('')
    .toUpperCase();

  return (
    <div 
      className={`contact-detail-container`}
      style={{ position: 'relative', zIndex: 0 }}
    >{/* Navigation controls */}
      <div className="contact-navigation">
        <Link to="/contacts" className="btn-nav">
          <FaArrowLeft className="btn-icon-left-sm" /> Back to Contacts
        </Link>
        <div className="contact-nav-controls">
          <button 
            className="btn-nav" 
            title="Previous Contact"
            onClick={() => navigateToContact('prev')}
            disabled={contacts.length <= 1}
          >
            <FaArrowLeft />
          </button>
          <span className="contact-nav-divider"></span>
          <button 
            className="btn-nav" 
            title="Next Contact"
            onClick={() => navigateToContact('next')}
            disabled={contacts.length <= 1}
          >
            <FaArrowLeft style={{ transform: 'rotate(180deg)' }} />
          </button>
        </div>
      </div>
      
      {/* Header with actions */}
      <div className="contact-header">
        <div className="contact-header-left">
          <div className="contact-avatar">
            {contactInitials || '??'}
          </div>
          <div>
            <h1 className="contact-name">{contactFullName || 'Unknown Contact'}</h1>
            <div className="contact-subtitle">
              <FaBuilding className="contact-subtitle-icon" />
              {contact.company || 'No Company'} • {contact.job_title || 'No Title'}
            </div>
          </div>
        </div>
        <div className="contact-header-actions">
          <button className="btn-icon">
            <FaStar />
          </button>
          <button 
            className="btn-icon"
            onClick={() => setIsEditModalOpen(true)}
          >
            <FaEdit />
          </button>
          <button className="btn-icon">
            <FaShare />
          </button>
          <Button
            onClick={handleOpenEnhancement}
            disabled={loadingEnhancement}
            variant="default"
          >
            {loadingEnhancement ? 'Enhancing...' : 'Enhance Contact'}
          </Button>
        </div>
      </div>

      {/* Main content */}
      <div className="contact-content">
        {/* Contact details */}
        <div className="contact-left-panel">
          <h2 className="section-heading">Contact Information</h2>
          
          <div className="contact-info-list">
            {contact.email && (
              <div className="contact-info-item">
                <FaEnvelope className="contact-info-icon" />
                <div className="contact-info-details">
                  <p className="contact-info-label">Email</p>
                  <p className="contact-info-value">
                    <a href={`mailto:${contact.email}`}>{contact.email}</a>
                  </p>
                  <div className="contact-info-actions">
                    <button className="btn-sm">
                      <FaCopy className="btn-icon-left-sm" /> Copy
                    </button>
                  </div>
                </div>
              </div>
            )}

            {contact.phone && (
              <div className="contact-info-item">
                <FaPhone className="contact-info-icon" />
                <div className="contact-info-details">
                  <p className="contact-info-label">Phone</p>
                  <p className="contact-info-value">
                    <a href={`tel:${contact.phone}`}>{contact.phone}</a>
                  </p>
                  <div className="contact-info-actions">
                    <button className="btn-sm">
                      <FaCopy className="btn-icon-left-sm" /> Copy
                    </button>
                  </div>
                </div>
              </div>
            )}

            {contact.website && (
              <div className="contact-info-item">
                <FaGlobe className="contact-info-icon" />
                <div className="contact-info-details">
                  <p className="contact-info-label">Website</p>
                  <p className="contact-info-value">
                    <a href={contact.website} target="_blank" rel="noopener noreferrer">
                      {contact.website.replace(/^https?:\/\//, '')}
                    </a>
                  </p>
                  <div className="contact-info-actions">
                    <button className="btn-sm">
                      <FaGlobe className="btn-icon-left-sm" /> Visit
                    </button>
                  </div>
                </div>
              </div>
            )}

            {contact.address && (
              <div className="contact-info-item">
                <FaMapMarkerAlt className="contact-info-icon" />
                <div className="contact-info-details">
                  <p className="contact-info-label">Location</p>
                  <p className="contact-info-value">{contact.address}</p>
                </div>
              </div>
            )}

            <div className="contact-info-item">
              <FaClock className="contact-info-icon" />
              <div className="contact-info-details">
                <p className="contact-info-label">Last Contacted</p>
                <p className="contact-info-value">
                  {new Date(contact.updated_at).toLocaleDateString()}
                </p>
              </div>
            </div>
          </div>

          <div className="contact-tags-section">
            <h2 className="section-heading">Tags</h2>
            <div className="contact-tags">
              {contact.tags && contact.tags.length > 0 ? (
                contact.tags.map((tag, index) => (
                  <span key={index} className="contact-tag">
                    {tag}
                  </span>
                ))
              ) : (
                <p className="no-tags">No tags</p>
              )}
              <button className="add-tag-btn">+ Add Tag</button>
            </div>
          </div>

          {/* Connections section (placeholder) */}
          <div className="contact-connections-section">
            <div className="section-header-with-action">
              <h2 className="section-heading">Connections</h2>
              <button 
                className="btn-sm accent"
                onClick={() => setIsConnectionDrawerOpen(true)}
              >
                <FaLink className="btn-icon-left-sm" /> Manage
              </button>
            </div>
            
            <div className="connections-placeholder">
              <p>No connections yet. Add connections to build a relationship graph.</p>
              <button 
                className="btn-primary-sm"
                onClick={() => setIsConnectionDrawerOpen(true)}
              >
                Add Connection
              </button>
            </div>
          </div>
        </div>

        {/* Activity & Notes */}
        <div className="contact-right-panel">
          {/* Notes section with search */}
          <div className="notes-section">
            <div className="section-header-with-action">
              <h2 className="section-heading">Notes</h2>
              <div className="section-actions">
                <div className="search-container">
                  <FaSearch className="search-icon" />
                  <input
                    type="text"
                    placeholder="Search notes"
                    className="search-input"
                    value={searchNotes}
                    onChange={(e) => setSearchNotes(e.target.value)}
                  />
                </div>
                <button 
                  className="btn-primary-sm"
                  onClick={() => setIsNoteDrawerOpen(true)}
                >
                  <FaPlus className="btn-icon-left-sm" /> Add Note
                </button>
              </div>
            </div>
            
            <div className="notes-list">
              {filteredNotes.length > 0 ? (
                filteredNotes.map((note) => (
                  <div key={note.id} className="note-card">
                    <div className="note-header">
                      <div className="note-meta">
                        <span className="note-author">You</span>
                        <span className="note-separator">•</span>
                        <span className="note-date">
                          {new Date(note.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      <Link
                        to={`/contacts/${id}/notes/${note.id}/edit`}
                        className="btn-icon-sm"
                      >
                        <FaEdit />
                      </Link>
                    </div>
                    <div className="note-content">{note.content}</div>
                  </div>
                ))
              ) : (
                <div className="empty-state">
                  {searchNotes ? (
                    <p>No notes match your search</p>
                  ) : (
                    <>
                      <p>No notes yet. Add your first note to keep track of your interactions.</p>
                      <button 
                        className="btn-primary-sm"
                        onClick={() => setIsNoteDrawerOpen(true)}
                      >
                        <FaPlus className="btn-icon-left-sm" /> Add Note
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Recent activity timeline */}
          <div className="activity-section">
            <div className="section-header-with-action">
              <h2 className="section-heading">Recent Activity</h2>
              <button className="btn-sm accent">View All</button>
            </div>
            
            <div className="activity-timeline">
              {reminders.length > 0 ? (
                reminders.slice(0, 3).map((reminder) => (
                  <div key={reminder.id} className="activity-item reminder-activity">
                    <p className="activity-title">Reminder: {reminder.title}</p>
                    <p className="activity-date">
                      {new Date(reminder.due_date).toLocaleDateString()} at {new Date(reminder.due_date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </p>
                    {reminder.description && (
                      <p className="activity-description">{reminder.description}</p>
                    )}
                  </div>
                ))
              ) : (
                notes.length > 0 ? (
                  notes.slice(0, 3).map((note) => (
                    <div key={note.id} className="activity-item note-activity">
                      <p className="activity-title">Note Added</p>
                      <p className="activity-date">
                        {new Date(note.created_at).toLocaleDateString()} at {new Date(note.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </p>
                      <p className="activity-description">
                        {note.content.length > 100
                          ? `${note.content.substring(0, 100)}...`
                          : note.content}
                      </p>
                    </div>
                  ))
                ) : (
                  <div className="empty-state">
                    <p>No recent activity</p>
                  </div>
                )
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Footer actions */}
      <div className="contact-footer">
        <div className="contact-status">
          <span className="status-badge">Active</span>
        </div>
        <div className="contact-footer-actions">
          <button className="btn-secondary">
            Log Activity
          </button>
          <button 
            className="btn-secondary accent"
            onClick={() => setIsNoteDrawerOpen(true)}
          >
            <FaFileAlt className="btn-icon-left" />
            Add Note
          </button>
          <Link to={`/contacts/${id}/reminders/new`} className="btn-primary">
            Schedule Meeting
          </Link>
        </div>
      </div>

      {/* Rich Notes Drawer */}
      {isNoteDrawerOpen && (
        <div className="drawer-container">
          {/* Backdrop */}
          <div 
            className="drawer-backdrop"
            onClick={() => setIsNoteDrawerOpen(false)}
          ></div>
          
          {/* Drawer */}
          <div className="drawer">
            {/* Drawer header */}
            <div className="drawer-header">
              <div className="drawer-header-left">
                <button 
                  className="btn-icon"
                  onClick={() => setIsNoteDrawerOpen(false)}
                >
                  <FaArrowLeft />
                </button>
                <h2 className="drawer-title">Add Note to {contactFullName}</h2>
              </div>
              <button 
                className="btn-icon"
                onClick={() => setIsNoteDrawerOpen(false)}
              >
                <FaTimes />
              </button>
            </div>
            
            {/* Drawer content */}
            <div className="drawer-content">
              <textarea
                className="note-textarea"
                placeholder="Type your note here. Support for @mentions and #tags."
                value={currentNote}
                onChange={(e) => setCurrentNote(e.target.value)}
              ></textarea>
              
              <div className="note-tags-section">
                <h3 className="section-subheading">Add Tags</h3>
                <div className="quick-tags">
                  <button className="quick-tag">Follow-up</button>
                  <button className="quick-tag">Meeting</button>
                  <button className="quick-tag">Call</button>
                  <button className="quick-tag">Email</button>
                  <button className="add-tag-btn">+ Custom Tag</button>
                </div>
              </div>
              
              <div className="note-links-section">
                <h3 className="section-subheading">Link to Contacts</h3>
                <div className="search-container">
                  <FaSearch className="search-icon" />
                  <input
                    type="text"
                    placeholder="Search contacts to link"
                    className="search-input"
                  />
                </div>
                <p className="note-hint">No contacts found to link</p>
              </div>
            </div>
            
            {/* Drawer footer */}
            <div className="drawer-footer">
              <div className="drawer-footer-left">
                <button className="btn-icon">
                  <FaFileAlt />
                </button>
                <button className="btn-icon">
                  <FaLink />
                </button>
              </div>
              <div className="drawer-footer-right">
                <button 
                  className="btn-secondary"
                  onClick={() => setIsNoteDrawerOpen(false)}
                >
                  Cancel
                </button>
                <button 
                  className="btn-primary"
                  disabled={!currentNote.trim()}
                  onClick={handleAddNote}
                >
                  Save Note
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Connections Drawer - Placeholder for future feature */}
      {isConnectionDrawerOpen && (
        <div className="drawer-container">
          {/* Backdrop */}
          <div 
            className="drawer-backdrop"
            onClick={() => setIsConnectionDrawerOpen(false)}
          ></div>
          
          {/* Drawer */}
          <div className="drawer">
            {/* Drawer header */}
            <div className="drawer-header">
              <div className="drawer-header-left">
                <button 
                  className="btn-icon"
                  onClick={() => setIsConnectionDrawerOpen(false)}
                >
                  <FaArrowLeft />
                </button>
                <h2 className="drawer-title">Contact Connections</h2>
              </div>
              <button 
                className="btn-icon"
                onClick={() => setIsConnectionDrawerOpen(false)}
              >
                <FaTimes />
              </button>
            </div>
            
            {/* Drawer content */}
            <div className="drawer-content">
              <div className="connections-placeholder center">
                <p>Coming soon: Contact graph connections</p>
                <p className="secondary-text">This feature will allow you to map relationships between contacts.</p>
              </div>
            </div>
            
            {/* Drawer footer */}
            <div className="drawer-footer">
              <div className="drawer-footer-right">
                <button 
                  className="btn-secondary"
                  onClick={() => setIsConnectionDrawerOpen(false)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Contact Modal */}
      <EditContactModal
        open={isEditModalOpen}
        onOpenChange={setIsEditModalOpen}
        onSubmit={handleUpdateContact}
        contact={contact}
        loading={false}
      />

      {/* Enhancement Sidebar - The portal handles all positioning */}
      <EnhancementSidebar
        open={showEnhancementSidebar}
        onClose={() => setShowEnhancementSidebar(false)}
        contact={contact}
        enrichedContact={contact}
        enhancementResults={enhancementResults}
        relationships={relationships}
        rawAIOutput={rawAIOutput}
        loading={loadingEnhancement}
        currentStep={enhancementStep}
        progress={enhancementProgress}
        onAccept={handleAcceptAllChanges}
        onReject={() => setShowEnhancementSidebar(false)}
        onFieldAccept={handleAcceptChange}
        onFieldReject={handleRejectChange}
        onViewGraph={() => {/* TODO: Implement graph view */}}
        onSaveRelationship={(relationshipId) => {/* TODO: Implement save relationship */}}
        onIgnoreRelationship={(relationshipId) => {/* TODO: Implement ignore relationship */}}
      />
    </div>
  );
};

export default ContactDetail;
