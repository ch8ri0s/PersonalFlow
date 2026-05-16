// SPDX-License-Identifier: EUPL-1.2
/**
 * useContactInlineEdit Hook
 * Thin wrapper around useEntityInlineEdit for Contact entities.
 *
 * Features:
 * - Optimistic updates with automatic rollback on failure
 * - Toast notifications for save confirmation
 * - Undo support within 30-second window
 * - Field-level validation
 * - camelCase to snake_case transformation at IPC boundary
 */

import React from 'react';
import {
  useEntityInlineEdit,
  type UseEntityInlineEditReturn,
} from '../shared/useEntityInlineEdit';
import type { Contact } from '../../types/contacts';
import { validateEmail } from '../../../../shared/validation/contactFields';

/**
 * Options for the useContactInlineEdit hook
 */
export interface UseContactInlineEditOptions {
  /** Current contact data */
  contact: Contact | null;
  /** State setter to update contact in parent component */
  setContact: React.Dispatch<React.SetStateAction<Contact | null>>;
  /** Optional callback when save completes successfully */
  onSaveSuccess?: (fieldName: string, newValue: unknown) => void;
  /** Optional callback when save fails */
  onSaveError?: (fieldName: string, error: Error) => void;
}

/**
 * Return type for the useContactInlineEdit hook
 */
export type UseContactInlineEditReturn = UseEntityInlineEditReturn;

/** Email validation */
const emailValidator = (value: unknown): string | null => {
  if (!validateEmail(String(value)).valid) {
    return 'Invalid email format';
  }
  return null;
};

/**
 * useContactInlineEdit Hook
 * Manages inline field editing for contact detail pages with optimistic updates.
 *
 * @example
 * ```tsx
 * const { updateField, undo, canUndo } = useContactInlineEdit({
 *   contact,
 *   setContact,
 *   onSaveSuccess: (field) => console.log(`${field} saved`),
 * });
 *
 * // In InlineEditField onSave
 * await updateField('bio', newBioValue);
 *
 * // For undo functionality
 * if (canUndo()) {
 *   await undo();
 * }
 * ```
 */
export function useContactInlineEdit(
  options: UseContactInlineEditOptions
): UseContactInlineEditReturn {
  const { contact, setContact, onSaveSuccess, onSaveError } = options;

  return useEntityInlineEdit<Contact>({
    entity: contact,
    setEntity: setContact,
    requiredFields: ['firstName'],
    fieldValidators: { email: emailValidator },
    entityTypeName: 'Contact',
    onSaveSuccess,
    onSaveError,
  });
}

export default useContactInlineEdit;
