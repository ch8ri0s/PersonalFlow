// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback, useRef, useEffect } from 'react';
import { logger } from '../../utils/logger';
import {
  checkForDuplicates,
  DuplicateChecker,
} from '../../utils/duplicateDetection';
import type {
  DuplicateCheckResult as UnifiedDuplicateCheckResult,
  DuplicateContact as UnifiedDuplicateContact,
  UnifiedContactFormData,
} from '../../types/UnifiedContactModal';
import type {
  DuplicateCheckResult,
  DuplicateMatch,
  ContactFormData,
} from '../../../../types/contactModal';

// ============================================================================
// Types
// ============================================================================

export interface UsePreSaveDuplicateCheckOptions {
  /** Debounce delay in milliseconds (default: 500) */
  debounceMs?: number;
  /** Whether to auto-check on form data changes (default: false) */
  autoCheck?: boolean;
  /** Confidence threshold to trigger warning (default: 0.5 = 50%) */
  warningThreshold?: number;
  /** Whether duplicate checking is enabled (default: true) */
  enabled?: boolean;
}

export interface UsePreSaveDuplicateCheckReturn {
  /** Converted duplicate check result for DuplicateWarningModal */
  duplicateResult: DuplicateCheckResult | null;
  /** Whether a duplicate check is in progress */
  isChecking: boolean;
  /** Error message if check failed */
  error: string | null;
  /** Manually trigger a duplicate check */
  checkDuplicates: (
    formData: ContactFormData | UnifiedContactFormData
  ) => Promise<DuplicateCheckResult | null>;
  /** Clear the current duplicate result */
  clearResult: () => void;
  /** Check if form data has enough info for duplicate check */
  hasCheckableData: (
    formData: ContactFormData | UnifiedContactFormData
  ) => boolean;
}

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Determine match type based on confidence score
 */
function getMatchType(confidence: number): 'exact' | 'similar' | 'possible' {
  // Confidence comes as percentage (0-100) from backend
  if (confidence >= 90) return 'exact';
  if (confidence >= 70) return 'similar';
  return 'possible';
}

/**
 * Extract email value from EmailEntry or legacy email object
 */
function getEmailValue(
  entry: { value?: string; email?: string } | undefined
): string | undefined {
  if (!entry) return undefined;
  // EmailEntry uses 'value', legacy format uses 'email'
  return entry.value || entry.email;
}

/**
 * Extract phone value from PhoneEntry or legacy phone object
 */
function getPhoneValue(
  entry: { value?: string; phone?: string } | undefined
): string | undefined {
  if (!entry) return undefined;
  // PhoneEntry uses 'value', legacy format uses 'phone'
  return entry.value || entry.phone;
}

/**
 * Convert UnifiedDuplicateContact to DuplicateMatch
 * Maps between the two type systems used in the codebase
 */
function convertToDuplicateMatch(
  contact: UnifiedDuplicateContact
): DuplicateMatch {
  return {
    id: contact.id,
    firstName: contact.firstName || contact.name?.split(' ')[0] || '',
    lastName:
      contact.lastName || contact.name?.split(' ').slice(1).join(' ') || '',
    email: contact.email || getEmailValue(contact.emails?.[0]),
    phone: contact.phone || getPhoneValue(contact.phones?.[0]),
    company: contact.company,
    matchType: getMatchType(contact.confidence),
    matchReasons: contact.matchingFields || [],
    confidence: contact.confidence / 100, // Convert from percentage to decimal
  };
}

/**
 * Convert UnifiedDuplicateCheckResult to DuplicateCheckResult
 * Maps from the utility function's return type to the modal's expected type
 */
function convertToModalResult(
  result: UnifiedDuplicateCheckResult
): DuplicateCheckResult {
  const matches = result.possibleDuplicates.map(convertToDuplicateMatch);

  // Determine suggested action based on confidence
  let suggestedAction: 'merge' | 'create_new' | 'cancel' | undefined;
  if (result.confidence >= 90) {
    suggestedAction = 'merge';
  } else if (result.confidence >= 50) {
    suggestedAction = 'merge';
  } else {
    suggestedAction = 'create_new';
  }

  return {
    isDuplicate: result.hasDuplicates,
    confidence: result.confidence / 100, // Convert from percentage to decimal
    matches,
    suggestedAction,
  };
}

/**
 * Normalize form data to UnifiedContactFormData format
 * Handles both ContactFormData and UnifiedContactFormData inputs
 */
function normalizeFormData(
  formData: ContactFormData | UnifiedContactFormData
): UnifiedContactFormData {
  // Check if it's already UnifiedContactFormData by checking for 'addresses' field
  if ('addresses' in formData) {
    return formData as UnifiedContactFormData;
  }

  // Convert ContactFormData to UnifiedContactFormData
  const contactData = formData as ContactFormData;
  return {
    firstName: contactData.firstName || '',
    lastName: contactData.lastName || '',
    emails: (contactData.emails || []).map((e, idx) => ({
      id: e.id || `email-${idx}`,
      value: e.value,
      isPrimary: e.isPrimary || idx === 0,
    })),
    phones: (contactData.phones || []).map((p, idx) => ({
      id: p.id || `phone-${idx}`,
      value: p.value,
      isPrimary: p.isPrimary || idx === 0,
    })),
    addresses: [],
    meetingIds: (contactData.meetingIds || []).map((m, idx) => ({
      id: m.id || `meeting-${idx}`,
      platform: m.platform,
      meetingId: m.value,
      isPrimary: m.isPrimary || idx === 0,
    })),
    company: contactData.company || '',
    jobTitle: contactData.jobTitle || '',
    linkedinUrl: contactData.linkedinUrl || '',
    notes: contactData.notes || '',
    skipDuplicateCheck: false,
  };
}

