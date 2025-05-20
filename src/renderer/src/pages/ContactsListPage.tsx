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
import type { Contact as DBContact } from '../../../types/database';
import type { Contact as UIContact } from '../types/contacts';
import type { Settings } from '../types/settings';
import type { SystemResponse } from '../types/system';
import SearchAndFilter from '../components/SearchAndFilter';
import { Button } from '../components/ui/button';
import { toast } from 'react-hot-toast';
import ContactTable from '../components/ContactTable';

// CSS imports
import '../styles/ContactsList.css';
import '../styles/ContactSearch.css';

// Helper function to convert DB contact to UI contact
const dbToUiContact = (dbContact: DBContact): UIContact => {
  const {
    user_id,
    org_id,
    created_at,
    updated_at,
    ...rest
  } = dbContact;
  
  return {
    ...rest,
    created_at: new Date(created_at).getTime(),
    updated_at: new Date(updated_at).getTime(),
    tags: dbContact.tags || []
  };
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
  const [settings, setSettings] = useState<Settings | null>(null);

  // Load settings
  useEffect(() => {
    const loadSettings = async () => {
      try {
        const response = await window.api.getSettings() as SystemResponse<Settings>;
        if (response.success && response.data) {
          // Ensure we have default values for contact table settings
          const defaultSettings = {
            contactsPerPage: 20,
            contactTableSort: {
              field: 'last_name',
              direction: 'asc'
            },
            contactTableCalculations: {}
          };
          setSettings({
            ...defaultSettings,
            ...response.data
          });
        } else {
          console.error('Failed to load settings:', response.message);
          // Set default settings on error
          setSettings({
            contactsPerPage: 20,
            contactTableSort: {
              field: 'last_name',
              direction: 'asc'
            },
            contactTableCalculations: {}
          });
          toast.error('Failed to load settings');
        }
      } catch (error) {
        console.error('Error loading settings:', error);
        // Set default settings on error
        setSettings({
          contactsPerPage: 20,
          contactTableSort: {
            field: 'last_name',
            direction: 'asc'
          },
          contactTableCalculations: {}
        });
        toast.error('Failed to load settings');
      }
    };
    loadSettings();
  }, []);

  // Save settings when they change
  const handleSettingsChange = async (newSettings: Settings) => {
    try {
      const response = await window.api.saveSettings(newSettings) as SystemResponse<void>;
      if (response.success) {
        setSettings(newSettings);
      } else {
        console.error('Failed to save settings:', response.message);
        toast.error('Failed to save settings');
      }
    } catch (error) {
      console.error('Error saving settings:', error);
      toast.error('Failed to save settings');
    }
  };

  // Fetch all contacts
  useEffect(() => {
    const fetchContacts = async () => {
      try {
        window.api.log('debug', 'Fetching all contacts');
        setIsLoading(true);
        const result = await window.api.getContacts() as SystemResponse<DBContact[]>;
        
        if (result.success && Array.isArray(result.data)) {
          const contacts = result.data.map(dbToUiContact);
          setContacts(contacts);
          setFilteredContacts(contacts);
        } else {
          window.api.log('error', 'Failed to load contacts: ' + (result.message || 'Unknown error'));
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
        <Button onClick={() => navigate('/contacts/new')} className="new-contact-button">
          <FaPlus className="new-contact-icon" />
          Add Contact
        </Button>
      </div>

      <SearchAndFilter
        onSearch={handleSearch}
        onFilter={handleFilter}
        contacts={contacts}
      />

      <ContactTable
        contacts={filteredContacts}
        isLoading={isLoading}
        settings={settings}
        onSettingsChange={handleSettingsChange}
      />
    </div>
  );
};

export default ContactsListPage;
