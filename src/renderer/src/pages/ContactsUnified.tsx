/**
 * Unified Contacts Page - Knowledge Graph First
 * 
 * Demonstrates the new unified data architecture:
 * - Single useUnifiedData hook for all data access
 * - Automatic service readiness handling
 * - Real-time updates through subscriptions
 * - Clean separation of domain data (KG) vs app settings
 */

import React, { useState } from 'react';
import { Contact, ContactUpdateResponse } from '../types';
import { UnifiedContactFormData } from '../types/UnifiedContactModal';
import { VirtualizedContactTable } from '../components/ContactTable/VirtualizedContactTable';
import UnifiedAddContactModal from '../components/UnifiedAddContactModal';
import { Button } from '../ui';
import { logger } from '../utils/logger';
import { Plus, Download, Upload, ChevronDown, User } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui';
import { useTranslation } from '../hooks/useTranslation';
import { useAnalytics } from '../hooks/useAnalytics';
import { PageHeader } from '../components/molecules/PageHeader';
import { TableCard } from '../components/organisms/TableCard';

// Import unified data hooks
import { useContacts, useUnifiedMutation } from '../hooks/useUnifiedData';
import { useSettings } from '../hooks/app/useSettings';

// Helper functions to convert between Contact and UnifiedContactFormData
const contactToFormData = (contact: Contact): Partial<UnifiedContactFormData> => ({
  firstName: contact.firstName || '',
  lastName: contact.lastName || '',
  displayName: contact.displayName || '',
  emails: contact.emails?.map(email => ({
    id: email.id?.toString() || '',
    value: email.email || '',
    isPrimary: email.is_primary || false
  })) || [],
  phones: contact.phones?.map(phone => ({
    id: phone.id?.toString() || '',
    value: phone.phone || '',
    isPrimary: phone.is_primary || false
  })) || [],
  addresses: contact.addresses?.map(addr => ({
    id: addr.id?.toString() || '',
    value: `${addr.street || ''} ${addr.city || ''} ${addr.state || ''} ${addr.postal_code || ''}`.trim(),
    isPrimary: addr.is_primary || false
  })) || [],
  meetingIds: [], // Add if needed
  company: contact.company || '',
  jobTitle: contact.jobTitle || '',
  linkedinUrl: contact.linkedinUrl || '',
  notes: contact.notes || ''
});

const formDataToContact = (formData: UnifiedContactFormData): Partial<Contact> => ({
  firstName: formData.firstName,
  lastName: formData.lastName,
  displayName: formData.displayName,
  jobTitle: formData.jobTitle,
  linkedinUrl: formData.linkedinUrl,
  notes: formData.notes,
  // Convert arrays back - simplified for now
  company: formData.company
});