/**
 * Check if form data has enough information to perform a duplicate check
 */
function hasMinimumCheckableData(
  formData: ContactFormData | UnifiedContactFormData
): boolean {
  const normalized = normalizeFormData(formData);

  // Need at least a name or an email or a phone to check
  const hasName = !!(
    normalized.firstName?.trim() || normalized.lastName?.trim()
  );
  const hasEmail = normalized.emails?.some((e) => e.value?.trim());
  const hasPhone = normalized.phones?.some((p) => p.value?.trim());

  return hasName || hasEmail || hasPhone;
}

// ============================================================================
// Hook
// ============================================================================

/**
 * Hook for pre-save duplicate detection during contact creation.
 * Uses the existing checkForDuplicates utility and converts the result
 * to be compatible with DuplicateWarningModal component.
 *
 * @example
 * ```tsx
 * const {
 *   duplicateResult,
 *   isChecking,
 *   checkDuplicates,
 *   clearResult,
 *   hasCheckableData,
 * } = usePreSaveDuplicateCheck();
 *
 * // Check when user attempts to save
 * const handleSave = async (formData: ContactFormData) => {
 *   if (!hasCheckableData(formData)) {
 *     await saveContact(formData);
 *     return;
 *   }
 *
 *   const result = await checkDuplicates(formData);
 *   if (result?.isDuplicate) {
 *     // Show DuplicateWarningModal
 *     setShowDuplicateWarning(true);
 *   } else {
 *     await saveContact(formData);
 *   }
 * };
 * ```
 */
export const usePreSaveDuplicateCheck = (
  options: UsePreSaveDuplicateCheckOptions = {}
): UsePreSaveDuplicateCheckReturn => {
  const { debounceMs = 500, enabled = true, warningThreshold = 0.5 } = options;

  const [duplicateResult, setDuplicateResult] =
    useState<DuplicateCheckResult | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reference to DuplicateChecker for debounced checks
  const checkerRef = useRef<DuplicateChecker | null>(null);

  // Initialize checker
  useEffect(() => {
    checkerRef.current = new DuplicateChecker(debounceMs);

    return () => {
      checkerRef.current?.cancel();
    };
  }, [debounceMs]);

  /**
   * Check if form data has enough info for duplicate check
   */
  const hasCheckableData = useCallback(
    (formData: ContactFormData | UnifiedContactFormData): boolean => {
      return hasMinimumCheckableData(formData);
    },
    []
  );

  /**
   * Manually trigger a duplicate check
   */
  const checkDuplicates = useCallback(
    async (
      formData: ContactFormData | UnifiedContactFormData
    ): Promise<DuplicateCheckResult | null> => {
      if (!enabled) {
        logger.debug('Pre-save duplicate check disabled');
        return null;
      }

      if (!hasMinimumCheckableData(formData)) {
        logger.debug('Not enough data for duplicate check');
        return null;
      }

      setIsChecking(true);
      setError(null);

      try {
        const normalized = normalizeFormData(formData);

        logger.info('Checking for duplicates before save', {
          firstName: normalized.firstName,
          lastName: normalized.lastName,
          emailCount: normalized.emails?.length || 0,
          phoneCount: normalized.phones?.length || 0,
        });

        // Use the existing checkForDuplicates utility
        const result = await checkForDuplicates(normalized);

        // Convert to modal-compatible format
        const modalResult = convertToModalResult(result);

        // Only set as duplicate if above threshold
        if (
          modalResult.isDuplicate &&
          modalResult.confidence >= warningThreshold
        ) {
          setDuplicateResult(modalResult);
          logger.info('Duplicates detected', {
            confidence: modalResult.confidence,
            matchCount: modalResult.matches.length,
            suggestedAction: modalResult.suggestedAction,
          });
          return modalResult;
        }

        // Below threshold - clear any previous result
        setDuplicateResult(null);
        logger.debug('No significant duplicates found', {
          hasDuplicates: result.hasDuplicates,
          confidence: result.confidence,
          threshold: warningThreshold * 100,
        });
        return null;
      } catch (err) {
        const errorMsg =
          err instanceof Error
            ? err.message
            : 'Unknown error during duplicate check';
        setError(errorMsg);
        logger.error('Error during pre-save duplicate check', { error: err });

        // Don't block contact creation on error
        return null;
      } finally {
        setIsChecking(false);
      }
    },
    [enabled, warningThreshold]
  );

  /**
   * Clear the current duplicate result
   */
  const clearResult = useCallback(() => {
    setDuplicateResult(null);
    setError(null);
    checkerRef.current?.cancel();
  }, []);

  return {
    duplicateResult,
    isChecking,
    error,
    checkDuplicates,
    clearResult,
    hasCheckableData,
  };
};

export default usePreSaveDuplicateCheck;
