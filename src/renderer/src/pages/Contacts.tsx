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
  const [filteredContacts, setFilteredContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const { tContacts, tCommon } = useTranslation();
  const { trackFeatureUsage, trackClick } = useAnalytics();

  useEffect(() => {
    const fetchContacts = async () => {
      try {
        setLoading(true);
        const result = await window.api.invoke('contact:getAll');
        
        // Handle ServiceResult format: { success: true, data: [...] }
        if (result && typeof result === 'object' && 'success' in result) {
          if (result.success && result.data) {
            setContacts(Array.isArray(result.data) ? result.data : []);
          } else {
            throw new Error(result.message || 'Failed to load contacts');
          }
        } else {
          // Fallback for raw array format
          setContacts(Array.isArray(result) ? result : []);
        }
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : 'An unknown error occurred';
        setError(errorMessage);
        window.api.invoke('log', 'error', `Error loading contacts: ${errorMessage}`);
      } finally {
        setLoading(false);
      }
    };

    fetchContacts();
  }, []);

  useEffect(() => {
    const lowercasedFilter = searchTerm.toLowerCase();
    // Ensure contacts is an array before filtering
    const contactsArray = Array.isArray(contacts) ? contacts : [];
    const filteredData = contactsArray.filter((item) => {
      return Object.keys(item).some((key) =>
        item[key]?.toString().toLowerCase().includes(lowercasedFilter)
      );
    });
    setFilteredContacts(filteredData);
  }, [contacts, searchTerm]);

  const handleUpdate = async (contactId: string, data: Partial<Contact>) => {
    window.api.invoke('log', 'debug', `Contacts: Updating contact ${contactId}`, { source: 'renderer' });
    try {
      const response = await window.api.invoke('contact:update', contactId, data);
      if (!response.success) {
        const errorMsg = response.error || 'Unknown error';
        setError(`Failed to update contact ${contactId} - ${errorMsg}`);
        window.api.invoke('log', 'error', `Failed to update contact ${contactId} - ${errorMsg}`, { source: 'renderer' });
        return;
      }
      // Refresh contacts list
      const updatedResult = await window.api.invoke('contact:getAll');
      if (updatedResult && updatedResult.success && updatedResult.data) {
        setContacts(Array.isArray(updatedResult.data) ? updatedResult.data : []);
      }
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : 'An unknown error occurred';
      setError(`Error updating contact ${contactId}: ${errorMessage}`);
      window.api.invoke('log', 'error', `Error updating contact ${contactId}: ${errorMessage}`, { source: 'renderer' });
    }
  };

  const handleCreate = async (newContact: Partial<Contact>) => {
    window.api.invoke('log', 'info', 'Creating new contact with data: ' + JSON.stringify({
        firstName: newContact.first_name,
        lastName: newContact.last_name,
        email: newContact.email,
        phone: newContact.phone
    }));

    try {
      const result = await window.api.invoke('contact:create', newContact);

      if (result.success && result.data) {
        window.api.invoke('log', 'info', `Person created successfully: ${result.data?.id || 'unknown ID'}`);
        // Refresh list
        const updatedResult = await window.api.invoke('contact:getAll');
        if (updatedResult && updatedResult.success && updatedResult.data) {
          setContacts(Array.isArray(updatedResult.data) ? updatedResult.data : []);
        }
        setShowAddModal(false); // Close modal on success
      } else {
        throw new Error(result.error || 'Failed to create contact');
      }
    } catch (error) {
      const err = error as Error
      setError('Error creating contact: ' + (err.message || String(err)));
      window.api.invoke('log', 'error', 'Error creating contact: ' + (err.message || String(err)));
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
                onClick={() => window.api.invoke('log', 'info', 'Import contacts clicked')}
                className="cursor-pointer dark:text-gray-300 dark:hover:bg-gray-700 dark:focus:bg-gray-700"
              >
                <Upload className="h-4 w-4 mr-2" />
                {tCommon('import')} {tContacts('title')}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => window.api.invoke('log', 'info', 'Export contacts clicked')}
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
          contacts={filteredContacts}
          isLoading={loading}
          error={error}
          onUpdateContact={handleUpdate}
        />
      </div>
      
      <AddContactModal
        open={showAddModal}
        onOpenChange={setShowAddModal}
        onSubmit={handleCreate}
        loading={submitting}
      />
    </div>
  );
};

export default Contacts;
