// SPDX-License-Identifier: EUPL-1.2
import {
  DuplicateContact,
  UnifiedContactFormData,
  ContactMethodEntry,
} from '../types/UnifiedContactModal';
import { generateContactMethodId } from './contactValidation';
import { logger } from './logger';
import { contactsClient } from '../ipc/contactsClient';
import { ServiceResult } from '../../../types/services';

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
 * Parse name from duplicate contact
 */
function parseNameFromDuplicate(duplicate: DuplicateContact): {
  firstName: string;
  lastName: string;
} {
  if (!duplicate.name) {
    return { firstName: '', lastName: '' };
  }
  const parts = duplicate.name.split(' ');
  return {
    firstName: parts[0] || '',
    lastName: parts.slice(1).join(' ') || '',
  };
}

/**
 * Merge email from duplicate if not already present
 */
function mergeEmailFromDuplicate(
  emails: ContactMethodEntry[],
  duplicate: DuplicateContact
): ContactMethodEntry[] {
  if (!duplicate.email || emails.some((e) => e.value === duplicate.email)) {
    return emails;
  }

  return [
    ...emails,
    {
      id: generateContactMethodId('email'),
      value: duplicate.email,
      isPrimary: emails.length === 0,
    },
  ];
}

/**
 * Merge phone from duplicate if not already present
 */
function mergePhoneFromDuplicate(
  phones: ContactMethodEntry[],
  duplicate: DuplicateContact
): ContactMethodEntry[] {
  if (!duplicate.phone || phones.some((p) => p.value === duplicate.phone)) {
    return phones;
  }

  return [
    ...phones,
    {
      id: generateContactMethodId('phone'),
      value: duplicate.phone,
      isPrimary: phones.length === 0,
    },
  ];
}

/**
 * Initialize merge selections with smart defaults
 * Combines data from current form and duplicate contact
 */
export function initializeMergeSelections(
  currentForm: UnifiedContactFormData,
  duplicate: DuplicateContact
): MergeSelections {
  const parsedName = parseNameFromDuplicate(duplicate);

  const selections: MergeSelections = {
    firstName: currentForm.firstName || parsedName.firstName,
    lastName: currentForm.lastName || parsedName.lastName,
    company: currentForm.company || duplicate.company || '',
    jobTitle: currentForm.jobTitle || '',
    linkedinUrl: currentForm.linkedinUrl || '',
    notes: currentForm.notes || '',
    displayName: currentForm.displayName,
    emails: mergeEmailFromDuplicate([...(currentForm.emails || [])], duplicate),
    phones: mergePhoneFromDuplicate([...(currentForm.phones || [])], duplicate),
    meetingIds: [...(currentForm.meetingIds || [])],
    addresses: [...(currentForm.addresses || [])],
  };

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
 * Returns ServiceResult following established pattern
 */
export async function executeContactMerge(
  duplicateId: string,
  mergedData: UnifiedContactFormData
): Promise<ServiceResult<void>> {
  try {
    const result = await contactsClient.mergeDuplicate(duplicateId, mergedData);
    if (!result.success) {
      return {
        success: false,
        error: result.error || 'Failed to merge contacts',
      };
    }

    logger.info('Contacts merged successfully', {
      originalContactId: duplicateId,
      // Note: mergedData should be sanitized before logging
    });

    return {
      success: true,
      data: undefined,
    };
  } catch (error) {
    logger.error('Failed to merge contacts', {
      error: error instanceof Error ? error.message : 'Unknown error',
      duplicateId,
    });

    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : 'Unknown error occurred during merge',
    };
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
