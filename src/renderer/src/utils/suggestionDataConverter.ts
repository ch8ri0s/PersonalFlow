/**
 * Generic Suggestion Data Converter
 * 
 * Converts suggestion data from various sources (Gmail, Office365, LinkedIn, etc.)
 * into UnifiedContactFormData format for the contact modal.
 */

import { UnifiedContactFormData, ContactMethodEntry, MeetingIDEntry } from '../types/UnifiedContactModal';
import { generateContactMethodId } from './contactValidation';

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

  const {
    source,
    confidence = 0.8,
    includeNotes = true,
    notePrefix
  } = options;

  // Initialize form data
  const formData: Partial<UnifiedContactFormData> = {};

  // Extract name information - handle multiple possible field names
  const firstName = extractField(suggestionData, [
    'firstName', 'first_name', 'givenName', 'name_first',
    'suggestedFirstName', 'additionalData.suggestedFirstName'
  ]);
  
  const lastName = extractField(suggestionData, [
    'lastName', 'last_name', 'familyName', 'surname', 'name_last',
    'suggestedLastName', 'additionalData.suggestedLastName'
  ]);

  const fullName = extractField(suggestionData, [
    'name', 'displayName', 'fullName', 'display_name'
  ]);

  // Parse name if we have full name but not first/last
  if (fullName && (!firstName || !lastName)) {
    const nameParts = parseFullName(fullName);
    formData.firstName = firstName || nameParts.firstName;
    formData.lastName = lastName || nameParts.lastName;
  } else {
    formData.firstName = firstName || '';
    formData.lastName = lastName || '';
  }

  // Extract display name
  formData.displayName = extractField(suggestionData, [
    'displayName', 'display_name', 'preferredName'
  ]) || '';

  // Extract email information
  const emails: ContactMethodEntry[] = [];
  const emailValue = extractField(suggestionData, [
    'email', 'emailAddress', 'mail', 'primaryEmail', 'email_address'
  ]);
  
  if (emailValue) {
    emails.push({
      id: generateContactMethodId('email'),
      value: emailValue,
      isPrimary: true
    });
  }

  // Check for additional emails array
  const additionalEmails = extractField(suggestionData, [
    'emails', 'emailAddresses', 'additionalEmails'
  ]);
  
  if (Array.isArray(additionalEmails)) {
    additionalEmails.forEach((email: any, index: number) => {
      const emailAddr = typeof email === 'string' ? email : (email.address || email.email || email.value);
      if (emailAddr && !emails.some(e => e.value === emailAddr)) {
        emails.push({
          id: generateContactMethodId('email'),
          value: emailAddr,
          isPrimary: false
        });
      }
    });
  }

  formData.emails = emails.length > 0 ? emails : [{ id: generateContactMethodId('email'), value: '', isPrimary: true }];

  // Extract phone information
  const phones: ContactMethodEntry[] = [];
  const phoneValue = extractField(suggestionData, [
    'phone', 'phoneNumber', 'mobile', 'telephone', 'phone_number',
    'additionalData.phone'
  ]);
  
  if (phoneValue) {
    phones.push({
      id: generateContactMethodId('phone'),
      value: phoneValue,
      isPrimary: true
    });
  }

  // Check for additional phones array
  const additionalPhones = extractField(suggestionData, [
    'phones', 'phoneNumbers', 'additionalPhones'
  ]);
  
  if (Array.isArray(additionalPhones)) {
    additionalPhones.forEach((phone: any) => {
      const phoneNum = typeof phone === 'string' ? phone : (phone.number || phone.phone || phone.value);
      if (phoneNum && !phones.some(p => p.value === phoneNum)) {
        phones.push({
          id: generateContactMethodId('phone'),
          value: phoneNum,
          isPrimary: false
        });
      }
    });
  }

  formData.phones = phones.length > 0 ? phones : [{ id: generateContactMethodId('phone'), value: '', isPrimary: true }];

  // Extract company information
  formData.company = extractField(suggestionData, [
    'company', 'organization', 'employer', 'companyName', 'org',
    'additionalData.company', 'workInformation.company'
  ]) || '';

  // Extract job title
  formData.jobTitle = extractField(suggestionData, [
    'jobTitle', 'job_title', 'title', 'position', 'role',
    'additionalData.title', 'workInformation.title'
  ]) || '';

  // Extract LinkedIn URL
  formData.linkedinUrl = extractField(suggestionData, [
    'linkedinUrl', 'linkedin', 'linkedInProfile', 'profileUrl',
    'socialProfiles.linkedin', 'links.linkedin'
  ]) || '';

  // Extract meeting IDs (for platforms like Zoom, Teams)
  const meetingIds: MeetingIDEntry[] = [];
  const meetingId = extractField(suggestionData, [
    'meetingId', 'zoomId', 'teamsId', 'meetNumber'
  ]);
  
  if (meetingId) {
    // Determine platform based on the meeting ID format or source
    let platform: MeetingIDEntry['platform'] = 'other';
    if (source.toLowerCase().includes('zoom')) {
      platform = 'zoom';
    } else if (source.toLowerCase().includes('teams') || source.toLowerCase().includes('office365')) {
      platform = 'teams';
    } else if (source.toLowerCase().includes('google')) {
      platform = 'google-meet';
    }

    meetingIds.push({
      id: generateContactMethodId('meeting'),
      platform,
      meetingId,
      isPrimary: true
    });
  }

  formData.meetingIds = meetingIds;

  // Generate notes with suggestion context
  const notes: string[] = [];
  
  // Add any existing notes
  const existingNotes = extractField(suggestionData, [
    'notes', 'description', 'bio', 'summary', 'comments'
  ]);
  if (existingNotes) {
    notes.push(existingNotes);
  }

  // Add suggestion context if enabled
  if (includeNotes) {
    const frequency = extractField(suggestionData, ['frequency', 'interactionCount', 'contactCount']);
    const lastContact = extractField(suggestionData, ['lastContact', 'lastInteraction', 'lastSeen']);
    
    let contextNote = notePrefix || `Contact suggestion from ${source}`;
    
    if (frequency) {
      contextNote += ` - ${frequency} interactions`;
    }
    
    if (lastContact) {
      const date = new Date(lastContact);
      if (!isNaN(date.getTime())) {
        contextNote += `, last contact: ${date.toLocaleDateString()}`;
      }
    }
    
    if (confidence && confidence < 1) {
      contextNote += ` (confidence: ${Math.round(confidence * 100)}%)`;
    }
    
    notes.push(contextNote);
  }

  formData.notes = notes.join('\n\n');

  // Initialize addresses (empty for now, but can be extended)
  formData.addresses = [];

  return formData;
}

