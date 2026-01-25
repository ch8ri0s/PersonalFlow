import React, { useState, useEffect, type ReactElement } from 'react';
import { Loader2 } from 'lucide-react';
import { Input } from '../../ui';

interface SaveErrorHandlerParams {
  error: unknown;
  initialValue: string;
  setSaveError: (error: string | null) => void;
  setValue: (value: string) => void;
  setIsEditing: (isEditing: boolean) => void;
}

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

// Validate value before saving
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

// Handle save error by setting error state and reverting value
function handleSaveError(params: SaveErrorHandlerParams): void {
  const { error, initialValue, setSaveError, setValue, setIsEditing } = params;
  setSaveError(error instanceof Error ? error.message : 'Failed to save');
  setValue(initialValue || '');
  setIsEditing(true);
}

// Generate input className based on error state
function getInputClassName(
  saveError: string | null,
  inputClassName: string
): string {
  const baseClassName =
    'h-7 w-full py-0 text-xs bg-[var(--surface-default)] text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] border-[var(--border-default)]';
  const focusRing = saveError
    ? 'focus:ring-[var(--color-error-200)]'
    : 'focus:ring-[var(--focus-ring-color)]';
  return `${baseClassName} ${focusRing} ${inputClassName}`;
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

interface UseEditableCellConfig<T extends { id: string }> {
  initialValue: string;
  original: T;
  fieldId: string;
  updateData: (id: string, field: string, value: string) => Promise<void>;
  validate?: (value: string) => string | null;
  allowEmpty?: boolean;
}

// Custom hook to handle editable cell state and logic
function useEditableCell<T extends { id: string }>(
  config: UseEditableCellConfig<T>
) {
  const {
    initialValue,
    original,
    fieldId,
    updateData,
    validate,
    allowEmpty = false,
  } = config;
  const [value, setValue] = useState(initialValue || '');
  const [isEditing, setIsEditing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setValue(initialValue || '');
  }, [initialValue]);

  const onChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    setValue(e.target.value);
    setSaveError(null);
  };

  const handleUpdate = async (): Promise<void> => {
    const validationError = validateValue(value, allowEmpty, validate);
    if (validationError) {
      setSaveError(validationError);
      return;
    }

    setIsSubmitting(true);
    setSaveError(null);

    try {
      await updateData(original.id, fieldId, value);
      setIsEditing(false);
    } catch (error) {
      handleSaveError({
        error,
        initialValue,
        setSaveError,
        setValue,
        setIsEditing,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const onBlur = (): void => {
    if (isSubmitting || !isEditing) return;
    setIsEditing(false);
    if (value !== initialValue) {
      handleUpdate();
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter') {
      value !== initialValue ? handleUpdate() : setIsEditing(false);
    } else if (e.key === 'Escape') {
      setIsEditing(false);
      setValue(initialValue);
      setSaveError(null);
    }
  };

  return {
    value,
    isEditing,
    isSubmitting,
    saveError,
    setIsEditing,
    onChange,
    onBlur,
    onKeyDown,
  };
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
  const {
    value,
    isEditing,
    isSubmitting,
    saveError,
    setIsEditing,
    onChange,
    onBlur,
    onKeyDown,
  } = useEditableCell({
    initialValue,
    original,
    fieldId: id,
    updateData,
    validate,
    allowEmpty,
  });

  if (!isEditing) {
    return (
      <div className="relative w-full">
        <div
          data-testid={dataTestId}
          className={getDisplayClassName(displayClassName)}
          onDoubleClick={() => setIsEditing(true)}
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
          onChange={onChange}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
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
