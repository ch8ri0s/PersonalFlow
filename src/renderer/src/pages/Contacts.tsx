import React, { useState, useEffect } from 'react';
// import { useNavigate } from 'react-router';
import { Contact, ContactUpdateResponse } from '../types';
import { VirtualizedContactTable } from '../components/ContactTable/VirtualizedContactTable';
import UnifiedAddContactModal from '../components/UnifiedAddContactModal';
import { ContactModal } from '../components/ContactModal';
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

interface ContactsApiResponse {
  success: boolean;
  data?: Contact[];
  message?: string;
  error?: string;
}

const Contacts: React.FC = () => {
  const [contacts, setContacts] = useState<Contact[]>([]);
  // const [filteredContacts, setFilteredContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // const [searchTerm, setSearchTerm] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const { tContacts, tCommon } = useTranslation();
  const { trackFeatureUsage } = useAnalytics();
  // const navigate = useNavigate();

  useEffect(() => {
    const fetchContacts = async () => {
      try {
        setLoading(true);
        const result = await window.api.invoke('contact:getAll');

        // Handle ServiceResult format: { success: true, data: [...] }
        if (result && typeof result === 'object' && 'success' in result) {
          if (result.success && result.data) {
            const contactsData = Array.isArray(result.data) ? result.data : [];
            setContacts(contactsData);
            // Enable virtualization for testing (lowered threshold)
          } else {
            throw new Error(result.message || 'Failed to load contacts');
          }
        } else {
          // Fallback for raw array format
          const contactsData = Array.isArray(result) ? result : [];
          setContacts(contactsData);
        }
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : 'An unknown error occurred';
        setError(errorMessage);
      } finally {
        setLoading(false);
      }
    };

    fetchContacts();
  }, []);

  // Local filtering moved to table-level search; keep data source minimal

  const handleUpdate = async (
    contactId: string,
    data: Partial<Contact>
  ): Promise<ContactUpdateResponse> => {
    try {
      const response = await window.api.invoke(
        'contact:update',
        contactId,
        data
      );
      if (!response.success) {
        const errorMsg = response.error || 'Unknown error';
        setError(`Failed to update contact ${contactId} - ${errorMsg}`);
        return { success: false, data: {} as Contact, error: errorMsg };
      }
      // Refresh contacts list
      const updatedResult = await window.api.invoke('contact:getAll');
      if (updatedResult && updatedResult.success && updatedResult.data) {
        setContacts(
          Array.isArray(updatedResult.data) ? updatedResult.data : []
        );
      }
      return { success: true, data: response.data || ({} as Contact) };
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : 'An unknown error occurred';
      setError(`Error updating contact ${contactId}: ${errorMessage}`);
      return { success: false, data: {} as Contact, error: errorMessage };
    }
  };

  const handleDelete = async (contactId: string): Promise<void> => {
    try {
      const response = await window.api.invoke('contact:delete', contactId);
      if (!response.success) {
        const errorMsg = response.error || 'Unknown error';
        setError(`Failed to delete contact: ${errorMsg}`);
        throw new Error(errorMsg);
      }

      // Remove contact from local state immediately for better UX
      setContacts((prev) => prev.filter((contact) => contact.id !== contactId));

      // Track analytics
      trackFeatureUsage('contact_delete', { contactId });
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : 'An unknown error occurred';
      setError(`Error deleting contact: ${errorMessage}`);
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
      
      // Call the workflow orchestrator endpoint
      const result = await window.api.invoke('contact:workflow:create', finalSubmissionData);
      
      if (result?.success) {
        logger.info('Contact created successfully via workflow', { 
          contactId: result.data?.contactId 
        });
        
        // Refresh the contacts list
        const updatedResult = await window.api.invoke('contact:getAll');
        if (updatedResult && updatedResult.success && updatedResult.data) {
          setContacts(
            Array.isArray(updatedResult.data) ? updatedResult.data : []
          );
        }
        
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
      setError('Error creating contact: ' + (err.message || String(err)));
      throw error;
    } finally {
      setSubmitting(false);
    }
  };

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
      
      // Call the workflow orchestrator update endpoint
      const result = await window.api.invoke('contact:workflow:update', editingContact.id, finalSubmissionData);
      
      if (result?.success) {
        logger.info('Contact updated successfully via workflow', { 
          contactId: editingContact.id 
        });
        
        // Refresh the contacts list
        const updatedResult = await window.api.invoke('contact:getAll');
        if (updatedResult && updatedResult.success && updatedResult.data) {
          setContacts(
            Array.isArray(updatedResult.data) ? updatedResult.data : []
          );
        }
        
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
      setError('Error updating contact: ' + (err.message || String(err)));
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

      const result = await window.api.invoke('contact:create', newContact);

      logger.info('Contact creation result:', {
        success: result?.success,
        hasData: !!result?.data,
        error: result?.error,
        code: result?.code,
        fullResult: result,
      });

      // Log full error details if available
      if (!result?.success) {
        logger.error('Full error details:', {
          error: result?.error,
          message: result?.message,
          code: result?.code,
          data: result?.data,
          stack: result?.stack,
          details: result?.details,
          allKeys: result ? Object.keys(result) : 'no result',
        });
      }

      if (result.success && result.data) {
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

        // Refresh list
        const updatedResult = await window.api.invoke('contact:getAll');
        if (updatedResult && updatedResult.success && updatedResult.data) {
          setContacts(
            Array.isArray(updatedResult.data) ? updatedResult.data : []
          );
        }
        setShowAddModal(false); // Close modal on success
      } else {
        throw new Error(result.error || 'Failed to create contact');
      }
    } catch (error) {
      const err = error as Error;
      setError('Error creating contact: ' + (err.message || String(err)));
      throw error; // Re-throw to let modal handle error
    } finally {
      setSubmitting(false);
    }
  };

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
          contacts={contacts}
          isLoading={loading}
          error={error}
          onUpdateContact={handleUpdate}
          onDeleteContact={handleDelete}
          onEditContact={handleEditContact}
        />
      </TableCard>

      <ContactModal
        open={showAddModal}
        onOpenChange={setShowAddModal}
        onSubmit={handleCreateWithWorkflow}
        mode="create"
        initialStep={1}
      />

      {/* Edit Contact Modal */}
      <ContactModal
        open={showEditModal}
        onOpenChange={(open) => {
          if (!open) {
            setShowEditModal(false);
            setEditingContact(null);
          }
        }}
        onSubmit={handleEditWithWorkflow}
        mode="update"
        initialStep={1}
        initialData={editingContact ? {
          firstName: editingContact.first_name,
          lastName: editingContact.last_name,
          jobTitle: editingContact.job_title,
          company: editingContact.company,
          notes: editingContact.notes,
          emails: editingContact.emails?.map(e => ({ value: e.email, isPrimary: e.is_primary })) || [],
          phones: editingContact.phones?.map(p => ({ value: p.phone, isPrimary: p.is_primary })) || [],
          meetingIds: []
        } : undefined}
      />

    </div>
  );
};

export default Contacts;
