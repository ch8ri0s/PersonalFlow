// SPDX-License-Identifier: EUPL-1.2
import React, { useRef, useEffect, type ReactElement } from 'react';
import { Loader2, Pencil } from 'lucide-react';
import { Input, Textarea } from '../../ui';
import { useEditableField } from '../../hooks/shared/useEditableField';
import { cn } from '../../utils/cn';

/**
 * Props for the InlineEditField component
 */
export interface InlineEditFieldProps {
  /** Current value to display/edit */
  value: string;
  /** Callback to save the value */
  onSave: (value: string) => Promise<void>;
  /** Optional callback when edit is cancelled */
  onCancel?: () => void;
  /** Optional test ID for testing */
  'data-testid'?: string;
  /** Optional placeholder text when value is empty */
  placeholder?: string;
  /** Optional validation function - returns error message or null */
  validate?: (value: string) => string | null;
  /** Whether empty values are allowed (default: true for optional fields) */
  allowEmpty?: boolean;
  /** Field type: 'input' for single line, 'textarea' for multiline */
  type?: 'input' | 'textarea';
  /** Optional custom class name for the container */
  className?: string;
  /** Optional custom class name for the input/textarea */
  inputClassName?: string;
  /** Optional custom class name for the display text */
  displayClassName?: string;
  /** Aria label for accessibility */
  'aria-label'?: string;
  /** Whether the field is disabled */
  disabled?: boolean;
}

// Generate input className based on state
const getInputClassName = (
  error: string | null,
  inputClassName: string
): string => {
  const baseClassName =
    'w-full text-sm bg-transparent text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] border-transparent';
  const focusStyles = error
    ? 'focus:bg-[var(--color-error-50)] border-[var(--color-error-300)]'
    : 'focus:bg-[var(--surface-subtle)]';
  return cn(baseClassName, focusStyles, inputClassName);
};

// Generate display className with hover state
const getDisplayClassName = (
  displayClassName: string,
  disabled: boolean
): string => {
  const baseClassName =
    'py-1.5 px-2 rounded-md w-full text-sm text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] select-none';
  const interactiveStyles = disabled
    ? 'cursor-default'
    : 'cursor-text hover:bg-[var(--hover-bg)] transition-colors duration-150';
  return cn(baseClassName, interactiveStyles, displayClassName);
};

// Build aria-label for display mode
const getDisplayAriaLabel = (
  ariaLabel: string | undefined,
  disabled: boolean
): string => {
  if (ariaLabel) {
    const state = disabled ? 'disabled' : 'click to edit';
    return `${ariaLabel}, ${state}`;
  }
  return disabled ? 'disabled' : 'Click to edit';
};

// Render error message inline
const ErrorMessage: React.FC<{ error: string | null }> = ({
  error,
}): ReactElement | null => {
  if (!error) return null;

  return (
    <div
      className="mt-1 text-xs text-[var(--color-error-600)]"
      role="alert"
      aria-live="polite"
    >
      {error}
    </div>
  );
};

// Render loading spinner
const LoadingSpinner: React.FC<{ isSubmitting: boolean }> = ({
  isSubmitting,
}): ReactElement | null => {
  if (!isSubmitting) return null;

  return (
    <div className="absolute right-2 top-1/2 -translate-y-1/2">
      <Loader2
        className="h-4 w-4 animate-spin text-[var(--color-gray-400)]"
        aria-hidden="true"
      />
    </div>
  );
};

// Render edit affordance for touch devices
const EditAffordance: React.FC<{ isTouch: boolean; disabled: boolean }> = ({
  isTouch,
  disabled,
}): ReactElement | null => {
  if (!isTouch || disabled) return null;

  return (
    <div className="absolute right-2 top-1/2 -translate-y-1/2 opacity-60">
      <Pencil
        className="h-3.5 w-3.5 text-[var(--color-gray-400)]"
        aria-hidden="true"
      />
    </div>
  );
};

// Screen reader status announcer
const ScreenReaderStatus: React.FC<{
  isSubmitting: boolean;
  error: string | null;
  isEditing: boolean;
}> = ({ isSubmitting, error, isEditing }): ReactElement => {
  let message = '';
  if (isSubmitting) {
    message = 'Saving...';
  } else if (error) {
    message = `Error: ${error}`;
  } else if (isEditing) {
    message = 'Editing. Press Enter to save or Escape to cancel.';
  }

  return (
    <div
      className="sr-only"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      {message}
    </div>
  );
};

// Display mode component
interface DisplayModeProps {
  value: string;
  placeholder: string;
  displayClassName: string;
  disabled: boolean;
  ariaLabel: string | undefined;
  dataTestId: string | undefined;
  isTouch: boolean;
  className: string;
  onStartEditing: () => void;
  displayRef?: React.RefObject<HTMLDivElement | null>;
}

