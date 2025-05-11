import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { FaSearch, FaPlus, FaTrash, FaEdit, FaEnvelope, FaPhone, FaStickyNote } from 'react-icons/fa';
import { Contact, ContactListProps } from '../types';

const ContactList: React.FC<ContactListProps> = ({
  contacts = [],
  showActions = true,
  onContactClick,
  onCreateContact,
  onDeleteContact,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');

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
            {contact.email && (
              <p className="flex items-center text-sm">
                <span className="mr-2 inline-flex h-5 w-5 items-center justify-center text-muted-foreground">
                  <FaEnvelope className="h-3.5 w-3.5" />
                </span>
                <a href={`mailto:${contact.email}`} className="text-primary hover:underline">
                  {contact.email}
                </a>
              </p>
            )}
            {contact.phone && (
              <p className="flex items-center text-sm">
                <span className="mr-2 inline-flex h-5 w-5 items-center justify-center text-muted-foreground">
                  <FaPhone className="h-3.5 w-3.5" />
                </span>
                <a href={`tel:${contact.phone}`} className="hover:underline">
                  {contact.phone}
                </a>
              </p>
            )}
          </div>

          {showActions && (
            <div className="mt-4 flex items-center justify-end space-x-2 border-t pt-3">
              <Link 
                to={`/contacts/${contact.id}/edit`} 
                className="inline-flex items-center rounded-md bg-muted px-2.5 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted/80"
              >
                <FaEdit className="mr-1.5 h-3.5 w-3.5" />
                Edit
              </Link>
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
                    if (
                      window.confirm(
                        'Are you sure you want to delete this contact?'
                      )
                    ) {
                      onDeleteContact(contact.id);
                    }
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
    </div>
  );
};

export default ContactList;
