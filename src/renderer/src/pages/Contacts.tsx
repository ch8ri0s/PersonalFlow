import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Contact } from '../types';
import ContactTable from '../components/ContactTable';

interface ContactsApiResponse {
  success: boolean;
  data: Contact[];
  message?: string;
}

const Contacts: React.FC = () => {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const navigate = useNavigate();

  useEffect(() => {
    const loadContacts = async () => {
      setIsLoading(true);
      try {
        const result = await window.api.getContacts();
        window.api.log('info', 'Contacts API response received');
        
        let contactsData: Contact[] = [];
        
        // Handle different response formats
        if (Array.isArray(result)) {
          // Direct array response
          contactsData = result;
        } else if (result && typeof result === 'object') {
          // Object response with success and data properties
          if (result.success && Array.isArray(result.data)) {
            contactsData = result.data;
          } else if (!result.success && result.message) {
            window.api.log('error', `Failed to fetch contacts: ${result.message}`);
            setContacts([]);
          } else {
            window.api.log('error', 'Unexpected response format from API');
            setContacts([]);
          }
        } else {
          window.api.log('error', 'Failed to fetch contacts: undefined response');
          setContacts([]);
        }
        
        setContacts(contactsData);
      } catch (error) {
        window.api.log('error', `Error fetching contacts: ${error instanceof Error ? error.message : String(error)}`);
        setContacts([]);
      } finally {
        setIsLoading(false);
      }
    };

    loadContacts();
  }, []);

  const handleCreateContact = () => {
    navigate('/contacts/new');
  };

  return (
    <div className="container mx-auto py-6">
      <div className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight">Contacts</h1>
        <p className="text-muted-foreground">
          Manage your contacts and keep track of your relationships.
        </p>
      </div>

      <ContactTable
        contacts={contacts}
        isLoading={isLoading}
        onCreateContact={handleCreateContact}
      />
    </div>
  );
};

export default Contacts;
