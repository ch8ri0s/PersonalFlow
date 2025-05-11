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
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    loadContacts();
  }, []);

  const loadContacts = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await window.api.getContacts();
      window.api.log('info', 'Contacts API response received');
      
      let contactsData: Contact[] = [];
      if (Array.isArray(result)) {
        contactsData = result;
      } else if (result && result.success && Array.isArray(result.data)) {
        contactsData = result.data;
      } else {
        throw new Error('Invalid response format');
      }
      
      setContacts(contactsData);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setError(`Failed to load contacts: ${errorMessage}`);
      window.api.log('error', `Error loading contacts: ${errorMessage}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateContact = () => {
    navigate('/contacts/new');
  };

  const handleUpdateContact = async (id: string, data: Partial<Contact>) => {
    try {
      // This is a workaround for the API issue
      // First, store the current state so we can revert if needed
      const originalContacts = [...contacts];
      
      // Optimistically update the UI
      setContacts(prevContacts => 
        prevContacts.map(contact => 
          contact.id === id ? { ...contact, ...data, updated_at: Date.now() } : contact
        )
      );
      
      // Try to update using the available API
      try {
        // Use bracket notation with type casting to handle both cases
        const api = window.api as any;
        let updateSuccess = false;
        
        if (api['contact:update']) {
          await api['contact:update'](id, data);
          updateSuccess = true;
        } else if (api.updateContact) {
          await api.updateContact({ id, ...data });
          updateSuccess = true;
        }
        
        if (!updateSuccess) {
          window.api.log('debug', 'Update API not available, using optimistic update only');
        } else {
          window.api.log('info', `Contact updated: ${id}`);
        }
      } catch (updateError) {
        // If the update fails, revert to original state and log error
        setContacts(originalContacts);
        throw updateError;
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      window.api.log('error', `Error updating contact: ${errorMessage}`);
    }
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
        error={error}
        onCreateContact={handleCreateContact}
        onUpdateContact={handleUpdateContact}
        onRetry={loadContacts}
      />
    </div>
  );
};

export default Contacts;
