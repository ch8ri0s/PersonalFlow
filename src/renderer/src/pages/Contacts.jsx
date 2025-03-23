import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { FaPlus, FaSearch, FaFilter } from 'react-icons/fa';
import '../styles/Contacts.css';

const Contacts = () => {
  const [contacts, setContacts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => {
    const loadContacts = async () => {
      setIsLoading(true);
      try {
        const result = await window.api.getContacts();
        if (result.success) {
          setContacts(result.data || []);
        } else {
          console.error('Failed to load contacts:', result.message);
        }
      } catch (error) {
        console.error('Error loading contacts:', error);
      } finally {
        setIsLoading(false);
      }
    };

    loadContacts();
  }, []);

  const filteredContacts = contacts.filter(contact => {
    if (!searchTerm) return true;
    
    const searchLower = searchTerm.toLowerCase();
    return (
      contact.full_name.toLowerCase().includes(searchLower) ||
      (contact.email && contact.email.toLowerCase().includes(searchLower)) ||
      (contact.company && contact.company.toLowerCase().includes(searchLower)) ||
      (contact.job_title && contact.job_title.toLowerCase().includes(searchLower))
    );
  });

  return (
    <div className="contacts-container">
      <div className="section-header">
        <h2>Contacts</h2>
        <div className="header-actions">
          <div className="search-container">
            <input
              type="text"
              placeholder="Search contacts..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="search-input"
            />
            <FaSearch className="search-icon" />
          </div>
          <button 
            className="btn btn-outline filter-btn"
            onClick={() => setShowFilters(!showFilters)}
          >
            <FaFilter /> Filter
          </button>
          <Link to="/contacts/new" className="btn btn-primary">
            <FaPlus /> New Contact
          </Link>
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
              {filteredContacts.map(contact => (
                <Link 
                  to={`/contacts/${contact.id}`} 
                  className="contact-card" 
                  key={contact.id}
                >
                  <div className="contact-avatar">
                    {contact.full_name.substring(0, 2).toUpperCase()}
                  </div>
                  <div className="contact-info">
                    <h3>{contact.full_name}</h3>
                    {contact.job_title && <p className="job-title">{contact.job_title}</p>}
                    {contact.company && <p className="company">{contact.company}</p>}
                    {contact.email && <p className="email">{contact.email}</p>}
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <p>No contacts found. Create your first contact to get started.</p>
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