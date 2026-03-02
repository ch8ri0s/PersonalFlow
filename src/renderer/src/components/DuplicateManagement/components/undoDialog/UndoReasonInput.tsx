// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from '../../../../hooks';

interface UndoReasonInputProps {
  value: string;
  onChange: (value: string) => void;
  isUndoing: boolean;
}

/**
 * Text input component for providing an optional reason when undoing a merge
 */
export const UndoReasonInput: React.FC<UndoReasonInputProps> = ({
  value,
  onChange,
  isUndoing,
}) => {
  const { tDuplicates } = useTranslation();
  const inputId = 'undo-reason';
  const descriptionId = 'undo-reason-description';

  return (
    <div className="space-y-2" data-testid="undo-reason-section">
      <label
        htmlFor={inputId}
        className="text-sm font-medium"
        data-testid="undo-reason-label"
      >
        {tDuplicates('undo.reasonLabel')}
      </label>
      <textarea
        id={inputId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={tDuplicates('undo.reasonPlaceholder')}
        className="w-full p-3 rounded-md border border-transparent bg-transparent text-sm resize-none focus:outline-none focus:bg-[var(--surface-subtle)]"
        rows={2}
        disabled={isUndoing}
        aria-describedby={descriptionId}
        aria-disabled={isUndoing}
        data-testid="undo-reason-input"
      />
      <p id={descriptionId} className="sr-only">
        {tDuplicates('undo.reasonDescription')}
      </p>
    </div>
  );
};
