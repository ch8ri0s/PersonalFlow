// SPDX-License-Identifier: EUPL-1.2
/**
 * useCompanyDuplicateCheck Hook
 * Story 1.5: Create Company Entity
 * Task 3: Implement duplicate detection with warning
 *
 * Searches for existing companies with similar names on blur
 * and provides state for displaying duplicate warnings.
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { CompanyService } from '../../services/domain/CompanyService';
import { logger } from '../../utils/logger';
import type { Company } from '../../services/domain/types';

/**
 * Duplicate company match
 */
export interface DuplicateMatch {
  company: Company;
  isExactMatch: boolean;
}

/**
 * Return type for useCompanyDuplicateCheck
 */
export interface UseCompanyDuplicateCheckReturn {
  /** Check for duplicates by company name */
  checkDuplicate: (name: string) => Promise<void>;
  /** List of potential duplicate matches */
  duplicates: DuplicateMatch[];
  /** Whether duplicate check is in progress */
  isChecking: boolean;
  /** Whether any duplicates were found */
  hasDuplicates: boolean;
  /** Clear duplicate state */
  clearDuplicates: () => void;
  /** Selected existing company (when user chooses "Use Existing") */
  selectedExisting: Company | null;
  /** Select an existing company to use instead of creating */
  selectExisting: (company: Company) => void;
  /** Clear existing selection and proceed with create */
  createAnyway: () => void;
}

/**
 * Minimum characters before checking for duplicates
 */
const MIN_CHECK_LENGTH = 2;

/**
 * Debounce delay for duplicate checking (ms)
 */
const DEBOUNCE_DELAY = 300;

/**
 * Hook for checking company name duplicates
 */
export function useCompanyDuplicateCheck(): UseCompanyDuplicateCheckReturn {
  const [duplicates, setDuplicates] = useState<DuplicateMatch[]>([]);
  const [isChecking, setIsChecking] = useState(false);
  const [selectedExisting, setSelectedExisting] = useState<Company | null>(
    null
  );

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCheckedRef = useRef<string>('');
  // Identifies the latest check, so the result of an older one is dropped
  const checkIdRef = useRef(0);

  // Cancel the pending debounce and drop the result of a running search
  const cancelCheck = useCallback(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    checkIdRef.current++;
  }, []);

  // On unmount, so the timer never fires (or sets state) after teardown
  useEffect(() => cancelCheck, [cancelCheck]);

  // Also forgets the check under way: submitting the form blurs the name field
  // and starts one, whose result must not reach the next form that opens.
  const clearDuplicates = useCallback(() => {
    cancelCheck();
    lastCheckedRef.current = '';
    setIsChecking(false);
    setDuplicates([]);
    setSelectedExisting(null);
  }, [cancelCheck]);

  const checkDuplicate = useCallback(async (name: string) => {
    // Clear any pending debounce
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }

    const trimmedName = name.trim();

    // Skip if name is too short
    if (trimmedName.length < MIN_CHECK_LENGTH) {
      setDuplicates([]);
      return;
    }

    // Skip if we already checked this exact name
    if (trimmedName === lastCheckedRef.current) {
      return;
    }

    // Debounce the check
    debounceRef.current = setTimeout(async () => {
      const checkId = ++checkIdRef.current;
      lastCheckedRef.current = trimmedName;
      setIsChecking(true);

      try {
        const result = await CompanyService.search(trimmedName, 5);
        if (checkId !== checkIdRef.current) return;

        if (!result.success || !result.data) {
          setDuplicates([]);
          return;
        }

        // Map to DuplicateMatch with exact match detection
        const normalizedInput = trimmedName.toLowerCase();
        const companies = result.data.companies || [];
        const matches: DuplicateMatch[] = companies.map((company) => ({
          company,
          isExactMatch: company.name.toLowerCase() === normalizedInput,
        }));

        // Sort to put exact matches first
        matches.sort((a, b) => {
          if (a.isExactMatch && !b.isExactMatch) return -1;
          if (!a.isExactMatch && b.isExactMatch) return 1;
          return 0;
        });

        setDuplicates(matches);
        logger.debug('Company duplicate check', {
          name: trimmedName,
          matches: matches.length,
        });
      } catch (error) {
        if (checkId !== checkIdRef.current) return;
        logger.error('Company duplicate check failed', { error });
        setDuplicates([]);
      } finally {
        if (checkId === checkIdRef.current) setIsChecking(false);
      }
    }, DEBOUNCE_DELAY);
  }, []);

  const selectExisting = useCallback((company: Company) => {
    setSelectedExisting(company);
    logger.debug('Selected existing company', { companyId: company.id });
  }, []);

  const createAnyway = useCallback(() => {
    setSelectedExisting(null);
    logger.debug('User chose to create company anyway despite duplicates');
  }, []);

  return {
    checkDuplicate,
    duplicates,
    isChecking,
    hasDuplicates: duplicates.length > 0,
    clearDuplicates,
    selectedExisting,
    selectExisting,
    createAnyway,
  };
}
