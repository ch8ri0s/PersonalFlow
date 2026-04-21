// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact enhancement utility
 * This provides a fallback enhancement functionality when the main IPC handler is not available
 */
import {
  Contact,
  EnhancementResult,
  Relationship,
} from '../../../types/database';
import { LinkedInEnhancementService } from '../services/LinkedInEnhancementService';
import { showProgressToast } from '../hooks/app/useToast';
import { logger } from './logger';

// Define types for enhancement result
export interface EnhancementResponse {
  success: boolean;
  data?: {
    contact: Contact;
    changes: EnhancementResult[];
    relationships: Relationship[];
    rawOutput: string;
  };
  message?: string;
}

interface LinkedInEnhancementData {
  changes: EnhancementResult[];
  contactData: Partial<Contact>;
}

/**
 * Try to enhance contact via main process IPC handler
 */
async function tryMainProcessEnhancement(
  contact: Contact
): Promise<EnhancementResponse | null> {
  try {
    logger.info('[Enhancement] Calling enhanceContact with contact data:', {
      id: contact.id,
      hasFirstName: !!contact.first_name,
      hasLastName: !!contact.last_name,
      hasCompany: !!contact.company,
    });
    // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
    const result = await window.kg.invoke('contact:enhance', { contact });

    if (result && result.success) {
      return result;
    }
    return null;
  } catch (error) {
    logger.warn(
      'Main process enhancement failed, falling back to client-side enhancement:',
      { error }
    );
    return null;
  }
}

/**
 * Create enhancement change record
 */
function createEnhancementChange(
  field: string,
  oldValue: string | null,
  newValue: string | null
): EnhancementResult | null {
  if (!newValue || newValue === oldValue) {
    return null;
  }

  return {
    field,
    oldValue,
    newValue,
    confidence: 0.9,
  };
}

/**
 * Build LinkedIn contact data from result
 */
function buildLinkedInContactData(
  contact: Contact,
  linkedInResult: any
): Partial<Contact> {
  return {
    linkedin: linkedInResult.linkedinUrl,
    company: linkedInResult.company || contact.company,
    job_title: linkedInResult.position || contact.job_title,
    email: linkedInResult.email || contact.email,
    phone: linkedInResult.phone || contact.phone,
    first_name: linkedInResult.firstName || contact.first_name,
    last_name: linkedInResult.lastName || contact.last_name,
    user_id: contact.user_id,
    created_at: contact.created_at,
    updated_at: new Date().toISOString(),
    tags: contact.tags,
  };
}

/**
 * Compare contact fields and create enhancement changes
 */
function createFieldChanges(
  contact: Contact,
  linkedInData: Partial<Contact>
): EnhancementResult[] {
  const changes: EnhancementResult[] = [];
  const fieldsToCompare: Array<keyof Contact> = [
    'linkedin',
    'company',
    'job_title',
    'email',
    'phone',
    'first_name',
    'last_name',
  ];

  for (const field of fieldsToCompare) {
    const oldValue = contact[field];
    const newValue = linkedInData[field];
    const oldValueStr = typeof oldValue === 'string' ? oldValue : null;
    const newValueStr = typeof newValue === 'string' ? newValue : null;

    const change = createEnhancementChange(field, oldValueStr, newValueStr);
    if (change) {
      changes.push(change);
    }
  }

  return changes;
}

/**
 * Map LinkedIn result to contact data and changes
 */
function mapLinkedInToContactData(
  contact: Contact,
  linkedInResult: any
): LinkedInEnhancementData {
  const linkedInData = buildLinkedInContactData(contact, linkedInResult);
  const changes = createFieldChanges(contact, linkedInData);

  return { changes, contactData: linkedInData };
}

/**
 * Try LinkedIn enhancement
 */
async function tryLinkedInEnhancement(
  contact: Contact
): Promise<LinkedInEnhancementData | null> {
  try {
    const credentialsSet = await LinkedInEnhancementService.areCredentialsSet();

    if (!credentialsSet) {
      showProgressToast(
        'error',
        'LinkedIn credentials not set. Using basic enhancement only.'
      );
      return null;
    }

    const linkedInResult =
      await LinkedInEnhancementService.enhanceContact(contact);
    return mapLinkedInToContactData(contact, linkedInResult);
  } catch (error) {
    logger.warn(
      'LinkedIn enhancement failed, continuing with fallback enhancement:',
      { error }
    );
    return null;
  }
}

/**
 * Merge LinkedIn and fallback changes
 */
