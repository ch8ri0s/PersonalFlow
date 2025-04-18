import React from 'react';
import { Link } from 'react-router-dom';
import PropTypes from 'prop-types';
import './ContactList.css';

const ContactList = ({ contacts, showActions = true }) => {
  if (!contacts || contacts.length === 0) {
    return (
      <div className="contact-list empty">
        <p>No contacts found</p>
      </div>
    );
  }

  return (
    <div className="contact-list">
      {contacts.map(contact => (
        <div key={contact.id} className="contact-card">
          <div className="contact-info">
            <h3>
              <Link to={`/contacts/${contact.id}`}>
                {contact.firstName} {contact.lastName}
              </Link>
            </h3>
            {contact.company && (
              <p className="company">{contact.company}</p>
            )}
            {contact.jobTitle && (
              <p className="job-title">{contact.jobTitle}</p>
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
            </div>
          )}
        </div>
      ))}
    </div>
  );
};

ContactList.propTypes = {
  contacts: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      firstName: PropTypes.string,
      lastName: PropTypes.string,
      company: PropTypes.string,
      jobTitle: PropTypes.string,
      email: PropTypes.string,
      phone: PropTypes.string
    })
  ).isRequired,
  showActions: PropTypes.bool
};

export default ContactList; 