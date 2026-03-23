// SPDX-License-Identifier: EUPL-1.2
import type { ContactSuggestion } from '../../../types/shared/ContactSuggestion';
import type { StreamlinedContactData } from '../types/streamlinedContact';

/**
 * Parse name from suggestion
 */
function parseSuggestionName(suggestion: ContactSuggestion): {
  firstName: string;
  lastName: string;
} {
  const parts = suggestion.name.split(' ');
  return {
    firstName: suggestion.additionalData?.suggestedFirstName || parts[0] || '',
    lastName:
      suggestion.additionalData?.suggestedLastName ||
      parts.slice(1).join(' ') ||
      '',
  };
}

/**
 * Generate notes from suggestion metadata
 */
function generateSuggestionNotes(suggestion: ContactSuggestion): string {
  const lastContactDate = new Date(suggestion.lastContact).toLocaleDateString();
  return `Gmail contact suggestion - ${suggestion.frequency} interactions, last contact: ${lastContactDate}`;
}

/**
 * Convert email to structured format
 */
function convertEmail(
  email: string | undefined
): Array<{ value: string; isPrimary: boolean; type: string }> {
  if (!email) return [];
  return [{ value: email, isPrimary: true, type: 'work' }];
}

/**
 * Convert phone to structured format
 */
function convertPhone(
  phone: string | undefined
): Array<{ value: string; isPrimary: boolean; type: string }> {
  if (!phone) return [];
  return [{ value: phone, isPrimary: true, type: 'mobile' }];
}

/**
 * Converts a Gmail ContactSuggestion to StreamlinedContactData format
 * This ensures the streamlined modal can accept pre-filled data from Gmail suggestions
 */
export function convertSuggestionToStreamlinedData(
  suggestion: ContactSuggestion
): StreamlinedContactData {
  const { firstName, lastName } = parseSuggestionName(suggestion);

  return {
    firstName,
    lastName,
    jobTitle: suggestion.additionalData?.title || '',
    companyName: suggestion.additionalData?.company || '',
    notes: generateSuggestionNotes(suggestion),
    emails: convertEmail(suggestion.email),
    phones: convertPhone(suggestion.additionalData?.phone),
    linkedinUrl: undefined,
  };
}

/**
 * Extract primary contact method or fallback to first
 */
function extractPrimaryOrFirst<T extends { isPrimary: boolean; value: string }>(
  items: T[] | undefined
): string | undefined {
  if (!items || items.length === 0) return undefined;
  return items.find((item) => item.isPrimary)?.value || items[0]?.value;
}

/**
 * Converts StreamlinedContactData back to a format compatible with existing handlers
 * This ensures backward compatibility during the transition
 */
export function convertStreamlinedDataToLegacyFormat(
  data: StreamlinedContactData
) {
  return {
    first_name: data.firstName,
    last_name: data.lastName,
    job_title: data.jobTitle,
    company: data.companyName,
    notes: data.notes,
    email: extractPrimaryOrFirst(data.emails),
    phone: extractPrimaryOrFirst(data.phones),
    linkedin: data.linkedinUrl,
    emails: data.emails,
    phones: data.phones,
  };
}
