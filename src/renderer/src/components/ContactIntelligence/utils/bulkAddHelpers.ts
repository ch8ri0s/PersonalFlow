// SPDX-License-Identifier: EUPL-1.2
import type { ContactSuggestion } from '../../../../../types/shared/ContactSuggestion';
import { logger } from '../../../utils/logger';
import { workflowContactClient } from '../../../ipc/clients';

export interface ContactFormData {
  firstName: string;
  lastName: string;
  email: string;
  company: string;
  jobTitle: string;
  phone: string;
  notes: string;
}

export const initializeContactData = (
  suggestions: ContactSuggestion[],
  tIntelligence: (key: string, params?: any) => string
): Record<string, ContactFormData> => {
  const initialData: Record<string, ContactFormData> = {};

  suggestions.forEach((suggestion) => {
    initialData[suggestion.id] = {
      firstName:
        suggestion.additionalData?.suggestedFirstName ||
        suggestion.name.split(' ')[0] ||
        '',
      lastName:
        suggestion.additionalData?.suggestedLastName ||
        suggestion.name.split(' ').slice(1).join(' ') ||
        '',
      email: suggestion.email,
      company: suggestion.additionalData?.company || '',
      jobTitle: '',
      phone: '',
      notes: tIntelligence('addedFromGmail', {
        frequency: suggestion.frequency,
        date: new Date(suggestion.lastContact).toLocaleDateString(),
      }),
    };
  });

  return initialData;
};

export const createContactFromFormData = async (
  contactData: ContactFormData
): Promise<any> => {
  return await workflowContactClient.createContact({
    contact_data: {
      first_name: contactData.firstName.trim(),
      last_name: contactData.lastName.trim(),
      email: contactData.email.trim(),
      company: contactData.company.trim() || undefined,
      job_title: contactData.jobTitle.trim() || undefined,
      phone: contactData.phone.trim() || undefined,
      notes: contactData.notes.trim() || undefined,
    },
  });
};

export const submitSuggestionFeedback = async (
  suggestion: ContactSuggestion
): Promise<void> => {
  try {
    // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
    await window.kg['gmail:submitFeedback'](
      suggestion.id,
      suggestion.email,
      'thumbs_up',
      'bulk_add_operation',
      'Successfully added from bulk operation',
      suggestion.relevanceScore,
      true
    );
  } catch (feedbackError: unknown) {
    logger.warn(
      'Failed to submit feedback:',
      feedbackError as Record<string, unknown>
    );
  }
};

export const validateContactData = (
  contactData: ContactFormData,
  suggestionName: string,
  tIntelligence: (key: string, params?: any) => string
): string | null => {
  if (!contactData.firstName.trim() || !contactData.email.trim()) {
    return tIntelligence('firstNameEmailRequired', { name: suggestionName });
  }
  return null;
};