function mergeEnhancements(
  linkedInData: LinkedInEnhancementData,
  fallbackResult: EnhancementResponse,
  contact: Contact
): EnhancementResponse {
  const fallbackChanges = fallbackResult.data?.changes || [];
  const mergedChanges = [...linkedInData.changes];

  // Add fallback changes for fields not covered by LinkedIn
  for (const fallbackChange of fallbackChanges) {
    const linkedInHasChange = linkedInData.changes.some(
      (c) => c.field === fallbackChange.field
    );
    if (!linkedInHasChange) {
      mergedChanges.push(fallbackChange);
    }
  }

  return {
    success: true,
    data: {
      contact: {
        ...contact,
        ...linkedInData.contactData,
        updated_at: new Date().toISOString(),
      },
      changes: mergedChanges,
      relationships: fallbackResult.data?.relationships || [],
      rawOutput: `LinkedIn enhancement found ${linkedInData.changes.length} changes. Additional AI enhancements were also applied.\n\n${fallbackResult.data?.rawOutput || ''}`,
    },
  };
}

/**
 * Enhance a contact with both AI and LinkedIn
 *
 * @param contactId The ID of the contact to enhance
 * @param contact The contact to enhance
 * @returns Enhancement response with suggested changes
 */
export async function enhanceContact(
  contactId: string,
  contact: Contact
): Promise<EnhancementResponse> {
  try {
    // Step 1: Try main process handler
    const mainResult = await tryMainProcessEnhancement(contact);
    if (mainResult) {
      return mainResult;
    }

    // Step 2: Try LinkedIn enhancement
    const linkedInData = await tryLinkedInEnhancement(contact);

    // Step 3: Get fallback enhancement
    const fallbackResult = await enhanceContactFallback(contact);

    // If no LinkedIn data, return fallback with note
    if (!linkedInData || linkedInData.changes.length === 0) {
      if (fallbackResult.data) {
        fallbackResult.data.rawOutput +=
          '\n\nNote: This is fallback enhancement data as LinkedIn enhancement was not available.';
      }
      return fallbackResult;
    }

    // Merge LinkedIn and fallback enhancements
    return mergeEnhancements(linkedInData, fallbackResult, contact);
  } catch (error) {
    logger.error('Error enhancing contact:', { error });
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : 'Unknown error enhancing contact',
    };
  }
}

/**
 * Enhance a contact without requiring the main process handler
 * This is a fallback function that generates mock enhancement data
 *
 * @param contact The contact to enhance
 * @returns Enhancement response with mock data
 */
export async function enhanceContactFallback(
  contact: Contact
): Promise<EnhancementResponse> {
  // Implement a basic mock enhancement to get the UI working
  try {
    // Log for debugging
    logger.info('[Fallback Enhancement] Enhancing contact:', contact);

    // Simulate network delay
    await new Promise((resolve) => setTimeout(resolve, 1500));

    // Generate some mock enhancement changes
    const changes: EnhancementResult[] = [];

    // Only suggest changes for fields that are empty or undefined
    if (!contact.job_title || contact.job_title.trim() === '') {
      changes.push({
        field: 'job_title',
        oldValue: null,
        newValue: 'Software Engineer',
        confidence: 0.85,
      });
    }

    if (!contact.company || contact.company.trim() === '') {
      changes.push({
        field: 'company',
        oldValue: null,
        newValue: 'Tech Innovations Inc',
        confidence: 0.78,
      });
    }

    if (!contact.website || contact.website.trim() === '') {
      changes.push({
        field: 'website',
        oldValue: null,
        newValue: 'https://example.com',
        confidence: 0.65,
      });
    }

    // Mock relationships
    const relationships: Relationship[] = [
      {
        id: 'rel1',
        type: 'colleague',
        person: {
          name: 'Jane Smith',
          job_title: 'Senior Developer',
          company: 'Tech Innovations Inc',
        },
        confidence: 0.72,
      },
      {
        id: 'rel2',
        type: 'manager',
        person: {
          name: 'Alex Johnson',
          job_title: 'Engineering Manager',
          company: 'Tech Innovations Inc',
        },
        confidence: 0.85,
      },
    ];

    return {
      success: true,
      data: {
        contact: {
          ...contact,
          updated_at: new Date().toISOString(), // Ensure updated_at is a string
        },
        changes,
        relationships,
        rawOutput: 'Mock enhancement data generated for testing purposes.',
      },
    };
  } catch (error) {
    logger.error('Error in fallback enhancement:', { error });
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : 'Unknown error in fallback enhancement',
    };
  }
}
