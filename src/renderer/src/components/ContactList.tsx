import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { FaSearch, FaPlus, FaTrash, FaEdit } from 'react-icons/fa';
import '../styles/ContactList.css';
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
      <div className="contact-list empty">
        <p>No contacts found</p>
      </div>
    );
  }

  return (
    <div className="contact-list">
      {contacts.map((contact) => (
        <div
          key={contact.id}
          className="contact-card"
          onClick={() => onContactClick && onContactClick(contact)}
        >
          <div className="contact-info">
            <h3>
              <Link to={`/contacts/${contact.id}`}>
                {contact.first_name} {contact.last_name}
              </Link>
            </h3>
            {contact.company && <p className="company">{contact.company}</p>}
            {contact.job_title && (
              <p className="job-title">{contact.job_title}</p>
            )}
          </div>

          <div className="contact-details">
            {contact.email && (
              <p className="email">
                <i className="fas fa-envelope"></i>
                <a href={`mailto:${contact.email}`}>{contact.email}</a>
              </p>
            )}
            {contact.phone && (
              <p className="phone">
                <i className="fas fa-phone"></i>
                <a href={`tel:${contact.phone}`}>{contact.phone}</a>
              </p>
            )}
          </div>

          {showActions && (
            <div className="contact-actions">
              <Link to={`/contacts/${contact.id}/edit`} className="edit-btn">
                <i className="fas fa-edit"></i>
                Edit
              </Link>
              <Link to={`/contacts/${contact.id}/notes`} className="notes-btn">
                <i className="fas fa-sticky-note"></i>
                Notes
              </Link>
              {onDeleteContact && (
                <button
                  className="delete-btn"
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
                  <i className="fas fa-trash"></i>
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
