import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Contact } from '../types';
import ContactTable from '../components/ContactTable';
import { AddContactModal } from '../components/AddContactModal';
import { Button } from '../components/ui/button';
import { PlusIcon, UsersIcon } from 'lucide-react';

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
      console.log('Updating contact in Contacts.tsx:', id, data);
      window.api.log('debug', `Contacts: Updating contact ${id} with data: ${JSON.stringify(data)}`);
      
      // Optimistically update the UI
      setContacts(prevContacts => 
        prevContacts.map(contact => 
          contact.id === id ? { ...contact, ...data, updated_at: Date.now() } : contact
        )
      );
      
      try {
        // Find the full contact data from state
        const existingContact = contacts.find(c => c.id === id);
        if (!existingContact) {
          console.error(`Contact with ID ${id} not found in local state`);
          // Still continue with partial data
        }
        
        // Create a complete contact object with existing data + updates
        const contactToUpdate = existingContact 
          ? { ...existingContact, ...data, updated_at: Date.now() }
          : { id, ...data, updated_at: Date.now() };
        
        console.log('Making API call with data:', contactToUpdate);
        
        // Call the updateContact API - using direct object with ID
        const result = await window.api.updateContact(id, contactToUpdate);
        console.log('API updateContact result:', result);
        
        if (result && result.success) {
          window.api.log('info', `Contact updated successfully: ${id}`);
          console.log('Contact updated successfully');
        } else {
          console.error('API returned error:', result);
          window.api.log('error', `API error: ${result?.error || 'Unknown error'}`);
          
          // Keep optimistic update anyway
          console.log('Keeping optimistic update despite API errors');
        }
      } catch (updateError) {
        console.error('Update error:', updateError);
        window.api.log('error', `Contact update API error: ${updateError instanceof Error ? updateError.message : String(updateError)}`);
        
        // Keep optimistic update for better UX
        console.log('Error occurred but keeping optimistic update');
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error('Overall error:', error);
      window.api.log('error', `Error updating contact: ${errorMessage}`);
      
      // Keep optimistic update for better UX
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
    <div className="px-6 py-5 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 tracking-tight">Contacts</h1>
          <p className="text-sm text-gray-500 mt-1">
            Manage your contacts and keep track of your relationships.
          </p>
        </div>
        <Button
          onClick={() => setShowAddModal(true)}
          className="h-9 px-3 bg-brand-600 hover:bg-brand-700 text-white"
        >
          <PlusIcon className="h-4 w-4 mr-1.5" />
          Add Contact
        </Button>
      </div>

      <div className="bg-white border border-gray-200 rounded-lg shadow-sm overflow-hidden">
        <ContactTable
          contacts={contacts}
          isLoading={isLoading}
          error={error}
          onUpdateContact={handleUpdateContact}
          onRetry={loadContacts}
        />
      </div>
      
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
