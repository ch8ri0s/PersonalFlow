import React, { useState } from 'react';
import { Link } from 'react-router';
import { FaSearch, FaPlus, FaTrash, FaEdit, FaEnvelope, FaPhone, FaStickyNote, FaVideo } from 'react-icons/fa';
import { Contact } from '../types/contacts';
import { useDeleteConfirmation } from '../hooks/useDeleteConfirmation';

interface ContactListProps {
  contacts?: Contact[];
  showActions?: boolean;
  onContactClick?: (contact: Contact) => void;
  onCreateContact?: () => void;
  onDeleteContact?: (contactId: string) => void;
  onEditContact?: (contact: Contact) => void;
}

const ContactList: React.FC<ContactListProps> = ({
  contacts = [],
  showActions = true,
  onContactClick,
  onCreateContact,
  onDeleteContact,
  onEditContact,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [deleteConfirmation, setDeleteConfirmation] = useState<{
    isOpen: boolean;
    contactId: string | null;
    contactName: string;
  }>({
    isOpen: false,
    contactId: null,
    contactName: ''
  });

  const handleDeleteClick = (contact: Contact) => {
    setDeleteConfirmation({
      isOpen: true,
      contactId: contact.id,
      contactName: `${contact.first_name} ${contact.last_name}`.trim()
    });
  };

  const handleDeleteConfirm = () => {
    if (deleteConfirmation.contactId && onDeleteContact) {
      onDeleteContact(deleteConfirmation.contactId);
    }
    setDeleteConfirmation({ isOpen: false, contactId: null, contactName: '' });
  };

  const handleDeleteCancel = () => {
    setDeleteConfirmation({ isOpen: false, contactId: null, contactName: '' });
  };

  if (!contacts || contacts.length === 0) {
    return (
      <div className="flex h-48 flex-col items-center justify-center rounded-md border border-dashed p-8 text-center">
        <p className="text-muted-foreground">No contacts found</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {contacts.map((contact) => (
        <div
          key={contact.id}
          className="rounded-lg border bg-card p-4 shadow-sm transition-colors hover:bg-muted/30"
          onClick={() => onContactClick && onContactClick(contact)}
        >
          <div className="mb-2">
            <h3 className="text-lg font-medium">
              <Link to={`/contacts/${contact.id}`} className="hover:text-primary hover:underline">
                {contact.first_name} {contact.last_name}
              </Link>
            </h3>
            {contact.company && <p className="text-sm text-muted-foreground">{contact.company}</p>}
            {contact.job_title && (
              <p className="text-sm text-muted-foreground">{contact.job_title}</p>
            )}
          </div>

          <div className="space-y-1">
            {/* Email display with multi-field support */}
            {(contact.emails && contact.emails.length > 0) || contact.email ? (
              <div className="flex items-center text-sm">
                <span className="mr-2 inline-flex h-5 w-5 items-center justify-center text-muted-foreground">
                  <FaEnvelope className="h-3.5 w-3.5" />
                </span>
                {contact.emails && contact.emails.length > 0 ? (
                  <div className="flex items-center gap-2">
                    <a 
                      href={`mailto:${contact.emails.find(e => e.is_primary)?.email || contact.emails[0]?.email}`} 
                      className="text-primary hover:underline"
                    >
                      {contact.emails.find(e => e.is_primary)?.email || contact.emails[0]?.email}
                    </a>
                    {contact.emails.length > 1 && (
                      <span className="px-2 py-0.5 text-xs bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200 rounded-full">
                        +{contact.emails.length - 1} more
                      </span>
                    )}
                  </div>
                ) : (
                  <a href={`mailto:${contact.email}`} className="text-primary hover:underline">
                    {contact.email}
                  </a>
                )}
              </div>
            ) : null}
            
            {/* Phone display with multi-field support */}
            {(contact.phones && contact.phones.length > 0) || contact.phone ? (
              <div className="flex items-center text-sm">
                <span className="mr-2 inline-flex h-5 w-5 items-center justify-center text-muted-foreground">
                  <FaPhone className="h-3.5 w-3.5" />
                </span>
                {contact.phones && contact.phones.length > 0 ? (
                  <div className="flex items-center gap-2">
                    <a 
                      href={`tel:${contact.phones.find(p => p.is_primary)?.phone || contact.phones[0]?.phone}`} 
                      className="hover:underline"
                    >
                      {contact.phones.find(p => p.is_primary)?.phone || contact.phones[0]?.phone}
                    </a>
                    {contact.phones.length > 1 && (
                      <span className="px-2 py-0.5 text-xs bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200 rounded-full">
                        +{contact.phones.length - 1} more
                      </span>
                    )}
                    {contact.phones.some(p => p.is_whatsapp) && (
                      <span className="px-2 py-0.5 text-xs bg-green-200 text-green-800 dark:bg-green-800 dark:text-green-200 rounded-full">
                        WhatsApp
                      </span>
                    )}
                  </div>
                ) : (
                  <a href={`tel:${contact.phone}`} className="hover:underline">
                    {contact.phone}
                  </a>
                )}
              </div>
            ) : null}
            
            {/* Meeting IDs display */}
            {contact.meeting_ids && contact.meeting_ids.length > 0 && (
              <div className="flex items-center text-sm">
                <span className="mr-2 inline-flex h-5 w-5 items-center justify-center text-muted-foreground">
                  <FaVideo className="h-3.5 w-3.5" />
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs">
                    {contact.meeting_ids.find(m => m.is_primary)?.meeting_id || contact.meeting_ids[0]?.meeting_id}
                  </span>
                  <span className="px-2 py-0.5 text-xs bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200 rounded-full">
                    {contact.meeting_ids.find(m => m.is_primary)?.platform || contact.meeting_ids[0]?.platform}
                  </span>
                  {contact.meeting_ids.length > 1 && (
                    <span className="px-2 py-0.5 text-xs bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200 rounded-full">
                      +{contact.meeting_ids.length - 1} more
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {showActions && (
            <div className="mt-4 flex items-center justify-end space-x-2 border-t pt-3">
              {onEditContact ? (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onEditContact(contact);
                  }}
                  className="inline-flex items-center rounded-md bg-muted px-2.5 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted/80"
                >
                  <FaEdit className="mr-1.5 h-3.5 w-3.5" />
                  Edit
                </button>
              ) : (
                <Link 
                  to={`/contacts/${contact.id}/edit`} 
                  className="inline-flex items-center rounded-md bg-muted px-2.5 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted/80"
                >
                  <FaEdit className="mr-1.5 h-3.5 w-3.5" />
                  Edit
                </Link>
              )}
              <Link 
                to={`/contacts/${contact.id}/notes`} 
                className="inline-flex items-center rounded-md bg-muted px-2.5 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted/80"
              >
                <FaStickyNote className="mr-1.5 h-3.5 w-3.5" />
                Notes
              </Link>
              {onDeleteContact && (
                <button
                  className="inline-flex items-center rounded-md bg-destructive/10 px-2.5 py-1.5 text-sm font-medium text-destructive hover:bg-destructive/20"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteClick(contact);
                  }}
                >
                  <FaTrash className="mr-1.5 h-3.5 w-3.5" />
                  Delete
                </button>
              )}
            </div>
          )}
        </div>
      ))}

      <ConfirmationModal
        isOpen={deleteConfirmation.isOpen}
        onClose={handleDeleteCancel}
        onConfirm={handleDeleteConfirm}
        title="Delete Contact"
        message={`Are you sure you want to delete ${deleteConfirmation.contactName}? This action cannot be undone.`}
        confirmText="Delete"
        cancelText="Cancel"
        variant="danger"
      />
    </div>
  );
};

export default ContactList;
