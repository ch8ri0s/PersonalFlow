// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useEffect, useCallback } from 'react';

/**
 * Options for the useEditableField hook
 */
export interface UseEditableFieldOptions {
  /** Initial value for the field */
  initialValue: string;
  /** Callback to save the value - must return a Promise */
  onSave: (value: string) => Promise<void>;
  /** Optional callback when edit is cancelled */
  onCancel?: () => void;
  /** Optional validation function - returns error message or null */
  validate?: (value: string) => string | null;
  /** Whether empty values are allowed (default: false) */
  allowEmpty?: boolean;
}

/**
 * Return type for the useEditableField hook
 */
export interface UseEditableFieldReturn {
  /** Current value being edited */
  value: string;
  /** Whether the field is currently in edit mode */
  isEditing: boolean;
  /** Whether a save operation is in progress */
  isSubmitting: boolean;
  /** Current error message, if any */
  error: string | null;
  /** Start editing the field */
  startEditing: () => void;
  /** Stop editing (without saving) */
  stopEditing: () => void;
  /** Handle input change event */
  handleChange: (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => void;
  /** Handle keyboard events (Enter to save, Escape to cancel) */
  handleKeyDown: (e: React.KeyboardEvent) => void;
  /** Handle blur event (saves if value changed) */
  handleBlur: () => void;
  /** Cancel editing and restore original value */
  cancelEdit: () => void;
  /** Manually trigger save */
  save: () => Promise<void>;
  /** Set value programmatically */
  setValue: (value: string) => void;
}

/**
 * Validate value before saving
 */
function validateValue(
  value: string,
  allowEmpty: boolean,
  validate?: (value: string) => string | null
): string | null {
  if (!allowEmpty && value.trim() === '') {
    return 'Value cannot be empty';
  }

  if (validate) {
    return validate(value);
  }

  return null;
}

/**
 * A shared hook for managing inline editable field state and behavior.
 *
 * This hook extracts the common editing logic from EditableCell to be reused
 * across different editable field components (EditableCell for tables,
 * InlineEditField for detail pages).
 *
 * Features:
 * - Value state management with sync to initialValue prop
 * - Edit mode toggling
 * - Async save with loading and error states
 * - Validation support (built-in empty check + custom)
 * - Keyboard handling (Enter to save, Escape to cancel)
 * - Blur handling with conditional save
 * - Error recovery with value rollback
 *
 * @example
 * ```tsx
 * const {
 *   value,
 *   isEditing,
 *   isSubmitting,
 *   error,
 *   startEditing,
 *   handleChange,
 *   handleKeyDown,
 *   handleBlur,
 * } = useEditableField({
 *   initialValue: contact.bio,
 *   onSave: async (value) => {
 *     await updateContact(contact.id, { bio: value });
 *   },
 *   allowEmpty: true,
 * });
 * ```
 */
export function useEditableField(
  options: UseEditableFieldOptions
): UseEditableFieldReturn {
  const {
    initialValue,
    onSave,
    onCancel,
    validate,
    allowEmpty = false,
  } = options;

  const [value, setValue] = useState(initialValue || '');
  const [isEditing, setIsEditing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sync value when initialValue changes (e.g., from parent re-render)
  useEffect(() => {
    setValue(initialValue || '');
  }, [initialValue]);

  const startEditing = useCallback(() => {
    setIsEditing(true);
    setError(null);
  }, []);

  const stopEditing = useCallback(() => {
    setIsEditing(false);
  }, []);

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setValue(e.target.value);
      setError(null);
    },
    []
  );

  const save = useCallback(async (): Promise<void> => {
    const validationError = validateValue(value, allowEmpty, validate);
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      await onSave(value);
      setIsEditing(false);
    } catch (err) {
      // Handle save error by setting error state and reverting value
      setError(err instanceof Error ? err.message : 'Failed to save');
      setValue(initialValue || '');
      setIsEditing(true);
    } finally {
      setIsSubmitting(false);
    }
  }, [value, allowEmpty, validate, onSave, initialValue]);

  const handleBlur = useCallback(() => {
    // Skip blur handling if not editing or already submitting
    if (isSubmitting || !isEditing) return;

    // Exit edit mode first
    setIsEditing(false);

    // Only trigger save if value actually changed
    // Note: save() handles its own isEditing state on error (sets back to true)
    if (value !== initialValue) {
      save();
    }
  }, [isSubmitting, isEditing, value, initialValue, save]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        // Don't save on Enter in textarea (allow multiline)
        const isTextarea =
          (e.target as HTMLElement).tagName.toLowerCase() === 'textarea';
        if (!isTextarea) {
          e.preventDefault();
          if (value !== initialValue) {
            save();
          } else {
            setIsEditing(false);
          }
        }
      } else if (e.key === 'Escape') {
        setIsEditing(false);
        setValue(initialValue || '');
        setError(null);
        onCancel?.();
      }
    },
    [value, initialValue, save, onCancel]
  );

  const cancelEdit = useCallback(() => {
    setIsEditing(false);
    setValue(initialValue || '');
    setError(null);
    onCancel?.();
  }, [initialValue, onCancel]);

  return {
    value,
    isEditing,
    isSubmitting,
    error,
    startEditing,
    stopEditing,
    handleChange,
    handleKeyDown,
    handleBlur,
    cancelEdit,
    save,
    setValue,
  };
}

export default useEditableField;
