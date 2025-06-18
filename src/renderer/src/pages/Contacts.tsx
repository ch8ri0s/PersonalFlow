import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Contact, ContactUpdateResponse } from '../types';
import ContactTable from '../components/ContactTable';
import { AddContactModal } from '../components/AddContactModal';
import { Button } from '../components/ui/button';
import { 
  Plus, 
  Download, 
  Upload,
  ChevronDown 
} from 'lucide-react';
import { 
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '../components/ui/DropdownMenu';
import { useTranslation } from '../hooks/useTranslation';
import { useAnalytics } from '../hooks/useAnalytics';
import '../styles/Contacts.css';

interface ContactsApiResponse {
  success: boolean;
  data?: Contact[];
  message?: string;
  error?: string;
}

const Contacts: React.FC = () => {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const [showAddModal, setShowAddModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const { tContacts, tCommon } = useTranslation();
  const { trackFeatureUsage, trackClick } = useAnalytics();

  useEffect(() => {
    loadContacts();
  }, []);

  const loadContacts = async () => {
    setLoading(true);
    setError(null);
    try {
      // Track page view and contacts loading
      await trackFeatureUsage('contacts_viewed', { 
        action: 'load_contacts',
        timestamp: new Date().toISOString()
      });
      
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
      setLoading(false);
    }
  };

  const handleCreateContact = () => {
    trackClick('create_contact_button', { 
      source: 'contacts_page',
      action: 'navigate_to_new_contact'
    });
    navigate('/contacts/new');
  };

  const handleUpdateContact = async (contactId: string, data: Partial<Contact>): Promise<ContactUpdateResponse> => {
    try {
      window.api.log('debug', `Contacts: Updating contact ${contactId}`, { source: 'renderer' });
      
      // Track contact update
      await trackFeatureUsage('contact_updated', {
        source: 'contacts_table',
        contact_id: contactId,
        fields_updated: Object.keys(data)
      });
      
      const response = await window.api.updateContact(contactId, data);
      if (!response || !response.success) {
        const errorMsg = response?.error || 'Update failed';
        window.api.log('error', `Failed to update contact ${contactId} - ${errorMsg}`, { source: 'renderer' });
        throw new Error(errorMsg);
      }

      // Refresh the contacts list to show the updated data
      await loadContacts();
      
      return response;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      window.api.log('error', `Error updating contact ${contactId}: ${errorMessage}`, { source: 'renderer' });
      return {
        success: false,
        error: errorMessage,
        data: null
      };
    }
  };

  const handleAddContact = async (form: any) => {
    setSubmitting(true);
    try {
      // Track contact creation attempt
      await trackFeatureUsage('contact_created', {
        source: 'add_contact_modal',
        has_email: !!(form.emails && form.emails[0]),
        has_company: !!form.company,
        has_phone: !!(form.phones && form.phones[0])
      });
      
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
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white tracking-tight">{tContacts('title')}</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            {tContacts('description')}
          </p>
        </div>
        <div className="flex items-center space-x-3">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                className="h-9 px-3 border-gray-300 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
              >
                <Download className="h-4 w-4 mr-1.5" />
                {tCommon('import')} / {tCommon('export')}
                <ChevronDown className="h-4 w-4 ml-1.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 dark:bg-gray-800 dark:border-gray-700">
              <DropdownMenuItem
                onClick={() => window.api.log('info', 'Import contacts clicked')}
                className="cursor-pointer dark:text-gray-300 dark:hover:bg-gray-700 dark:focus:bg-gray-700"
              >
                <Upload className="h-4 w-4 mr-2" />
                {tCommon('import')} {tContacts('title')}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => window.api.log('info', 'Export contacts clicked')}
                className="cursor-pointer dark:text-gray-300 dark:hover:bg-gray-700 dark:focus:bg-gray-700"
              >
                <Download className="h-4 w-4 mr-2" />
                {tCommon('export')} {tContacts('title')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          
          <Button
            onClick={() => setShowAddModal(true)}
            className="h-9 px-3 bg-brand-600 hover:bg-brand-700 dark:bg-brand-700 dark:hover:bg-brand-600 text-white"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            {tCommon('add')} {tContacts('title').slice(0, -1)}
          </Button>
        </div>
      </div>

      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg shadow-sm dark:shadow-gray-900/20 overflow-hidden">
        <ContactTable
          contacts={contacts}
          isLoading={loading}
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
