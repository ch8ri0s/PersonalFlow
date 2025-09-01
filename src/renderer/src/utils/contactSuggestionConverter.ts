import type { ContactSuggestion } from '../../../types/shared/ContactSuggestion';
import type { StreamlinedContactData } from '../components/contact/StreamlinedContactModal';

/**
 * Converts a Gmail ContactSuggestion to StreamlinedContactData format
 * This ensures the streamlined modal can accept pre-filled data from Gmail suggestions
 */
export function convertSuggestionToStreamlinedData(suggestion: ContactSuggestion): StreamlinedContactData {
  return {
    firstName: suggestion.additionalData?.suggestedFirstName || suggestion.name.split(' ')[0] || '',
    lastName: suggestion.additionalData?.suggestedLastName || suggestion.name.split(' ').slice(1).join(' ') || '',
    jobTitle: suggestion.additionalData?.title || '',
    company: suggestion.additionalData?.company || '',
    notes: `Gmail contact suggestion - ${suggestion.frequency} interactions, last contact: ${new Date(suggestion.lastContact).toLocaleDateString()}`,
    emails: suggestion.email ? [{ value: suggestion.email, isPrimary: true }] : [],
    phones: suggestion.additionalData?.phone ? [{ value: suggestion.additionalData.phone, isPrimary: true }] : [],
    linkedinUrl: undefined
  };
}

/**
 * Converts StreamlinedContactData back to a format compatible with existing handlers
 * This ensures backward compatibility during the transition
 */
export function convertStreamlinedDataToLegacyFormat(data: StreamlinedContactData) {
  return {
    first_name: data.firstName,
    last_name: data.lastName,
    job_title: data.jobTitle,
    company: data.company,
    notes: data.notes,
    email: data.emails?.find(e => e.isPrimary)?.value || data.emails?.[0]?.value,
    phone: data.phones?.find(p => p.isPrimary)?.value || data.phones?.[0]?.value,
    linkedin: data.linkedinUrl,
    emails: data.emails,
    phones: data.phones
  };
}