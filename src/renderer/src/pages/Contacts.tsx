import React, { useState, useEffect } from 'react';
// import { useNavigate } from 'react-router';
import { Contact, ContactUpdateResponse } from '../types';
import { VirtualizedContactTable } from '../components/ContactTable/VirtualizedContactTable';
import UnifiedAddContactModal from '../components/UnifiedAddContactModal';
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
import '../styles/Contacts.css';
import { ContactDetailsSidebar } from '../components/SidePanel';
import { mapDBContactToUIContact } from '../types/contacts';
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
  const [submitting, setSubmitting] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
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

  const handleContactView = async (contactId: string) => {
    // Prefer using already-loaded contact if present
    const found = contacts.find((c) => c.id === contactId);
    if (found) {
      setSelectedContact(found);
      setDetailsOpen(true);
      trackFeatureUsage('contact_view', { contactId });
      return;
    }

    // Fallback: fetch full contact and map to UI shape
    try {
      const result = await window.api.invoke('contact:getById', contactId);
      if (result?.success && result.data) {
        const mapped = mapDBContactToUIContact(result.data);
        setSelectedContact(mapped as unknown as Contact);
        setDetailsOpen(true);
        trackFeatureUsage('contact_view', { contactId });
      }
    } catch (err) {
      logger.error('Failed to load contact for side panel', { err, contactId });
    }
  };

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

            <Button onClick={() => setShowAddModal(true)} className="h-9 px-3">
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
          onContactView={handleContactView}
        />
      </TableCard>

      <UnifiedAddContactModal
        open={showAddModal}
        onOpenChange={setShowAddModal}
        onSubmit={handleCreate}
        loading={submitting}
        mode="create"
        source="contact-list"
      />

      {/* Right-side contact details panel */}
      <ContactDetailsSidebar
        open={detailsOpen}
        onClose={() => {
          setDetailsOpen(false);
          setSelectedContact(null);
        }}
        contact={selectedContact}
      />
    </div>
  );
};

export default Contacts;
