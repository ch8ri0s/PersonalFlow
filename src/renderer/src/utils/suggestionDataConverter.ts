// SPDX-License-Identifier: EUPL-1.2
/**
 * Generic Suggestion Data Converter
 *
 * Converts suggestion data from various sources (Gmail, Office365, LinkedIn, etc.)
 * into UnifiedContactFormData format for the contact modal.
 */

import { UnifiedContactFormData } from '../types/UnifiedContactModal';
import { extractField } from './converters/fieldExtractor';
import { extractNameData } from './converters/nameConverter';
import {
  extractEmails,
  extractPhones,
} from './converters/contactMethodConverter';
import { extractMeetingIds } from './converters/meetingIdConverter';
import { extractNotes } from './converters/notesGenerator';

export interface SuggestionConverterOptions {
  source: string;
  confidence?: number;
  includeNotes?: boolean;
  notePrefix?: string;
}

/**
 * Converts generic suggestion data to UnifiedContactFormData
 * Handles data from any source in a generic way
 */
export function convertSuggestionToFormData(
  suggestionData: any,
  options: SuggestionConverterOptions = { source: 'unknown' }
): Partial<UnifiedContactFormData> {
  if (!suggestionData) {
    return {};
  }

  const { source, confidence = 0.8, includeNotes = true, notePrefix } = options;

  // Extract name data
  const nameData = extractNameData(suggestionData);

  // Build form data
  const formData: Partial<UnifiedContactFormData> = {
    firstName: nameData.firstName,
    lastName: nameData.lastName,
    displayName: nameData.displayName,
    emails: extractEmails(suggestionData),
    phones: extractPhones(suggestionData),
    company:
      extractField(suggestionData, [
        'company',
        'organization',
        'employer',
        'companyName',
        'org',
        'additionalData.company',
        'workInformation.company',
      ]) || '',
    jobTitle:
      extractField(suggestionData, [
        'jobTitle',
        'job_title',
        'title',
        'position',
        'role',
        'additionalData.title',
        'workInformation.title',
      ]) || '',
    linkedinUrl:
      extractField(suggestionData, [
        'linkedinUrl',
        'linkedin',
        'linkedInProfile',
        'profileUrl',
        'socialProfiles.linkedin',
        'links.linkedin',
      ]) || '',
    meetingIds: extractMeetingIds(suggestionData, source),
    notes: extractNotes(
      suggestionData,
      source,
      confidence,
      includeNotes,
      notePrefix
    ),
    addresses: [],
  };

  return formData;
}

/**
 * Specific converter for Gmail suggestions (backward compatibility)
 */
export function convertGmailSuggestionToFormData(
  gmailSuggestion: any
): Partial<UnifiedContactFormData> {
  return convertSuggestionToFormData(gmailSuggestion, {
    source: 'Gmail',
    includeNotes: true,
    notePrefix: 'Gmail contact suggestion',
  });
}

/**
 * Specific converter for Office365 suggestions
 */
export function convertOffice365SuggestionToFormData(
  officeSuggestion: any
): Partial<UnifiedContactFormData> {
  return convertSuggestionToFormData(officeSuggestion, {
    source: 'Office 365',
    includeNotes: true,
    notePrefix: 'Office 365 contact suggestion',
  });
}

/**
 * Specific converter for LinkedIn suggestions
 */
export function convertLinkedInSuggestionToFormData(
  linkedinSuggestion: any
): Partial<UnifiedContactFormData> {
  return convertSuggestionToFormData(linkedinSuggestion, {
    source: 'LinkedIn',
    includeNotes: true,
    notePrefix: 'LinkedIn connection suggestion',
  });
}

export default {
  convertSuggestionToFormData,
  convertGmailSuggestionToFormData,
  convertOffice365SuggestionToFormData,
  convertLinkedInSuggestionToFormData,
};
