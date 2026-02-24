// SPDX-License-Identifier: EUPL-1.2
import React, { type ReactElement, useCallback } from 'react';
import { Loader2 } from 'lucide-react';
import { Input } from '../../ui';
import { useEditableField } from '../../hooks/shared/useEditableField';

/**
 * Generic props for EditableCell component
 * Uses generics to support any entity type with an id field
 */
export interface EditableCellProps<T extends { id: string }> {
  /** Current value to display/edit */
  value: string;
  /** Row data containing the entity */
  row: { index: number; original: T };
  /** Column configuration */
  column: { id: string };
  /** Callback to update the data */
  updateData: (id: string, field: string, value: string) => Promise<void>;
  /** Optional test ID for testing */
  'data-testid'?: string;
  /** Optional placeholder text when value is empty */
  placeholder?: string;
  /** Optional validation function */
  validate?: (value: string) => string | null;
  /** Optional flag to allow empty values */
  allowEmpty?: boolean;
  /** Optional custom class name for the input */
  inputClassName?: string;
  /** Optional custom class name for the display text */
  displayClassName?: string;
}

// Generate input className based on error state
function getInputClassName(
  saveError: string | null,
  inputClassName: string
): string {
  const baseClassName =
    'h-7 w-full py-0 text-xs bg-transparent text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] border-transparent';
  const focusStyles = saveError
    ? 'focus:bg-[var(--color-error-50)]'
    : 'focus:bg-[var(--surface-subtle)]';
  return `${baseClassName} ${focusStyles} ${inputClassName}`;
}

// Generate display className
function getDisplayClassName(displayClassName: string): string {
  const baseClassName =
    'py-1 px-0.5 rounded-sm hover:bg-[var(--hover-bg)] cursor-text w-full text-sm text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]';
  return `${baseClassName} ${displayClassName}`;
}

// Render error message
function renderErrorMessage(saveError: string | null): ReactElement | null {
  if (!saveError) return null;

  return (
    <div className="absolute left-0 -bottom-6 z-10 bg-[var(--color-error-50)] text-[var(--color-error-600)] text-xs p-1 rounded shadow-sm border border-[var(--color-error-200)]">
      {saveError}
    </div>
  );
}

// Render loading spinner
function renderLoadingSpinner(isSubmitting: boolean): ReactElement | null {
  if (!isSubmitting) return null;

  return (
    <div className="absolute right-2 top-1">
      <Loader2 className="h-4 w-4 animate-spin text-[var(--color-gray-400)]" />
    </div>
  );
}

/**
 * A generic editable cell component for inline editing in tables.
 * Supports any entity type with an id field.
 *
 * Features:
 * - Double-click to edit
 * - Enter to save, Escape to cancel
 * - Auto-save on blur
 * - Loading state during save
 * - Error display for failed saves
 * - Custom validation support
 *
 * @example
 * ```tsx
 * <EditableCell<Contact>
 *   value={contact.firstName}
 *   row={{ index: 0, original: contact }}
 *   column={{ id: 'firstName' }}
 *   updateData={async (id, field, value) => {
 *     await updateContact(id, { [field]: value });
 *   }}
 * />
 * ```
 */
export const EditableCell = <T extends { id: string }>({
  value: initialValue,
  row: { original },
  column: { id },
  updateData,
  'data-testid': dataTestId,
  placeholder = '-',
  validate,
  allowEmpty = false,
  inputClassName = '',
  displayClassName = '',
}: EditableCellProps<T>): React.ReactElement => {
  // Create the onSave callback that matches the expected signature
  const handleSave = useCallback(
    async (value: string) => {
      await updateData(original.id, id, value);
    },
    [updateData, original.id, id]
  );

  const {
    value,
    isEditing,
    isSubmitting,
    error: saveError,
    startEditing,
    handleChange,
    handleBlur,
    handleKeyDown,
  } = useEditableField({
    initialValue: initialValue || '',
    onSave: handleSave,
    validate,
    allowEmpty,
  });

  if (!isEditing) {
    return (
      <div className="relative w-full">
        <div
          data-testid={dataTestId}
          className={getDisplayClassName(displayClassName)}
          onDoubleClick={startEditing}
        >
          <span className="text-sm">{value || placeholder}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full">
      <div>
        <Input
          data-testid={dataTestId}
          value={value}
          onChange={handleChange}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          className={getInputClassName(saveError, inputClassName)}
          autoFocus
          disabled={isSubmitting}
        />
        {renderErrorMessage(saveError)}
        {renderLoadingSpinner(isSubmitting)}
      </div>
    </div>
  );
};

export default EditableCell;