const ContactsUnified: React.FC = () => {
  // Unified data access - automatically handles service readiness and caching
  const { data: contacts, loading, error, refetch } = useContacts(
    undefined, // no filters
    ['company', 'interactions'] // include relations
  );
  
  // Unified mutations for create/update/delete
  const { mutate, loading: mutating } = useUnifiedMutation<Contact>();
  
  // App settings (separate from domain data)
  const { settings } = useSettings();
  
  // Local UI state
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  
  const { tContacts, tCommon } = useTranslation();
  const { trackFeatureUsage } = useAnalytics();

  /**
   * Handle contact updates through unified interface
   */
  const handleUpdate = async (contactId: string, data: Partial<Contact>): Promise<ContactUpdateResponse> => {
    try {
      const updatedContact = await mutate({
        entityType: 'contact',
        operation: 'update',
        id: contactId,
        data
      });

      if (updatedContact) {
        logger.info('Contact updated successfully through unified interface', {
          contactId,
          updatedFields: Object.keys(data)
        });
        // No manual refetch needed - real-time subscription handles it
        
        return {
          success: true,
          data: updatedContact as Contact
        };
      }
      
      return {
        success: false,
        data: {} as Contact,
        error: 'Update failed - no result returned'
      };
    } catch (err) {
      logger.error('Failed to update contact:', err as any);
      return {
        success: false,
        data: {} as Contact,
        error: err instanceof Error ? err.message : 'Update failed'
      };
    }
  };

  /**
   * Handle contact deletion through unified interface
   */
  const handleDelete = async (contactId: string) => {
    try {
      await mutate({
        entityType: 'contact',
        operation: 'delete',
        id: contactId
      });
      
      logger.info('Contact deleted successfully through unified interface', { contactId });
      // No manual refetch needed - real-time subscription handles it
    } catch (err) {
      logger.error('Failed to delete contact:', err as any);
    }
  };

  /**
   * Handle contact creation through unified interface
   */
  const handleCreate = async (formData: UnifiedContactFormData) => {
    try {
      const contactData = formDataToContact(formData);
      const newContact = await mutate({
        entityType: 'contact',
        operation: 'create',
        data: contactData
      });

      if (newContact) {
        logger.info('Contact created successfully through unified interface', {
          contactId: newContact.id
        });
        setShowAddModal(false);
        // No manual refetch needed - real-time subscription handles it
      }
    } catch (err) {
      logger.error('Failed to create contact:', err as any);
    }
  };

  /**
   * Handle contact export
   */
  const handleExport = () => {
    trackFeatureUsage('contact_export');
    // TODO: Implement export through unified interface
    logger.info('Export requested - to be implemented');
  };

  /**
   * Handle contact import  
   */
  const handleImport = () => {
    trackFeatureUsage('contact_import');
    // TODO: Implement import through unified interface
    logger.info('Import requested - to be implemented');
  };

  // Show loading state
  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-2 text-gray-600">Loading contacts...</p>
        </div>
      </div>
    );
  }

  // Show error state
  if (error) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="text-red-500 mb-2">⚠️</div>
          <p className="text-red-600">Error loading contacts: {error}</p>
          <Button onClick={refetch} className="mt-2">
            Retry
          </Button>
        </div>
      </div>
    );
  }

  // Show empty state
  if (!contacts || contacts.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={tContacts('title')}
          description={`${contacts?.length || 0} ${tContacts('contactsCount')}`}
          actions={
            <Button onClick={() => setShowAddModal(true)} className="flex items-center">
              <Plus className="h-4 w-4 mr-2" />
              {tContacts('addContact')}
            </Button>
          }
        />
        
        <div className="flex items-center justify-center h-64">
          <div className="text-center">
            <User className="h-12 w-12 text-gray-400 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No contacts yet</h3>
            <p className="text-gray-500 mb-4">Get started by adding your first contact</p>
            <Button onClick={() => setShowAddModal(true)}>
              <Plus className="h-4 w-4 mr-2" />
              Add Contact
            </Button>
          </div>
        </div>

        {/* Modals */}
        {showAddModal && (
          <UnifiedAddContactModal
            open={showAddModal}
            onOpenChange={setShowAddModal}
            onSubmit={handleCreate}
            loading={mutating}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={tContacts('title')}
        description={`${contacts.length} ${tContacts('contactsCount')}`}
        actions={
          <div className="flex items-center space-x-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" className="flex items-center">
                  <ChevronDown className="h-4 w-4 mr-2" />
                  {tCommon('actions')}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={handleImport}>
                  <Upload className="h-4 w-4 mr-2" />
                  {tContacts('import')}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleExport}>
                  <Download className="h-4 w-4 mr-2" />
                  {tContacts('export')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            
            <Button onClick={() => setShowAddModal(true)} className="flex items-center">
              <Plus className="h-4 w-4 mr-2" />
              {tContacts('addContact')}
            </Button>
          </div>
        }
      />

      <TableCard
        title={tContacts('allContacts')}
        description={tContacts('manageContacts')}
      >
        <VirtualizedContactTable
          contacts={contacts}
          onUpdateContact={handleUpdate}
          onDeleteContact={handleDelete}
          onEditContact={(contact: Contact) => {
            setEditingContact(contact);
            setShowEditModal(true);
          }}
          isLoading={loading || mutating}
        />
      </TableCard>

      {/* Modals */}
      {showAddModal && (
        <UnifiedAddContactModal
          open={showAddModal}
          onOpenChange={setShowAddModal}
          onSubmit={handleCreate}
          loading={mutating}
        />
      )}

      {showEditModal && editingContact && (
        <UnifiedAddContactModal
          open={showEditModal}
          onOpenChange={(open) => {
            setShowEditModal(open);
            if (!open) setEditingContact(null);
          }}
          onSubmit={async (formData: UnifiedContactFormData) => {
            const contactData = formDataToContact(formData);
            await handleUpdate(editingContact.id, contactData);
            setShowEditModal(false);
            setEditingContact(null);
          }}
          mode="edit"
          initialData={contactToFormData(editingContact)}
          loading={mutating}
        />
      )}
    </div>
  );
};

export default ContactsUnified;