// SPDX-License-Identifier: EUPL-1.2
/**
 * useCompanyInlineEdit Hook
 * Thin wrapper around useEntityInlineEdit for Company entities.
 */

import React from 'react';
import {
  useEntityInlineEdit,
  type UseEntityInlineEditReturn,
} from '../shared/useEntityInlineEdit';
import type { Company } from '../../types/domain/company';

/**
 * Options for the useCompanyInlineEdit hook
 */
export interface UseCompanyInlineEditOptions {
  /** Current company data */
  company: Company | null;
  /** State setter to update company in parent component */
  setCompany: React.Dispatch<React.SetStateAction<Company | null>>;
  /** Optional callback when save completes successfully */
  onSaveSuccess?: (fieldName: string, newValue: unknown) => void;
  /** Optional callback when save fails */
  onSaveError?: (fieldName: string, error: Error) => void;
}

/**
 * Return type for the useCompanyInlineEdit hook
 */
export type UseCompanyInlineEditReturn = UseEntityInlineEditReturn;

/** URL validation */
const urlValidator = (value: unknown): string | null => {
  const str = String(value);
  try {
    new URL(str.startsWith('http') ? str : `https://${str}`);
    return null;
  } catch {
    return 'Invalid URL format';
  }
};

/**
 * useCompanyInlineEdit Hook
 * Manages inline field editing for company detail pages with optimistic updates.
 */
export function useCompanyInlineEdit(
  options: UseCompanyInlineEditOptions
): UseCompanyInlineEditReturn {
  const { company, setCompany, onSaveSuccess, onSaveError } = options;

  return useEntityInlineEdit<Company>({
    entity: company,
    setEntity: setCompany,
    requiredFields: ['name'],
    fieldValidators: { website: urlValidator },
    entityTypeName: 'Company',
    onSaveSuccess,
    onSaveError,
  });
}

export default useCompanyInlineEdit;
