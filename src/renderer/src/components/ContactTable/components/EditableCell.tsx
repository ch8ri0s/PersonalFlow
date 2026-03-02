// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import { Input } from '../../../ui';
import { Contact } from '../../../types/contacts';

interface EditableCellProps {
  value: string;
  row: { index: number; original: Contact };
  column: { id: string };
  updateData: (id: string, field: string, value: string) => Promise<void>;
}

export const EditableCell: React.FC<EditableCellProps> = ({
  value: initialValue,
  row: { original },
  column: { id },
  updateData,
}) => {
  const [value, setValue] = useState(initialValue || '');
  const [isEditing, setIsEditing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Update value if initialValue changes from parent
  useEffect(() => {
    setValue(initialValue || '');
  }, [initialValue]);

  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setValue(e.target.value);
    setSaveError(null);
  };

  const onBlur = () => {
    if (!isSubmitting && isEditing) {
      setIsEditing(false);
      if (value !== initialValue) {
        handleUpdate();
      }
    }
  };

  const handleUpdate = async () => {
    if (value.trim() === '') {
      setSaveError('Value cannot be empty');
      return;
    }

    setIsSubmitting(true);
    setSaveError(null);

    try {
      await updateData(original.id, id, value);
      setIsEditing(false);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Failed to save');
      setValue(initialValue || '');
      setIsEditing(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      if (value !== initialValue) {
        handleUpdate();
      } else {
        setIsEditing(false);
      }
    } else if (e.key === 'Escape') {
      setIsEditing(false);
      setValue(initialValue || '');
      setSaveError(null);
    }
  };

  return (
    <div className="relative w-full">
      {isEditing ? (
        <div>
          <Input
            value={value}
            onChange={onChange}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
            className={`h-7 w-full py-0 text-xs bg-transparent text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] border-transparent ${
              saveError
                ? 'focus:bg-[var(--color-error-50)]'
                : 'focus:bg-[var(--surface-subtle)]'
            }`}
            autoFocus
            disabled={isSubmitting}
          />
          {saveError && (
            <div className="absolute left-0 -bottom-6 z-10 bg-[var(--color-error-50)] text-[var(--color-error-600)] text-xs p-1 rounded shadow-sm border border-[var(--color-error-200)]">
              {saveError}
            </div>
          )}
          {isSubmitting && (
            <div className="absolute right-2 top-1">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--color-gray-400)]" />
            </div>
          )}
        </div>
      ) : (
        <div
          className="py-1 px-0.5 rounded-sm hover:bg-[var(--hover-bg)] cursor-text w-full text-sm text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]"
          onDoubleClick={() => setIsEditing(true)}
        >
          <span className="text-sm">{value || '-'}</span>
        </div>
      )}
    </div>
  );
};
