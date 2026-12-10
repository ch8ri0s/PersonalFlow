// SPDX-License-Identifier: EUPL-1.2
import {
  DuplicateCheckResult,
  DuplicateContact,
  UnifiedContactFormData,
} from '../types/UnifiedContactModal';
import { logger } from './logger';
import { contactClient } from '../ipc/clients';

/**
 * Utility functions for contact duplicate detection
 */

/**
 * Check for duplicate contacts using LLM-based detection
 */
// eslint-disable-next-line complexity
export async function checkForDuplicates(
  formData: UnifiedContactFormData
): Promise<DuplicateCheckResult> {
  try {
    // Prepare contact data for duplicate check. Emails and phones go as
    // `[{ value }]`, the shape workflowCheckDuplicatesSchema requires: bare
    // strings failed validation, which this function reported as
    // "no duplicates".
    const contactData = {
      firstName: formData.firstName?.trim() || '',
      lastName: formData.lastName?.trim() || '',
      emails:
        formData.emails
          ?.filter((e) => e.value?.trim())
          .map((e) => ({ value: e.value.trim() })) || [],
      phones:
        formData.phones
          ?.filter((p) => p.value?.trim())
          .map((p) => ({ value: p.value.trim() })) || [],
      company: formData.company?.trim() || '',
      jobTitle: formData.jobTitle?.trim() || '',
    };

    // Debug the email/phone processing
    logger.debug('🔍 DUPLICATE DETECTION: Email/phone processing details:', {
      rawEmails: formData.emails,
      filteredEmails: formData.emails?.filter((e) => e.value?.trim()),
      mappedEmails: formData.emails
        ?.filter((e) => e.value?.trim())
        .map((e) => e.value.trim()),
      finalEmails: contactData.emails,
      rawPhones: formData.phones,
      filteredPhones: formData.phones?.filter((p) => p.value?.trim()),
      mappedPhones: formData.phones
        ?.filter((p) => p.value?.trim())
        .map((p) => p.value.trim()),
      finalPhones: contactData.phones,
    });

    logger.debug('🔍 DUPLICATE DETECTION: Raw form data structure:', {
      emails: formData.emails,
      phones: formData.phones,
      emailsLength: formData.emails?.length,
      phonesLength: formData.phones?.length,
      firstEmail: formData.emails?.[0],
      firstPhone: formData.phones?.[0],
    });

    logger.debug(
      '🔍 DUPLICATE DETECTION: Prepared contact data for backend:',
      contactData
    );

    logger.info('Checking for duplicate contacts', { contactData });

    const response = await contactClient.checkDuplicates(contactData);

    // Handle the ServiceResult structure from IPC
    const result = (
      response.success && response.data
        ? response.data
        : {
            hasDuplicates: false,
            confidence: 0,
            possibleDuplicates: [],
            reasoning: response.error || 'Duplicate check failed',
          }
    ) as DuplicateCheckResult;

    logger.info('Duplicate check completed', {
      hasDuplicates: result.hasDuplicates,
      confidence: result.confidence,
      duplicatesFound: result.possibleDuplicates?.length || 0,
    });

    return result;
  } catch (error) {
    logger.error('Failed to check for duplicates', {
      error: error instanceof Error ? error.message : 'Unknown error',
      formData,
    });

    // Return empty result on error - don't block contact creation
    return {
      hasDuplicates: false,
      confidence: 0,
      possibleDuplicates: [],
      reasoning: 'Duplicate check failed - proceeding with contact creation',
    };
  }
}

/**
 * Get the highest confidence duplicate from a list
 */
export function getHighestConfidenceDuplicate(
  duplicates: DuplicateContact[]
): DuplicateContact | null {
  if (!duplicates.length) return null;

  return duplicates.reduce((highest, current) =>
    current.confidence > highest.confidence ? current : highest
  );
}

/**
 * Format duplicate confidence as percentage
 */
export function formatConfidence(confidence: number): string {
  return `${Math.round(confidence)}%`;
}

/**
 * Get color class for confidence level
 */
export function getConfidenceColor(confidence: number): string {
  if (confidence >= 90) return 'text-error-600 dark:text-error-300';
  if (confidence >= 70) return 'text-warning-600 dark:text-warning-400';
  if (confidence >= 50) return 'text-warning-600 dark:text-warning-400';
  return 'text-gray-600 dark:text-gray-400';
}

/**
 * Determine if duplicates should trigger merge dialog
 */
export function shouldShowMergeDialog(
  duplicateCheck: DuplicateCheckResult | null
): boolean {
  if (!duplicateCheck?.hasDuplicates) return false;

  // Show merge dialog for medium to high confidence matches
  return (
    duplicateCheck.confidence >= 50 &&
    duplicateCheck.possibleDuplicates.length > 0
  );
}

/**
 * Determine if duplicates should block contact creation
 */
export function shouldBlockCreation(
  duplicateCheck: DuplicateCheckResult | null
): boolean {
  if (!duplicateCheck?.hasDuplicates) return false;

  // Block creation for very high confidence matches (likely exact duplicates)
  return duplicateCheck.confidence >= 95;
}

/**
 * Get user-friendly duplicate detection summary
 */
export function getDuplicateSummary(
  duplicateCheck: DuplicateCheckResult
): string {
  if (!duplicateCheck.hasDuplicates) {
    return 'No duplicates found';
  }

  const count = duplicateCheck.possibleDuplicates.length;
  const confidence = Math.round(duplicateCheck.confidence);

  if (count === 1) {
    return `1 potential duplicate found (${confidence}% confidence)`;
  }

  return `${count} potential duplicates found (${confidence}% highest confidence)`;
}

/**
 * Extract key fields that matched for duplicate detection
 */
export function getMatchingSummary(duplicate: DuplicateContact): string {
  const fields = duplicate.matchingFields ?? [];
  if (fields.length === 0) return 'Similar contact';

  if (fields.length === 1) return `Matching ${fields[0]}`;
  if (fields.length === 2) return `Matching ${fields.join(' and ')}`;

  return `Matching ${fields.slice(0, -1).join(', ')}, and ${fields.slice(-1)}`;
}

/**
 * Debounced duplicate check to avoid excessive API calls
 */
export class DuplicateChecker {
  private timeoutId: ReturnType<typeof setTimeout> | null = null;
  private lastCheck: Promise<DuplicateCheckResult> | null = null;

  constructor(private readonly debounceMs: number = 500) {}

  async checkDebounced(
    formData: UnifiedContactFormData
  ): Promise<DuplicateCheckResult> {
    return new Promise((resolve, reject) => {
      // Clear existing timeout
      if (this.timeoutId) {
        clearTimeout(this.timeoutId);
      }

      // If there's already a check in progress, wait for it
      if (this.lastCheck) {
        this.lastCheck.then(resolve).catch(reject);
        return;
      }

      this.timeoutId = setTimeout(async () => {
        try {
          this.lastCheck = checkForDuplicates(formData);
          const result = await this.lastCheck;
          this.lastCheck = null;
          resolve(result);
        } catch (error) {
          this.lastCheck = null;
          reject(error);
        }
      }, this.debounceMs);
    });
  }

  cancel() {
    if (this.timeoutId) {
      clearTimeout(this.timeoutId);
      this.timeoutId = null;
    }
    this.lastCheck = null;
  }
}
