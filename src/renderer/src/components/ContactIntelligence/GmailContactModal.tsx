import React from 'react';
import { logger } from '../../utils/logger';
import type { ContactSuggestion } from '../../../../types/shared/ContactSuggestion';
import { StreamlinedContactModal } from '../contact/StreamlinedContactModal';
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
  contactId,
  suggestion,
  onAddContact,
  onContactAdded,
  onSuggestionRejected,
  loading: propLoading
}) => {
  // Handle both prop patterns for open state
  const modalOpen = open !== undefined ? open : (isOpen || false);

  const handleClose = () => {
    if (onOpenChange) {
      onOpenChange(false);
    }
    if (onClose) {
      onClose();
    }
  };

  const handleSuccess = async (result: any) => {
    try {
      logger.info('Gmail contact suggestion successfully added', { 
        result, 
        suggestionId: suggestion?.id 
      });

      // Call the legacy onAddContact if provided
      if (onAddContact) {
        onAddContact(result);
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
  };

  // Convert suggestion to streamlined format if available
  const initialData = suggestion ? convertSuggestionToStreamlinedData(suggestion) : undefined;

  return (
    <StreamlinedContactModal
      open={modalOpen}
      onOpenChange={onOpenChange || handleClose}
      onSuccess={handleSuccess}
      initialData={initialData}
      mode="simple"
    />
  );
};

export default GmailContactModal;