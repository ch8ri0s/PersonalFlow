import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { FaPlus, FaSearch, FaFilter, FaUserPlus } from 'react-icons/fa';
import '../styles/Contacts.css';
import { Contact } from '../types';

interface ContactsApiResponse {
  success: boolean;
  data: Contact[];
  message?: string;
}

const Contacts: React.FC = () => {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [showFilters, setShowFilters] = useState<boolean>(false);

  useEffect(() => {
    const loadContacts = async () => {
      setIsLoading(true);
      try {
        const result = await window.api.getContacts();
        let contactsData = [];
        
        // Handle different response formats
        if (Array.isArray(result)) {
          // Direct array response
          contactsData = result;
        } else if (result && result.success === true && Array.isArray(result.data)) {
          // Success/data structure
          contactsData = result.data;
        } else if (result && result.success === false) {
          console.error('Error loading contacts:', result.message);
        } else {
          console.error('Unexpected response format:', result);
        }
        
        setContacts(contactsData);
      } catch (error) {
        console.error('Error loading contacts:', error);
      } finally {
        setIsLoading(false);
      }
    };

    loadContacts();
  }, []);

  const filteredContacts = contacts.filter((contact) => {
    if (!searchTerm) return true;

    const searchLower = searchTerm.toLowerCase();
    const fullName = `${contact.first_name || ''} ${
      contact.last_name || ''
    }`.trim();

    return (
      fullName.toLowerCase().includes(searchLower) ||
      (contact.email && contact.email.toLowerCase().includes(searchLower)) ||
      (contact.company &&
        contact.company.toLowerCase().includes(searchLower)) ||
      (contact.job_title &&
        contact.job_title.toLowerCase().includes(searchLower))
    );
  });

  return (
    <div className="contacts-container">
      <div className="contacts-header">
        <h2>Contacts</h2>
        <div className="contacts-actions">
          <div className="search-container">
            <FaSearch className="search-icon" />
            <input
              type="text"
              placeholder="Search contacts..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="search-input"
            />
          </div>
        </div>
      </div>

      {showFilters && (
        <div className="filters-container">
          {/* Filter options will go here */}
          <div className="filter-group">
            <label>Status</label>
            <select className="form-control">
              <option value="">All</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="loading-indicator">
          <p>Loading contacts...</p>
        </div>
      ) : (
        <div className="contacts-list-container">
          {filteredContacts.length > 0 ? (
            <div className="contacts-grid">
              {filteredContacts.map((contact) => {
                const fullName = `${contact.first_name || ''} ${
                  contact.last_name || ''
                }`.trim();
                return (
                  <Link
                    to={`/contacts/${contact.id}`}
                    className="contact-card"
                    key={contact.id}
                  >
                    <div className="contact-avatar">
                      {fullName.substring(0, 2).toUpperCase() || '??'}
                    </div>
                    <div className="contact-info">
                      <h3>{fullName || 'Unnamed Contact'}</h3>
                      {contact.job_title && (
                        <p className="job-title">{contact.job_title}</p>
                      )}
                      {contact.company && (
                        <p className="company">{contact.company}</p>
                      )}
                      {contact.email && (
                        <p className="email">{contact.email}</p>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="empty-state">
              <p>
                No contacts found. Create your first contact to get started.
              </p>
              <Link to="/contacts/new" className="btn btn-primary">
                <FaPlus /> New Contact
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default Contacts;
