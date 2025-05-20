import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  FaPlus,
  FaBuilding,
  FaEnvelope,
  FaPhone,
  FaEllipsisH,
  FaEdit,
  FaTrash,
  FaStar
} from 'react-icons/fa';
import type { Contact as DBContact } from '../../types/database';
import type { Contact as UIContact } from '../types/contacts';
import SearchAndFilter from '../components/SearchAndFilter';
import { Button } from '../components/ui/button';
import { toast } from 'react-hot-toast';

// CSS imports
import '../styles/ContactsList.css';
import '../styles/ContactSearch.css';

// Helper function to convert DB contact to UI contact
const dbToUiContact = (dbContact: DBContact): UIContact => {
  const {
    user_id,
    org_id,
    ...uiContact
  } = dbContact;
  return uiContact as UIContact;
};

interface FilterOptions {
  tags: string[];
  status: string[];
  company: string[];
}

const ContactsListPage: React.FC = () => {
  const navigate = useNavigate();
  const [contacts, setContacts] = useState<UIContact[]>([]);
  const [filteredContacts, setFilteredContacts] = useState<UIContact[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeFilters, setActiveFilters] = useState<FilterOptions>({
    tags: [],
    status: [],
    company: []
  });
  const [selectedContact, setSelectedContact] = useState<string | null>(null);

  // Fetch all contacts
  useEffect(() => {
    const fetchContacts = async () => {
      try {
        window.api.log('debug', 'Fetching all contacts');
        setIsLoading(true);
        const result = await window.api.getContacts();
        
        if (result) {
          if ('success' in result && result.success && Array.isArray(result.data)) {
            const contacts = result.data.map(dbToUiContact);
            setContacts(contacts);
            setFilteredContacts(contacts);
          } else if (Array.isArray(result)) {
            const contacts = result.map(dbToUiContact);
            setContacts(contacts);
            setFilteredContacts(contacts);
          } else {
            window.api.log('error', 'Unexpected contacts response format');
            setContacts([]);
            setFilteredContacts([]);
          }
        } else {
          window.api.log('error', 'Failed to load contacts: undefined response');
          setContacts([]);
          setFilteredContacts([]);
        }
      } catch (error) {
        window.api.log('error', `Error loading contacts: ${error instanceof Error ? error.message : String(error)}`);
        setContacts([]);
        setFilteredContacts([]);
      } finally {
        setIsLoading(false);
      }
    };

    fetchContacts();
  }, []);

  // Filter contacts based on search query and filters
  useEffect(() => {
    let filtered = [...contacts];
    
    // Apply search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(contact => 
        (contact.first_name || '').toLowerCase().includes(query) ||
        (contact.last_name || '').toLowerCase().includes(query) ||
        (contact.email || '').toLowerCase().includes(query) ||
        (contact.company || '').toLowerCase().includes(query)
      );
    }
    
    // Apply tag filters
    if (activeFilters.tags.length > 0) {
      filtered = filtered.filter(contact => {
        const contactTags = contact.tags || [];
        return activeFilters.tags.some(tag => contactTags.includes(tag));
      });
    }
    
    // Apply status filters
    if (activeFilters.status.length > 0) {
      filtered = filtered.filter(contact => 
        activeFilters.status.includes(contact.status || 'Active')
      );
    }
    
    // Apply company filters
    if (activeFilters.company.length > 0) {
      filtered = filtered.filter(contact =>
        contact.company 
          ? activeFilters.company.includes(contact.company)
          : activeFilters.company.includes('No Company')
      );
    }
    
    setFilteredContacts(filtered);
  }, [contacts, searchQuery, activeFilters]);

  // Handle search
  const handleSearch = (query: string) => {
    setSearchQuery(query);
  };
  
  // Handle filter
  const handleFilter = (filters: FilterOptions) => {
    setActiveFilters(filters);
  };
  
  // Handle contact click
  const handleContactClick = (contactId: string) => {
    navigate(`/contacts/${contactId}`);
  };
  
  // Handle contact menu toggle
  const handleContactMenuToggle = (contactId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedContact(prevSelected => prevSelected === contactId ? null : contactId);
  };
  
  // Handle contact delete
  const handleContactDelete = async (contactId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (window.confirm('Are you sure you want to delete this contact?')) {
      try {
        const result = await window.api.deleteContact(contactId);
        if (!Array.isArray(result) && typeof result === 'object' && 'success' in result && (result as any).success) {
          // Remove contact from state
          setContacts(prevContacts => prevContacts.filter(c => c.id !== contactId));
          toast.success('Contact deleted');
        } else if (!Array.isArray(result) && typeof result === 'object' && 'message' in result) {
          toast.error('Failed to delete contact: ' + (result as any).message);
        } else {
          toast.error('Failed to delete contact: Unknown error');
        }
      } catch (error) {
        window.api.log('error', `Error deleting contact: ${error instanceof Error ? error.message : String(error)}`);
        toast.error(
          'Error deleting contact: ' +
            (error instanceof Error ? error.message : 'Unknown error')
        );
      }
    }
    setSelectedContact(null);
  };
  
  // Handle contact edit
  const handleContactEdit = (contactId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    navigate(`/contacts/${contactId}/edit`);
    setSelectedContact(null);
  };
  
  // Get contact initials
  const getContactInitials = (contact: UIContact) => {
    const firstName = contact.first_name || '';
    const lastName = contact.last_name || '';
    
    if (!firstName && !lastName) return '??';
    
    return `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase();
  };

  return (
    <div className="contacts-list-page">
      <div className="contacts-header">
        <h1 className="contacts-title">Contacts</h1>
        <Button 
          className="new-contact-button"
          onClick={() => navigate('/contacts/new')}
        >
          <FaPlus size={12} className="new-contact-icon" />
          New Contact
        </Button>
      </div>
      
      {/* Search and filter component */}
      <SearchAndFilter 
        onSearch={handleSearch} 
        onFilter={handleFilter}
        totalContacts={filteredContacts.length}
      />
      
      {/* Main contacts list */}
      <div className="contacts-table-container">
        {isLoading ? (
          <div className="loading-container">
            <p>Loading contacts...</p>
          </div>
        ) : filteredContacts.length === 0 ? (
          <div className="empty-state">
            <p>No contacts found</p>
            {searchQuery || activeFilters.tags.length > 0 || activeFilters.status.length > 0 || activeFilters.company.length > 0 ? (
              <p className="empty-state-help">Try adjusting your search or filters</p>
            ) : (
              <Button 
                className="empty-state-button"
                onClick={() => navigate('/contacts/new')}
              >
                <FaPlus size={12} />
                Add your first contact
              </Button>
            )}
          </div>
        ) : (
          <table className="contacts-table">
            <thead>
              <tr>
                <th className="contact-name-col">Name</th>
                <th className="contact-company-col">Company</th>
                <th className="contact-email-col">Email</th>
                <th className="contact-phone-col">Phone</th>
                <th className="contact-actions-col"></th>
              </tr>
            </thead>
            <tbody>
              {filteredContacts.map(contact => (
                <tr
                  key={contact.id}
                  className="contact-row"
                  onClick={() => handleContactClick(contact.id)}
                >
                  <td className="contact-name-cell">
                    <div className="contact-name-container">
                      <div className="contact-avatar">
                        {getContactInitials(contact)}
                      </div>
                      <div className="contact-name">
                        {`${contact.first_name || ''} ${contact.last_name || ''}`.trim() || 'Unnamed Contact'}
                      </div>
                    </div>
                  </td>
                  <td className="contact-company-cell">
                    <div className="contact-company">
                      {contact.company ? (
                        <>
                          <FaBuilding className="contact-icon" size={12} />
                          <span>{contact.company}</span>
                        </>
                      ) : (
                        <span className="no-data">No company</span>
                      )}
                    </div>
                  </td>
                  <td className="contact-email-cell">
                    {contact.email ? (
                      <div className="contact-email">
                        <FaEnvelope className="contact-icon" size={12} />
                        <span>{contact.email}</span>
                      </div>
                    ) : (
                      <span className="no-data">No email</span>
                    )}
                  </td>
                  <td className="contact-phone-cell">
                    {contact.phone ? (
                      <div className="contact-phone">
                        <FaPhone className="contact-icon" size={12} />
                        <span>{contact.phone}</span>
                      </div>
                    ) : (
                      <span className="no-data">No phone</span>
                    )}
                  </td>
                  <td className="contact-actions-cell">
                    <div className="contact-actions">
                      <button 
                        className="favorite-button"
                        onClick={(e) => {
                          e.stopPropagation();
                          // Toggle favorite status
                          // TODO: Implement this
                        }}
                      >
                        <FaStar className={`star-icon ${contact.favorite ? 'favorited' : ''}`} size={14} />
                      </button>
                      
                      <div className="contact-menu-container">
                        <button
                          className="contact-menu-button"
                          onClick={(e) => handleContactMenuToggle(contact.id, e)}
                        >
                          <FaEllipsisH size={14} />
                        </button>
                        
                        {selectedContact === contact.id && (
                          <div className="contact-menu">
                            <button
                              className="contact-menu-item"
                              onClick={(e) => handleContactEdit(contact.id, e)}
                            >
                              <FaEdit className="menu-icon" size={12} />
                              <span>Edit</span>
                            </button>
                            <button
                              className="contact-menu-item delete"
                              onClick={(e) => handleContactDelete(contact.id, e)}
                            >
                              <FaTrash className="menu-icon" size={12} />
                              <span>Delete</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

export default ContactsListPage;
