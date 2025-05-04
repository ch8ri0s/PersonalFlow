import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  FaArrowLeft,
  FaEdit,
  FaTrash,
  FaPlus,
  FaSyncAlt,
} from 'react-icons/fa';
import '../styles/ContactDetail.css';
import { Contact, Note, Reminder } from '../types';

// API response interfaces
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
  const [activeTab, setActiveTab] = useState<'notes' | 'reminders' | 'details'>(
    'notes'
  );

  useEffect(() => {
    const loadContactDetails = async () => {
      setIsLoading(true);
      try {
        // Load contact
        const contactResult = await window.api.getContactById(id!);

        // Check if the response is already a contact object or has a success/data structure
        if (contactResult) {
          if (contactResult.success === true && contactResult.data) {
            // Success/data structure
            setContact(contactResult.data);
          } else if (contactResult.success === false) {
            // Error response with success=false
            window.api.log('error', `Failed to load contact: ${contactResult.message}`);
          } else {
            // Direct contact object (no success/data wrapper)
            setContact(contactResult);
          }
        } else {
          window.api.log('error', 'Failed to load contact: undefined');
        }

        // Load notes
        try {
          const notesResult = await window.api.getNotesByContactId(id!);
          window.api.log('debug', 'Notes fetch result received');

          // Handle both response formats
          if (notesResult) {
            if (
              notesResult.success === true &&
              Array.isArray(notesResult.data)
            ) {
              // Success/data structure with array
              setNotes(notesResult.data);
            } else if (notesResult.success === false) {
              // Error response
              window.api.log('error', `Failed to load notes: ${notesResult.message}`);
              setNotes([]);
            } else if (Array.isArray(notesResult)) {
              // Direct array response
              setNotes(notesResult);
            } else {
              // Unknown format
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

          // Handle both response formats
          if (remindersResult) {
            if (
              remindersResult.success === true &&
              Array.isArray(remindersResult.data)
            ) {
              // Success/data structure with array
              setReminders(remindersResult.data);
            } else if (remindersResult.success === false) {
              // Error response
              window.api.log('error', `Failed to load reminders: ${remindersResult.message}`);
              setReminders([]);
            } else if (Array.isArray(remindersResult)) {
              // Direct array response
              setReminders(remindersResult);
            } else {
              // Unknown format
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
        if (result.success) {
          navigate('/contacts');
        } else {
          alert('Failed to delete contact: ' + result.message);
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

  if (isLoading) {
    return (
      <div className="loading-indicator">
        <p>Loading contact details...</p>
      </div>
    );
  }

  if (!contact) {
    return (
      <div className="error-state">
        <p>Contact not found.</p>
        <Link to="/contacts" className="btn btn-primary">
          <FaArrowLeft /> Back to Contacts
        </Link>
      </div>
    );
  }

  return (
    <div className="contact-detail-container">
      <div className="contact-detail-header">
        <div className="contact-detail-header-left">
          <Link to="/contacts" className="back-button">
            <FaArrowLeft /> Back
          </Link>
          <h2>Contact Details</h2>
        </div>
        <div className="contact-detail-header-right">
          <Link to={`/contacts/${id}/edit`} className="btn btn-secondary">
            <FaEdit /> Edit
          </Link>
          <button onClick={handleDelete} className="btn btn-danger">
            <FaTrash /> Delete
          </button>
        </div>
      </div>

      <div className="contact-profile">
        <div className="contact-avatar large">
          {`${contact.first_name || ''} ${contact.last_name || ''}`
            .trim()
            .substring(0, 2)
            .toUpperCase() || '??'}
        </div>
        <div className="contact-info">
          <h1>
            {`${contact.first_name || ''} ${contact.last_name || ''}`.trim() ||
              'Unknown Contact'}
          </h1>
          {contact.job_title && (
            <p className="job-title">{contact.job_title}</p>
          )}
          {contact.company && <p className="company">{contact.company}</p>}
          {contact.email && (
            <p className="contact-email">
              <strong>Email:</strong>{' '}
              <a href={`mailto:${contact.email}`}>{contact.email}</a>
            </p>
          )}
          {contact.phone && (
            <p className="contact-phone">
              <strong>Phone:</strong>{' '}
              <a href={`tel:${contact.phone}`}>{contact.phone}</a>
            </p>
          )}
        </div>
      </div>

      <div className="contact-tabs">
        <button
          className={`tab-button ${activeTab === 'notes' ? 'active' : ''}`}
          onClick={() => setActiveTab('notes')}
        >
          Notes
        </button>
        <button
          className={`tab-button ${activeTab === 'reminders' ? 'active' : ''}`}
          onClick={() => setActiveTab('reminders')}
        >
          Reminders
        </button>
        <button
          className={`tab-button ${activeTab === 'details' ? 'active' : ''}`}
          onClick={() => setActiveTab('details')}
        >
          Details
        </button>
      </div>

      <div className="tab-content">
        {activeTab === 'notes' && (
          <div className="notes-tab">
            <div className="section-header">
              <h3>Notes</h3>
              <Link
                to={`/contacts/${id}/notes/new`}
                className="btn btn-primary"
              >
                <FaPlus /> Add Note
              </Link>
            </div>
            {notes.length > 0 ? (
              <div className="notes-list">
                {notes.map((note) => (
                  <div className="note-card" key={note.id}>
                    <div className="note-header">
                      <span className="note-date">
                        {new Date(note.created_at).toLocaleDateString()}
                      </span>
                      <div className="note-actions">
                        <Link
                          to={`/contacts/${id}/notes/${note.id}/edit`}
                          className="btn-icon"
                        >
                          <FaEdit />
                        </Link>
                      </div>
                    </div>
                    <div className="note-content">{note.content}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <p>
                  No notes yet. Add your first note to keep track of your
                  interactions.
                </p>
                <Link
                  to={`/contacts/${id}/notes/new`}
                  className="btn btn-primary"
                >
                  <FaPlus /> Add Note
                </Link>
              </div>
            )}
          </div>
        )}

        {activeTab === 'reminders' && (
          <div className="reminders-tab">
            <div className="section-header">
              <h3>Reminders</h3>
              <Link
                to={`/contacts/${id}/reminders/new`}
                className="btn btn-primary"
              >
                <FaPlus /> Add Reminder
              </Link>
            </div>
            {reminders.length > 0 ? (
              <div className="reminders-list">
                {reminders.map((reminder) => (
                  <div
                    className={`reminder-card ${
                      new Date(reminder.due_date) < new Date() ? 'overdue' : ''
                    }`}
                    key={reminder.id}
                  >
                    <div className="reminder-header">
                      <span className="reminder-date">
                        {new Date(reminder.due_date).toLocaleDateString()}
                        {new Date(reminder.due_date) < new Date() && (
                          <span className="overdue-badge">Overdue</span>
                        )}
                      </span>
                      <div className="reminder-actions">
                        <Link
                          to={`/contacts/${id}/reminders/${reminder.id}/edit`}
                          className="btn-icon"
                        >
                          <FaEdit />
                        </Link>
                      </div>
                    </div>
                    <div className="reminder-title">{reminder.title}</div>
                    <div className="reminder-description">
                      {reminder.description}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <p>
                  No reminders set. Add a reminder to never miss a follow-up.
                </p>
                <Link
                  to={`/contacts/${id}/reminders/new`}
                  className="btn btn-primary"
                >
                  <FaPlus /> Add Reminder
                </Link>
              </div>
            )}
          </div>
        )}

        {activeTab === 'details' && (
          <div className="details-tab">
            <h3>Contact Details</h3>
            <div className="details-grid">
              {contact.address && (
                <div className="detail-item">
                  <span className="detail-label">Address</span>
                  <span className="detail-value">{contact.address}</span>
                </div>
              )}
              {contact.website && (
                <div className="detail-item">
                  <span className="detail-label">Website</span>
                  <a
                    href={contact.website}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {contact.website}
                  </a>
                </div>
              )}
              {contact.linkedin && (
                <div className="detail-item">
                  <span className="detail-label">LinkedIn</span>
                  <a
                    href={contact.linkedin}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {contact.linkedin}
                  </a>
                </div>
              )}
              {contact.twitter && (
                <div className="detail-item">
                  <span className="detail-label">Twitter</span>
                  <a
                    href={`https://twitter.com/${contact.twitter}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    @{contact.twitter}
                  </a>
                </div>
              )}
              {contact.birthday && (
                <div className="detail-item">
                  <span className="detail-label">Birthday</span>
                  {new Date(contact.birthday).toLocaleDateString()}
                </div>
              )}
              {contact.tags && contact.tags.length > 0 && (
                <div className="detail-item full-width">
                  <span className="detail-label">Tags</span>
                  <div className="tags-container">
                    {contact.tags.map((tag: string, index: number) => (
                      <span key={index} className="tag">
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ContactDetail;