const DisplayMode: React.FC<DisplayModeProps> = ({
  value,
  placeholder,
  displayClassName,
  disabled,
  ariaLabel,
  dataTestId,
  isTouch,
  className,
  onStartEditing,
  displayRef,
}): ReactElement => {
  const handleClick = () => {
    if (!disabled) {
      onStartEditing();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
      e.preventDefault();
      onStartEditing();
    }
  };

  return (
    <div className={cn('relative w-full', className)}>
      <div
        ref={displayRef}
        data-testid={dataTestId}
        className={getDisplayClassName(displayClassName, disabled)}
        onClick={handleClick}
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-label={getDisplayAriaLabel(ariaLabel, disabled)}
        onKeyDown={handleKeyDown}
      >
        <span className={value ? '' : 'text-[var(--color-gray-400)] italic'}>
          {value || placeholder}
        </span>
      </div>
      <EditAffordance isTouch={isTouch} disabled={disabled} />
    </div>
  );
};

// Edit mode component
interface EditModeProps {
  value: string;
  placeholder: string;
  type: 'input' | 'textarea';
  inputClassName: string;
  error: string | null;
  isSubmitting: boolean;
  isEditing: boolean;
  ariaLabel: string | undefined;
  dataTestId: string | undefined;
  className: string;
  inputRef: React.RefObject<HTMLInputElement | HTMLTextAreaElement | null>;
  onChange: (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => void;
  onBlur: () => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
}

const EditMode: React.FC<EditModeProps> = ({
  value,
  placeholder,
  type,
  inputClassName,
  error,
  isSubmitting,
  isEditing,
  ariaLabel,
  dataTestId,
  className,
  inputRef,
  onChange,
  onBlur,
  onKeyDown,
}): ReactElement => {
  const InputComponent = type === 'textarea' ? Textarea : Input;

  return (
    <div className={cn('relative w-full', className)}>
      <div>
        <InputComponent
          ref={
            inputRef as React.RefObject<HTMLInputElement & HTMLTextAreaElement>
          }
          data-testid={dataTestId}
          value={value}
          onChange={onChange}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
          className={getInputClassName(error, inputClassName)}
          disabled={isSubmitting}
          aria-label={ariaLabel}
          aria-invalid={!!error}
          aria-describedby={error ? `${dataTestId}-error` : undefined}
          placeholder={placeholder}
        />
        <ErrorMessage error={error} />
        <LoadingSpinner isSubmitting={isSubmitting} />
      </div>
      <ScreenReaderStatus
        isSubmitting={isSubmitting}
        error={error}
        isEditing={isEditing}
      />
    </div>
  );
};

/**
 * An inline editable field component for detail pages.
 * Single-click to edit with Attio-style interaction.
 *
 * Features:
 * - Single-click to edit (not double-click)
 * - Hover state with subtle highlight
 * - Auto-select text on edit activation
 * - Enter to save (input), Escape to cancel
 * - Auto-save on blur
 * - Loading state during save
 * - Error display with rollback
 * - Touch device support with edit affordance
 * - Full keyboard and screen reader accessibility
 *
 * @example
 * ```tsx
 * <InlineEditField
 *   value={contact.bio}
 *   onSave={async (value) => {
 *     await updateContact(contact.id, { bio: value });
 *   }}
 *   type="textarea"
 *   allowEmpty={true}
 *   placeholder="Add a bio..."
 *   aria-label="Contact bio"
 * />
 * ```
 */
export const InlineEditField: React.FC<InlineEditFieldProps> = ({
  value: initialValue,
  onSave,
  onCancel,
  'data-testid': dataTestId,
  placeholder = 'Click to edit',
  validate,
  allowEmpty = true,
  type = 'input',
  className = '',
  inputClassName = '',
  displayClassName = '',
  'aria-label': ariaLabel,
  disabled = false,
}) => {
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const displayRef = useRef<HTMLDivElement>(null);
  const wasEditingRef = useRef(false);

  // Detect touch device
  const isTouchDevice =
    typeof window !== 'undefined' && 'ontouchstart' in window;

  const {
    value,
    isEditing,
    isSubmitting,
    error,
    startEditing,
    handleChange,
    handleBlur,
    handleKeyDown,
  } = useEditableField({
    initialValue: initialValue || '',
    onSave,
    onCancel,
    validate,
    allowEmpty,
  });

  // Auto-focus and select text when entering edit mode
  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  // Return focus to display element after save (Task 1.8: ensure focus returns to field)
  useEffect(() => {
    if (wasEditingRef.current && !isEditing && displayRef.current) {
      displayRef.current.focus();
    }
    wasEditingRef.current = isEditing;
  }, [isEditing]);

  if (!isEditing) {
    return (
      <DisplayMode
        value={value}
        placeholder={placeholder}
        displayClassName={displayClassName}
        disabled={disabled}
        ariaLabel={ariaLabel}
        dataTestId={dataTestId}
        isTouch={isTouchDevice}
        className={className}
        onStartEditing={startEditing}
        displayRef={displayRef}
      />
    );
  }

  return (
    <EditMode
      value={value}
      placeholder={placeholder}
      type={type}
      inputClassName={inputClassName}
      error={error}
      isSubmitting={isSubmitting}
      isEditing={isEditing}
      ariaLabel={ariaLabel}
      dataTestId={dataTestId}
      className={className}
      inputRef={inputRef}
      onChange={handleChange}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
    />
  );
};

export default InlineEditField;
