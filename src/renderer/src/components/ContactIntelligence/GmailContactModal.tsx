import React, { useCallback } from 'react';
import { logger } from '../../utils/logger';
import type { ContactSuggestion } from '../../../../types/shared/ContactSuggestion';
import { ContactModal, type ContactFormData, type ContactSubmissionData } from '../ContactModal';
import { convertSuggestionToStreamlinedData } from '../../utils/contactSuggestionConverter';

interface GmailContactModalProps {
  open?: boolean;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  onClose?: () => void;
  contactId?: string;
  suggestion?: ContactSuggestion;
  onAddContact?: (contact: any) => void;
  onContactAdded?: (suggestion: ContactSuggestion) => void;
  onSuggestionRejected?: (suggestion: ContactSuggestion) => void;
  loading?: boolean;
}

const GmailContactModal: React.FC<GmailContactModalProps> = ({
  open,
  isOpen,
  onOpenChange,
  onClose,
  contactId: _contactId,
  suggestion,
  onAddContact,
  onContactAdded,
  onSuggestionRejected: _onSuggestionRejected,
  loading: _propLoading,
}) => {
  // Handle both prop patterns for open state
  const modalOpen = open !== undefined ? open : isOpen || false;

  const handleClose = useCallback(() => {
    if (onOpenChange) {
      onOpenChange(false);
    }
    if (onClose) {
      onClose();
    }
  }, [onOpenChange, onClose]);

  const handleSubmit = useCallback(async (submissionData: ContactSubmissionData) => {
    try {
      logger.info('Gmail contact suggestion successfully added', {
        suggestionId: suggestion?.id,
      });

      // Call the legacy onAddContact if provided
      if (onAddContact) {
        onAddContact(submissionData.streamlinedData);
      }

      // Call the suggestion-specific callback if provided
      if (onContactAdded && suggestion) {
        onContactAdded(suggestion);
      }

      // Close the modal
      handleClose();
    } catch (error) {
      logger.error('Error handling Gmail contact modal success', { error });
    }
  }, [suggestion, onAddContact, onContactAdded, handleClose]);

  // Convert suggestion to contact form data format if available
  // StreamlinedContactData is compatible with ContactFormData (subset of properties)
  const streamlinedData = suggestion
    ? convertSuggestionToStreamlinedData(suggestion)
    : undefined;

  // Convert to ContactFormData format (compatible subset)
  const initialData: Partial<ContactFormData> | undefined = streamlinedData
    ? {
        firstName: streamlinedData.firstName,
        lastName: streamlinedData.lastName,
        jobTitle: streamlinedData.jobTitle,
        companyName: streamlinedData.companyName,
        notes: streamlinedData.notes,
        linkedinUrl: streamlinedData.linkedinUrl,
        emails: streamlinedData.emails,
        phones: streamlinedData.phones,
      }
    : undefined;

  return (
    <ContactModal
      variant="form"
      mode="create"
      open={modalOpen}
      onOpenChange={onOpenChange || handleClose}
      onSubmit={handleSubmit}
      initialData={initialData}
      displayMode="simple"
    />
  );
};

export default GmailContactModal;
