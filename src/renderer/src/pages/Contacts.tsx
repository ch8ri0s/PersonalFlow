import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Contact } from '../types';
import ContactTable from '../components/ContactTable';
import { AddContactModal } from '../components/AddContactModal';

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
  const [showAddModal, setShowAddModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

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

  const handleAddContact = async (form: any) => {
    setSubmitting(true);
    try {
      window.api.log('info', 'Creating new contact with data: ' + JSON.stringify({
        first_name: form.first_name,
        last_name: form.last_name,
        email: form.emails[0] || null,
        company: form.company || null,
      }));
      
      // Check if API is available in a type-safe way
      const api = window.api as any;
      if (!api || typeof api.createContact !== 'function') {
        throw new Error('Contact API not available - application may still be initializing');
      }
      
      const newContact = {
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        email: form.emails[0] || null,
        emails: form.emails,
        description: form.description || null,
        company: form.company || null,
        phone: form.phones[0] || null,
        phones: form.phones,
        linkedin: form.linkedin_link || null,
        created_at: Date.now(),
        updated_at: Date.now(),
      };
      
      // Use the API to create the contact
      const result = await api.createContact(newContact);
      
      if (!result) {
        throw new Error('No response from contact creation API');
      }
      
      if (result.error || !result.success) {
        throw new Error(result.error?.message || result.message || 'Failed to create contact');
      }
      
      // Log success
      window.api.log('info', `Person created successfully: ${result.data?.id || 'unknown ID'}`);
      
      // Close modal and reload contacts
      setShowAddModal(false);
      await loadContacts();
    } catch (error: any) {
      console.error('Error creating contact:', error);
      window.api.log('error', 'Error creating contact: ' + (error.message || String(error)));
      setError(`Failed to create contact: ${error.message || 'Unknown error'}`);
      // Keep the modal open so the user can try again
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container mx-auto py-6">
      <div className="w-full flex justify-end mb-4">
        <button
          className="h-8 px-4 text-xs font-bold bg-primary text-white rounded-lg hover:bg-primary/90 w-full sm:w-auto"
          onClick={() => setShowAddModal(true)}
        >
          + Add Contact
        </button>
      </div>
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
        onUpdateContact={handleUpdateContact}
        onRetry={loadContacts}
      />
      <AddContactModal
        open={showAddModal}
        onOpenChange={setShowAddModal}
        onSubmit={handleAddContact}
        loading={submitting}
      />
    </div>
  );
};

export default Contacts;