/**
 * Extracts a field value using multiple possible field paths
 */
function extractField(data: any, fieldPaths: string[]): any {
  if (!data) return undefined;

  for (const path of fieldPaths) {
    const value = getNestedValue(data, path);
    if (value !== undefined && value !== null && value !== '') {
      return value;
    }
  }

  return undefined;
}

/**
 * Gets a nested value from an object using dot notation
 */
function getNestedValue(obj: any, path: string): any {
  if (!obj || !path) return undefined;
  
  return path.split('.').reduce((current, key) => {
    return current && current[key] !== undefined ? current[key] : undefined;
  }, obj);
}

/**
 * Parses a full name into first and last name components
 */
function parseFullName(fullName: string): { firstName: string; lastName: string } {
  if (!fullName || typeof fullName !== 'string') {
    return { firstName: '', lastName: '' };
  }

  const parts = fullName.trim().split(/\s+/);
  
  if (parts.length === 0) {
    return { firstName: '', lastName: '' };
  } else if (parts.length === 1) {
    return { firstName: parts[0], lastName: '' };
  } else {
    return { 
      firstName: parts[0], 
      lastName: parts.slice(1).join(' ') 
    };
  }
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
    notePrefix: 'Gmail contact suggestion'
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
    notePrefix: 'Office 365 contact suggestion'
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
    notePrefix: 'LinkedIn connection suggestion'
  });
}

export default {
  convertSuggestionToFormData,
  convertGmailSuggestionToFormData,
  convertOffice365SuggestionToFormData,
  convertLinkedInSuggestionToFormData
};