import React, { useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Alert,
  AlertDescription,
} from '../../ui';
import { useTranslation } from '../../hooks';

// Import decomposed components
import DuplicateContactsPanel from './DuplicateContactsPanel';
import GmailSuggestionsPanel from './GmailSuggestionsPanel';
import ContactEnhancementPanel from './ContactEnhancementPanel';
import ProfileDataPanel from './ProfileDataPanel';

// Import modals
import DuplicateMergeModal from './DuplicateMergeModal';
import GmailContactModal from './GmailContactModal';
import { ContactModal } from '../ContactModal';

// Import hooks for business logic
import {
  useContactEnhancement,
  useGmailSuggestions,
  useDuplicateDetection,
  useContactModalState,
  useContactIntelligenceAnalytics,
  useContactNameParsing,
} from './hooks';

interface ContactIntelligencePanelProps {
  selectedContactId?: string;
}

const ContactIntelligencePanel: React.FC<ContactIntelligencePanelProps> = ({
  selectedContactId,
}) => {
  // Translation hook
  const { tIntelligence } = useTranslation();

  // Custom hooks for business logic
  const contactEnhancement = useContactEnhancement();
  const gmailSuggestions = useGmailSuggestions();
  const duplicateDetection = useDuplicateDetection();
  const modalState = useContactModalState();
  const analytics = useContactIntelligenceAnalytics();
  const nameParser = useContactNameParsing();

  // Load data on component mount or contact selection change
  useEffect(() => {
    if (selectedContactId) {
      // Load contact data for enhancement
      contactEnhancement.loadContact(selectedContactId);
    } else {
      // Load duplicates and Gmail suggestions for general contact intelligence
      duplicateDetection.scanForDuplicates();
      gmailSuggestions.loadSuggestions();
    }
  }, [
    selectedContactId,
    contactEnhancement,
    duplicateDetection,
    gmailSuggestions,
  ]);

  // Handle Gmail suggestion selection for standard modal
  const handleGmailSuggestionSelect = (suggestion: any) => {
    const parsedContact = nameParser.parseFromGmailSuggestion(suggestion);

    // Convert to UnifiedContactFormData format
    const contactFormData = {
      firstName: parsedContact.firstName,
      lastName: parsedContact.lastName,
      displayName: parsedContact.name,
      emails: [{ id: 'email-0', value: suggestion.email, isPrimary: true }],
      phones: [],
      addresses: [],
      meetingIds: [],
      company: suggestion.additionalData?.company || '',
      jobTitle: '',
      linkedinUrl: '',
      notes: tIntelligence('gmailContactSuggestionNote', {
        frequency: suggestion.frequency,
        date: new Date(suggestion.lastContact).toLocaleDateString(),
      }),
    };

    modalState.openStandardContactModal(contactFormData);

    // Track modal opening
    analytics.trackGmailSuggestion('standard_modal_opened', suggestion.id, {
      email: suggestion.email,
      name: suggestion.name,
      has_parsed_names: !!(parsedContact.firstName || parsedContact.lastName),
    });
  };

  // Handle contact creation from modal
  const handleContactCreate = async (formData: any) => {
    try {
      // Convert form data to contact format and create
      const result = await window.kg.workflow.createContact({
        data: {
          first_name: formData.firstName?.trim() || '',
          last_name: formData.lastName?.trim() || '',
          display_name: formData.displayName?.trim() || undefined,
          email:
            formData.emails?.find((e: any) => e.isPrimary)?.value ||
            formData.emails?.[0]?.value,
          phone:
            formData.phones?.find((p: any) => p.isPrimary)?.value ||
            formData.phones?.[0]?.value,
          company: formData.company || undefined,
          job_title: formData.jobTitle || undefined,
          linkedin: formData.linkedinUrl || undefined,
          notes: formData.notes || undefined,
        },
      });

      if (result.success) {
        // Add contact methods if any
        const contactId = result.data.id;

        // Add all emails
        if (formData.emails?.length > 0) {
          for (const emailEntry of formData.emails) {
            if (emailEntry.value) {
              await window.kg.invoke('contact:addContactMethod', {
                contactId,
                method_type: 'email',
                subtype: 'work',
                value: emailEntry.value,
                is_primary: emailEntry.isPrimary,
              });
            }
          }
        }

        // Add all phones
        if (formData.phones?.length > 0) {
          for (const phoneEntry of formData.phones) {
            if (phoneEntry.value) {
              await window.kg.invoke('contact:addContactMethod', {
                contactId,
                method_type: 'phone',
                subtype: 'work',
                value: phoneEntry.value,
                is_primary: phoneEntry.isPrimary,
              });
            }
          }
        }

        // Close modal and refresh suggestions
        modalState.closeStandardContactModal();
        gmailSuggestions.refresh();

        analytics.trackGmailSuggestion('contact_created', undefined, {
          contact_id: contactId,
          source: 'contact_intelligence_panel',
        });
      } else {
        throw new Error(result.error || 'Failed to create contact');
      }
    } catch (error) {
      analytics.trackError(
        'contact_creation',
        error instanceof Error ? error.message : String(error),
        {
          source: 'contact_intelligence_panel',
        }
      );
      throw error; // Re-throw to let modal handle error display
    }
  };

  // Show contact enhancement for specific contact
  if (selectedContactId) {
    return (
      <div
        className="h-full flex flex-col space-y-4 p-4"
        data-testid="intelligence-enhancement-container"
      >
        {/* Contact Enhancement Panel */}
        <ContactEnhancementPanel
          contact={contactEnhancement.contact}
          loadingProfile={contactEnhancement.enhancement.loading}
          lastEnhanced={
            contactEnhancement.enhancement.profileData ? new Date() : null
          }
          debugInfo={contactEnhancement.enhancement.debugInfo}
          error={contactEnhancement.enhancement.error}
          onLoadContact={() =>
            contactEnhancement.loadContact(selectedContactId)
          }
          onEnhanceContact={() => contactEnhancement.enhance(selectedContactId)}
          selectedContactId={selectedContactId}
        />

        {/* Profile Data Panel */}
        <ProfileDataPanel
          profileData={contactEnhancement.enhancement.profileData}
          loadingProfile={contactEnhancement.enhancement.loading}
          profileError={contactEnhancement.enhancement.error}
          contact={contactEnhancement.contact}
          onLoadProfile={() => contactEnhancement.enhance(selectedContactId)}
        />
      </div>
    );
  }

  // Show duplicates and Gmail suggestions for general contact intelligence
  return (
    <div
      className="h-full flex flex-col"
      data-testid="intelligence-panel-container"
    >
      <Tabs defaultValue="duplicates" className="w-full flex flex-col h-full">
        <TabsList
          className="grid w-full grid-cols-2 m-4 mb-0"
          data-testid="intelligence-panel-tabs"
        >
          <TabsTrigger
            value="duplicates"
            className="flex items-center gap-2"
            data-testid="intelligence-panel-duplicates-tab"
          >
            {tIntelligence('duplicatesTab', {
              count: duplicateDetection.duplicates?.length || 0,
            })}
          </TabsTrigger>
          <TabsTrigger
            value="gmail"
            className="flex items-center gap-2"
            data-testid="intelligence-panel-gmail-tab"
          >
            {tIntelligence('gmailSuggestionsTab', {
              count: gmailSuggestions.suggestions?.length || 0,
            })}
          </TabsTrigger>
        </TabsList>

        <TabsContent
          value="duplicates"
          className="flex-1 flex flex-col p-4"
          data-testid="intelligence-panel-duplicates-content"
        >
          <DuplicateContactsPanel
            duplicates={duplicateDetection.duplicates || []}
            isLoading={duplicateDetection.loading}
            isScanning={duplicateDetection.loading}
            mergeInProgress={null}
            scannedContactsCount={null}
            error={duplicateDetection.error}
            onLoadDuplicates={duplicateDetection.scanForDuplicates}
            onPreviewMerge={(duplicate: any) =>
              modalState.openDuplicatePreviewModal(duplicate)
            }
            onStartMerge={(duplicate: any) =>
              duplicateDetection.mergeDuplicate(duplicate.id)
            }
          />
        </TabsContent>

        <TabsContent
          value="gmail"
          className="flex-1 flex flex-col p-4"
          data-testid="intelligence-panel-gmail-content"
        >
          <GmailSuggestionsPanel
            suggestions={gmailSuggestions.suggestions}
            isLoading={gmailSuggestions.loading}
            loadingMore={false}
            hasMore={
              gmailSuggestions.pagination.currentPage <
              gmailSuggestions.pagination.totalPages
            }
            offset={gmailSuggestions.pagination.currentPage}
            blacklistedIds={gmailSuggestions.blacklist}
            recentlyRejected={null}
            successMessage={null}
            error={gmailSuggestions.error}
            onLoadSuggestions={async () =>
              await gmailSuggestions.loadSuggestions(1)
            }
            onLoadMore={async () =>
              await gmailSuggestions.changePage(
                gmailSuggestions.pagination.currentPage + 1
              )
            }
            onContactClick={(suggestion: any) =>
              modalState.openGmailDetailModal(suggestion)
            }
            onAddContact={handleGmailSuggestionSelect}
            onRejectSuggestion={(suggestion: any) =>
              gmailSuggestions.rejectSuggestion(suggestion.id)
            }
            onUndoRejection={() => {
              /* Handled by suggestions hook */
            }}
            onResetBlacklist={() => gmailSuggestions.reset()}
          />
        </TabsContent>
      </Tabs>

      {/* Summary Alert */}
      {((duplicateDetection.duplicates?.length || 0) > 0 ||
        (gmailSuggestions.suggestions?.length || 0) > 0) && (
        <Alert
          className="m-4 u-strip-surface"
          data-testid="intelligence-panel-summary-alert"
        >
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription data-testid="intelligence-panel-alert-description">
            {(duplicateDetection.duplicates?.length || 0) > 0 && (
              <span>
                {tIntelligence('foundPotentialDuplicatesAlert', {
                  count: duplicateDetection.duplicates.length,
                })}{' '}
              </span>
            )}
            {(gmailSuggestions.suggestions?.length || 0) > 0 && (
              <span>
                {tIntelligence('foundNewSuggestionsAlert', {
                  count: gmailSuggestions.suggestions.length,
                })}
              </span>
            )}
          </AlertDescription>
        </Alert>
      )}

      {/* Modals */}
      <DuplicateMergeModal
        open={modalState.isModalOpen('duplicatePreviewModal')}
        onOpenChange={(open) =>
          !open && modalState.closeDuplicatePreviewModal()
        }
        mergeData={modalState.getModalData('duplicatePreviewModal')}
        onConfirmMerge={async (mergeData, _customMerge) => {
          await duplicateDetection.mergeDuplicate(mergeData.id);
          modalState.closeDuplicatePreviewModal();
        }}
        loading={duplicateDetection.loading}
      />

      <GmailContactModal
        open={modalState.isModalOpen('gmailDetailModal')}
        onOpenChange={(open) => !open && modalState.closeGmailDetailModal()}
        contactId={modalState.getModalData('gmailDetailModal')?.id}
        suggestion={modalState.getModalData('gmailDetailModal')}
        onAddContact={handleContactCreate}
        onContactAdded={() => {
          modalState.closeGmailDetailModal();
          gmailSuggestions.refresh();
        }}
        onSuggestionRejected={(suggestion) =>
          gmailSuggestions.rejectSuggestion(suggestion.id)
        }
        loading={false}
      />

      <ContactModal
        open={modalState.isModalOpen('standardContactModal')}
        onOpenChange={(open: boolean) =>
          !open && modalState.closeStandardContactModal()
        }
        onSubmit={handleContactCreate}
        mode="create"
        initialData={modalState.getModalData('standardContactModal')}
      />
    </div>
  );
};

export default ContactIntelligencePanel;
