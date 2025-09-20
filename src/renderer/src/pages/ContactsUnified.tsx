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
import { MergeContactDialog } from '../components/dialogs/MergeContactDialog';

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
  company: formData.company,
  // Convert contact methods back to Contact format
  emails: formData.emails?.map(email => ({
    id: email.id || '',
    contact_id: email.id || '',
    email: email.value,
    is_primary: email.isPrimary || false,
    type: 'work' as const,
    created_at: new Date().toISOString()
  })) || [],
  phones: formData.phones?.map(phone => ({
    id: phone.id || '',
    contact_id: phone.id || '',
    phone: phone.value,
    is_primary: phone.isPrimary || false,
    type: 'work' as const,
    is_whatsapp: false,
    created_at: new Date().toISOString()
  })) || [],
  addresses: formData.addresses?.map(address => {
    // Parse address value back into components if needed
    return {
      id: address.id || '',
      contact_id: address.id || '',
      street: address.value, // For now, treat as full address
      city: '',
      state: '',
      postal_code: '',
      country: '',
      is_primary: address.isPrimary || false,
      type: 'work' as const,
      created_at: new Date().toISOString()
    };
  }) || []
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

  // Merge dialog state
  const [showMergeDialog, setShowMergeDialog] = useState(false);
  const [mergeData, setMergeData] = useState<{
    duplicates: any[];
    newContact: any;
    originalFormData?: UnifiedContactFormData;
  } | null>(null);
  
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
   * Handle contact creation through streamlined workflow with deduplication
   */
  const handleCreate = async (formData: UnifiedContactFormData) => {
    try {
      // Convert UnifiedContactFormData to StreamlinedContactData format
      const streamlinedData = {
        firstName: formData.firstName,
        lastName: formData.lastName,
        jobTitle: formData.jobTitle,
        company: formData.company,
        notes: formData.notes,
        emails: formData.emails?.filter(e => e.value.trim()) || [],
        phones: formData.phones?.filter(p => p.value.trim()) || [],
        linkedinUrl: formData.linkedinUrl,
        meetingIds: formData.meetingIds || []
      };

      // Use streamlined workflow with deduplication enabled
      const workflowOptions = {
        skipDuplicateCheck: false,        // Enable deduplication
        skipCompanyExtraction: false,     // Enable company extraction
        backgroundMode: false,            // Show merge dialog if duplicates found
        createMissingCompanies: true,     // Auto-create companies if needed
        showConfirmation: true,           // Show confirmation dialogs
        duplicateThreshold: 85,           // Show merge screen at 85%+
        autoMergeThreshold: 99.5          // Auto-merge only at 99.5%+
      };

      logger.info('🔍 FRONTEND: Creating contact through streamlined workflow', {
        streamlinedData,
        workflowOptions
      });

      const result = await mutate({
        entityType: 'contact',
        operation: 'create',
        data: {
          streamlinedData,
          workflowOptions
        }
      });

      if (result) {
        // Check if deduplication requires user confirmation
        if (result.requiresConfirmation && result.confirmationData?.duplicates) {
          logger.info('🔍 FRONTEND: Deduplication found potential duplicates', {
            duplicates: result.confirmationData.duplicates
          });

          // Show merge dialog UI instead of proceeding
          console.warn('🚨 MERGE REQUIRED: Duplicate contacts detected!', {
            duplicates: result.confirmationData.duplicates,
            newContact: result.confirmationData.newContactData
          });

          // Show proper merge dialog component
          setMergeData({
            duplicates: result.confirmationData.duplicates,
            newContact: result.confirmationData.newContactData || {
              firstName: formData.firstName,
              lastName: formData.lastName,
              emails: formData.emails,
              phones: formData.phones,
              company: formData.company,
              jobTitle: formData.jobTitle
            },
            originalFormData: formData
          });
          setShowMergeDialog(true);

          // Do NOT close the modal - keep it open for user to edit or cancel
          return;
        }

        // Only proceed if no confirmation required
        logger.info('Contact created successfully through streamlined workflow', {
          contactId: result.contactId || result.id,
          isNewContact: result.isNewContact,
          duplicateAction: result.duplicateAction,
          companyAction: result.companyAction
        });

        setShowAddModal(false);
        // No manual refetch needed - real-time subscription handles it
      }
    } catch (err) {
      logger.error('Failed to create contact:', err as any);

      // Check if this is a deduplication-related error
      if (err instanceof Error && err.message.includes('duplicate')) {
        console.warn('Deduplication prevented contact creation:', err.message);
        // TODO: Handle duplicate detection UI
      }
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

  // Merge dialog handlers
  const handleMerge = async (duplicateId: string) => {
    if (!mergeData) return;

    logger.info('User chose to merge with existing contact', { duplicateId });

    try {
      // TODO: Implement merge logic with the selected duplicate
      // For now, close the merge dialog and add modal
      setShowMergeDialog(false);
      setMergeData(null);
      setShowAddModal(false);

      // Show success message
      logger.info('Contact merged successfully (placeholder)');
    } catch (error) {
      logger.error('Failed to merge contacts:', error as any);
    }
  };

  const handleProceedAnyway = async () => {
    if (!mergeData?.originalFormData) return;

    logger.info('User chose to proceed anyway despite duplicates');

    try {
      // Force create the contact by skipping duplicate check
      const result = await mutate({
        entityType: 'contact',
        operation: 'create',
        data: {
          streamlinedData: mergeData.originalFormData as any,
          workflowOptions: {
            skipDuplicateCheck: true,  // Force skip deduplication
            skipCompanyExtraction: false,
            backgroundMode: false,
            createMissingCompanies: true,
          }
        }
      });

      if (result) {
        logger.info('Contact created successfully (forced)', {
          contactId: (result as any).contactId || (result as any).id
        });

        setShowMergeDialog(false);
        setMergeData(null);
        setShowAddModal(false);
      }
    } catch (error) {
      logger.error('Failed to force create contact:', error as any);
    }
  };

  const handleMergeCancel = () => {
    logger.info('User cancelled merge dialog');
    setShowMergeDialog(false);
    setMergeData(null);
    // Keep the add modal open so user can edit the contact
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

      {/* Merge Dialog */}
      {showMergeDialog && mergeData && (
        <MergeContactDialog
          isOpen={showMergeDialog}
          onClose={handleMergeCancel}
          duplicates={mergeData.duplicates}
          newContact={mergeData.newContact}
          onMerge={handleMerge}
          onProceedAnyway={handleProceedAnyway}
          onCancel={handleMergeCancel}
        />
      )}
    </div>
  );
};

export default ContactsUnified;