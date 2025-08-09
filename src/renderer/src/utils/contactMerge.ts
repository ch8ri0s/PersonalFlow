import {
  DuplicateContact,
  UnifiedContactFormData,
  ContactMethodEntry,
} from '../types/UnifiedContactModal';
import { generateContactMethodId } from './contactValidation';
import { logger } from './logger';

export interface MergeSelections {
  firstName: string;
  lastName: string;
  displayName?: string;
  company: string;
  jobTitle: string;
  linkedinUrl: string;
  notes: string;
  emails: ContactMethodEntry[];
  phones: ContactMethodEntry[];
  meetingIds: any[];
  addresses: ContactMethodEntry[];
}

/**
 * Initialize merge selections with smart defaults
 * Combines data from current form and duplicate contact
 */
export function initializeMergeSelections(
  currentForm: UnifiedContactFormData,
  duplicate: DuplicateContact
): MergeSelections {
  const selections: MergeSelections = {
    // For each field, prefer new data if it's more complete, otherwise keep existing
    firstName:
      currentForm.firstName ||
      duplicate.name?.split(' ')[0] ||
      currentForm.firstName,
    lastName:
      currentForm.lastName ||
      duplicate.name?.split(' ').slice(1).join(' ') ||
      currentForm.lastName,
    company: currentForm.company || duplicate.company || currentForm.company,
    jobTitle: currentForm.jobTitle,
    linkedinUrl: currentForm.linkedinUrl,
    notes: currentForm.notes,
    displayName: currentForm.displayName,

    // For contact methods, combine both
    emails: [...currentForm.emails],
    phones: [...currentForm.phones],
    meetingIds: [...currentForm.meetingIds],
    addresses: [...currentForm.addresses],
  };

  // Add duplicate email if not already present
  if (
    duplicate.email &&
    !currentForm.emails.some((e) => e.value === duplicate.email)
  ) {
    selections.emails.push({
      id: generateContactMethodId('email'),
      value: duplicate.email,
      isPrimary: currentForm.emails.length === 0,
    });
  }

  // Add duplicate phone if not already present
  if (
    duplicate.phone &&
    !currentForm.phones.some((p) => p.value === duplicate.phone)
  ) {
    selections.phones.push({
      id: generateContactMethodId('phone'),
      value: duplicate.phone,
      isPrimary: currentForm.phones.length === 0,
    });
  }

  return selections;
}

/**
 * Convert merge selections to final contact form data
 */
export function mergeSelectionsToFormData(
  selections: MergeSelections
): UnifiedContactFormData {
  return {
    firstName: selections.firstName,
    lastName: selections.lastName,
    displayName: selections.displayName || '',
    emails: selections.emails,
    phones: selections.phones,
    addresses: selections.addresses || [],
    meetingIds: selections.meetingIds,
    company: selections.company,
    jobTitle: selections.jobTitle,
    linkedinUrl: selections.linkedinUrl,
    notes: selections.notes,
  };
}

/**
 * Execute contact merge via API
 */
export async function executeContactMerge(
  duplicateId: string,
  mergedData: UnifiedContactFormData
): Promise<void> {
  try {
    const api = (window as any).api;
    if (!api) {
      throw new Error('API not available');
    }

    await api.invoke('contact:mergeDuplicate', {
      duplicateId,
      customMerge: mergedData,
    });

    logger.info('Contacts merged successfully', {
      originalContactId: duplicateId,
      mergedData,
    });
  } catch (error) {
    logger.error('Failed to merge contacts', {
      error: error instanceof Error ? error.message : 'Unknown error',
      duplicateId,
    });
    throw error;
  }
}

/**
 * Get best match duplicate for merge (highest confidence)
 */
export function getBestMatchForMerge(
  duplicates: DuplicateContact[]
): DuplicateContact | null {
  if (!duplicates.length) return null;

  return duplicates.reduce((prev, current) =>
    current.confidence > prev.confidence ? current : prev
  );
}
