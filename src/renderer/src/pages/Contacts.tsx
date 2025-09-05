import React, { useState, useCallback } from 'react';
// import { useNavigate } from 'react-router';
import { Contact, ContactUpdateResponse } from '../types';
import { VirtualizedContactTable } from '../components/ContactTable/VirtualizedContactTable';
import UnifiedAddContactModal from '../components/UnifiedAddContactModal';
import { StreamlinedContactModal } from '../components/contact/StreamlinedContactModal';
import { Button } from '../ui';
import { logger } from '../utils/logger';
import { Plus, Download, Upload, ChevronDown } from 'lucide-react';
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
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ErrorMessage } from '../components/ErrorMessage';

interface ContactsApiResponse {
  success: boolean;
  data?: Contact[];
  message?: string;
  error?: string;
}

const Contacts: React.FC = () => {
  // Use unified data for contacts
  const { data: contacts, loading, error, refetch } = useContacts();
  const { mutate: createContact } = useUnifiedMutation();
  const { mutate: updateContact } = useUnifiedMutation();
  const { mutate: deleteContact } = useUnifiedMutation();
  
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const { tContacts, tCommon } = useTranslation();
  const { trackFeatureUsage } = useAnalytics();
  // const navigate = useNavigate();

  // Data fetching is now handled by useContacts hook
  // No need for manual useEffect

  // Local filtering moved to table-level search; keep data source minimal

  const handleUpdate = async (
    contactId: string,
    data: Partial<Contact>
  ): Promise<ContactUpdateResponse> => {
    try {
      const result = await updateContact({
        entityType: 'contact',
        operation: 'update',
        id: contactId,
        data
      });
      
      if (result) {
        // Cache is automatically cleared and subscribers notified by UnifiedDataService
        return { success: true, data: result };
      }
      
      return { success: false, data: {} as Contact, error: 'Update failed' };
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : 'An unknown error occurred';
      logger.error('Error updating contact:', { contactId, error: errorMessage });
      return { success: false, data: {} as Contact, error: errorMessage };
    }
  };

  const handleDelete = async (contactId: string): Promise<void> => {
    try {
      const result = await deleteContact({
        entityType: 'contact',
        operation: 'delete',
        id: contactId
      });
      
      // Delete operation returns true on success, null on failure
      // We need to check explicitly for null since false could be a valid response
      if (result === null) {
        throw new Error('Delete failed');
      }

      // Cache is automatically cleared and subscribers notified by UnifiedDataService
      // Manual refetch not needed due to realtime subscription
      
      // Track analytics
      trackFeatureUsage('contact_delete', { contactId });
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : 'An unknown error occurred';
      logger.error('Error deleting contact:', { contactId, error: errorMessage });
      throw err; // Re-throw to allow ContactTable to handle UI state
    }
  };

  const handleEditContact = (contact: Contact) => {
    setEditingContact(contact);
    setShowEditModal(true);
    trackFeatureUsage('contact_edit_modal_open', { contactId: contact.id });
  };

  // Handler for the new workflow-based ContactModal
  const handleCreateWithWorkflow = async (workflowData: any) => {
    // The new ContactModal handles the entire workflow including:
    // 1. Information collection
    // 2. Duplicate checking 
    // 3. Company processing
    // 4. Contact creation via workflow orchestrator
    
    try {
      setSubmitting(true);
      
      logger.info('Creating contact through workflow', { workflowData });
      
      // ContactModal passes data in this structure:
      // {
      //   ...contactData,        // Direct contact fields
      //   ...finalData,          // Data from last step
      //   workflowData: {        // Step-wise data
      //     information: {...},
      //     deduplication: {...},
      //     company: {...}
      //   }
      // }
      
      logger.debug('Received workflow data structure', { workflowData });
      
      // Extract or create the workflow data structure expected by the orchestrator
      let finalSubmissionData = workflowData.workflowData;
      
      // If no workflowData property, create it from the direct contact data
      if (!finalSubmissionData) {
        // Create information step data from the contact fields
        const informationData = {
          firstName: workflowData.firstName || workflowData.first_name,
          lastName: workflowData.lastName || workflowData.last_name,
          jobTitle: workflowData.jobTitle || workflowData.job_title,
          notes: workflowData.notes,
          emails: workflowData.emails || (workflowData.email ? [{ value: workflowData.email, isPrimary: true }] : []),
          phones: workflowData.phones || (workflowData.phone ? [{ value: workflowData.phone, isPrimary: true }] : []),
          meetingIds: workflowData.meetingIds || []
        };
        
        finalSubmissionData = {
          information: informationData
        };
      }
      
      // Ensure we have the required information step data
      if (!finalSubmissionData.information) {
        throw new Error('Information step data is missing. Please fill out the contact information.');
      }
      
      logger.debug('Submitting to workflow orchestrator', { finalSubmissionData });
      
      // Use unified data service for contact creation
      const result = await createContact({
        entityType: 'contact',
        operation: 'create',
        data: finalSubmissionData
      });
      
      if (result) {
        logger.info('Contact created successfully via unified data service', { 
          contactId: result.id 
        });
        
        await refetch(); // Refresh the data
        setShowAddModal(false);
        
        // Track analytics
        trackFeatureUsage('contact_created_workflow');
        
        return result.data;
      } else {
        throw new Error(result.error || 'Failed to create contact via workflow');
      }
    } catch (error) {
      const err = error as Error;
      logger.error('Error in workflow contact creation:', { error: err.message });
      setLocalError('Error creating contact: ' + (err.message || String(err)));
      throw error;
    } finally {
      setSubmitting(false);
    }
  };

  // Memoize success handlers to prevent infinite re-renders
  const handleAddSuccess = useCallback((result: any) => {
    logger.info('Contact created successfully', { result });
    refetch();
  }, [refetch]);

  const handleEditSuccess = useCallback((result: any) => {
    logger.info('Contact updated successfully', { result });
    refetch();
    setEditingContact(null);
  }, [refetch]);

  const handleEditModalChange = useCallback((open: boolean) => {
    if (!open) {
      setShowEditModal(false);
      setEditingContact(null);
    }
  }, []);

  const editModalInitialData = useCallback(() => {
    if (!editingContact) return undefined;
    
    return {
      firstName: editingContact.first_name,
      lastName: editingContact.last_name,
      jobTitle: editingContact.job_title || undefined,
      company: editingContact.company || undefined,
      notes: editingContact.notes || undefined,
      emails: editingContact.emails?.map(e => ({ value: e.email, isPrimary: e.is_primary })) || [],
      phones: editingContact.phones?.map(p => ({ value: p.phone, isPrimary: p.is_primary })) || [],
      linkedinUrl: editingContact.linkedin || undefined
    };
  }, [editingContact]);

  // Handler for editing contacts with workflow
  const handleEditWithWorkflow = async (workflowData: any) => {
    if (!editingContact) {
      throw new Error('No contact selected for editing');
    }

    try {
      setSubmitting(true);
      
      logger.info('Updating contact through workflow', { 
        contactId: editingContact.id,
        workflowData 
      });
      
      // Extract or create the workflow data structure expected by the orchestrator
      let finalSubmissionData = workflowData.workflowData;
      
      // If no workflowData property, create it from the direct contact data
      if (!finalSubmissionData) {
        // Create information step data from the contact fields
        const informationData = {
          firstName: workflowData.firstName || workflowData.first_name,
          lastName: workflowData.lastName || workflowData.last_name,
          jobTitle: workflowData.jobTitle || workflowData.job_title,
          notes: workflowData.notes,
          emails: workflowData.emails || (workflowData.email ? [{ value: workflowData.email, isPrimary: true }] : []),
          phones: workflowData.phones || (workflowData.phone ? [{ value: workflowData.phone, isPrimary: true }] : []),
          meetingIds: workflowData.meetingIds || []
        };
        
        finalSubmissionData = {
          information: informationData
        };
      }
      
      // Ensure we have the required information step data
      if (!finalSubmissionData.information) {
        throw new Error('Information step data is missing. Please fill out the contact information.');
      }
      
      logger.debug('Submitting to workflow orchestrator for update', { finalSubmissionData });
      
      // Use unified data service for contact update
      const result = await updateContact({
        entityType: 'contact',
        operation: 'update',
        id: editingContact.id,
        data: finalSubmissionData
      });
      
      if (result) {
        logger.info('Contact updated successfully via unified data service', { 
          contactId: editingContact.id 
        });
        
        await refetch(); // Refresh the data
        setShowEditModal(false);
        setEditingContact(null);
        
        // Track analytics
        trackFeatureUsage('contact_updated_workflow', { contactId: editingContact.id });
        
        return result.data;
      } else {
        throw new Error(result.error || 'Failed to update contact via workflow');
      }
    } catch (error) {
      const err = error as Error;
      logger.error('Error in workflow contact update:', { error: err.message });
      setLocalError('Error updating contact: ' + (err.message || String(err)));
      throw error;
    } finally {
      setSubmitting(false);
    }
  };
  
  // Keep the original handler for backward compatibility (if needed elsewhere)
  const handleCreate = async (formData: any) => {
    setSubmitting(true);
    try {
      // Ensure first_name and last_name are strings, not undefined
      const firstName = formData.firstName?.trim();
      const lastName = formData.lastName?.trim();

      // Validation should have already ensured these are not empty
      if (!firstName || !lastName) {
        throw new Error('First name and last name are required');
      }

      // Convert UnifiedContactFormData to Contact format
      const newContact: Partial<Contact> = {
        first_name: firstName,
        last_name: lastName,
        display_name: formData.displayName?.trim() || undefined,
        email:
          formData.emails?.find((e: any) => e.isPrimary)?.value ||
          formData.emails?.[0]?.value ||
          undefined,
        phone:
          formData.phones?.find((p: any) => p.isPrimary)?.value ||
          formData.phones?.[0]?.value ||
          undefined,
        company: formData.company || undefined,
        job_title: formData.jobTitle || undefined,
        linkedin: formData.linkedinUrl || undefined,
        notes: formData.notes || undefined,
      };

      logger.info('Creating contact with data:', {
        formData: {
          firstName: formData.firstName,
          lastName: formData.lastName,
          firstNameLength: formData.firstName?.length,
          lastNameLength: formData.lastName?.length,
        },
        newContact: {
          first_name: newContact.first_name,
          last_name: newContact.last_name,
          firstNameLength: newContact.first_name?.length,
          lastNameLength: newContact.last_name?.length,
        },
      });

      const result = await createContact({
        entityType: 'contact',
        operation: 'create',
        data: newContact
      });

      logger.info('Contact creation result via unified data service:', {
        success: !!result,
        hasData: !!result,
      });

      if (result) {
        const contactId = result.data.id;

        // Add contact methods (temporarily disabled until handlers are implemented)
        try {
          // Add all emails
          if (formData.emails && formData.emails.length > 0) {
            for (const emailEntry of formData.emails) {
              if (emailEntry.value) {
                // TODO: Re-enable when contact:addContactMethod handler is implemented
                logger.debug(
                  'Skipping email addition - contact:addContactMethod not implemented',
                  {
                    contactId,
                    email: emailEntry.value,
                  }
                );
                /*
                await window.api.invoke('contact:addContactMethod', contactId, {
                  method_type: 'email',
                  subtype: 'work',
                  value: emailEntry.value,
                  is_primary: emailEntry.isPrimary,
                });
                */
              }
            }
          }

          // Add all phones
          if (formData.phones && formData.phones.length > 0) {
            for (const phoneEntry of formData.phones) {
              if (phoneEntry.value) {
                // TODO: Re-enable when contact:addContactMethod handler is implemented
                logger.debug(
                  'Skipping phone addition - contact:addContactMethod not implemented',
                  {
                    contactId,
                    phone: phoneEntry.value,
                  }
                );
                /*
                await window.api.invoke('contact:addContactMethod', contactId, {
                  method_type: 'phone',
                  subtype: 'work',
                  value: phoneEntry.value,
                  is_primary: phoneEntry.isPrimary,
                });
                */
              }
            }
          }

          // Add all addresses
          if (formData.addresses && formData.addresses.length > 0) {
            for (const addressEntry of formData.addresses) {
              if (addressEntry.value) {
                // TODO: Re-enable when contact:addContactMethod handler is implemented
                logger.debug(
                  'Skipping address addition - contact:addContactMethod not implemented',
                  {
                    contactId,
                    address: addressEntry.value,
                  }
                );
                /*
                await window.api.invoke('contact:addContactMethod', contactId, {
                  method_type: 'address',
                  subtype: 'work',
                  value: addressEntry.value,
                  is_primary: addressEntry.isPrimary,
                });
                */
              }
            }
          }

          // Add all meeting IDs
          if (formData.meetingIds && formData.meetingIds.length > 0) {
            for (const meeting of formData.meetingIds) {
              if (meeting.meetingId) {
                // TODO: Re-enable when contact:addContactMethod handler is implemented
                logger.debug(
                  'Skipping meeting ID addition - contact:addContactMethod not implemented',
                  {
                    contactId,
                    meetingId: meeting.meetingId,
                  }
                );
                /*
                await window.api.invoke('contact:addContactMethod', contactId, {
                  method_type: 'meeting',
                  subtype: meeting.platform,
                  value: meeting.meetingId,
                  is_primary: meeting.isPrimary,
                });
                */
              }
            }
          }
        } catch (methodError) {
          logger.error('Error adding contact methods:', { error: methodError });
          // Don't fail the whole operation
        }

        await refetch(); // Refresh the data
        setShowAddModal(false); // Close modal on success
      } else {
        throw new Error('Failed to create contact');
      }
    } catch (error) {
      const err = error as Error;
      setLocalError('Error creating contact: ' + (err.message || String(err)));
      throw error; // Re-throw to let modal handle error
    } finally {
      setSubmitting(false);
    }
  };

  // Loading and error states handled by unified data hooks
  if (loading) return <LoadingSpinner />;
  if (error) return <ErrorMessage message={error} />;
  if (localError) return <ErrorMessage message={localError} />;

  return (
    <div className="px-6 py-5 max-w-7xl mx-auto">
      <PageHeader
        title={tContacts('title')}
        description={tContacts('description')}
        actions={
          <div className="flex items-center gap-[var(--spacing-3)]">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="h-9 px-3">
                  <Download className="h-4 w-4 mr-1.5" />
                  {tCommon('import')} / {tCommon('export')}
                  <ChevronDown className="h-4 w-4 ml-1.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem onClick={() => logger.info('Import contacts clicked')}>
                  <Upload className="h-4 w-4 mr-2" />
                  {tCommon('import')} {tContacts('title')}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => logger.info('Export contacts clicked')}>
                  <Download className="h-4 w-4 mr-2" />
                  {tCommon('export')} {tContacts('title')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button onClick={() => setShowAddModal(true)} className="h-9 px-3 bg-blue-primary hover:bg-blue-primary/90 text-blue-primary-foreground">
              <Plus className="h-4 w-4 mr-1.5" />
              {tCommon('add')} {tContacts('title').slice(0, -1)}
            </Button>
          </div>
        }
      />

      <TableCard
        title=""
        elevation="sm"
        aria-label="Contacts table"
        contentId="contacts-table"
      >
        <VirtualizedContactTable
          contacts={contacts || []}
          isLoading={false}
          error={null}
          onUpdateContact={handleUpdate}
          onDeleteContact={handleDelete}
          onEditContact={handleEditContact}
        />
      </TableCard>

      <StreamlinedContactModal
        open={showAddModal}
        onOpenChange={setShowAddModal}
        onSuccess={handleAddSuccess}
        mode="simple"
      />

      {/* Edit Contact Modal */}
      <StreamlinedContactModal
        open={showEditModal}
        onOpenChange={handleEditModalChange}
        onSuccess={handleEditSuccess}
        mode="simple"
        isEditMode={true}
        contactId={editingContact?.id}
        initialData={editModalInitialData()}
      />

    </div>
  );
};

export default Contacts;
