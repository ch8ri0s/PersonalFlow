// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { cn } from '../../lib/utils';
import {
  formatArrayDisplay,
  isValueEmpty,
} from './StreamlinedMergeDialog.helpers';

interface FieldValueDisplayProps {
  value: any;
  type: 'text' | 'array';
  fieldName: string;
  isSelected: boolean;
  isDifferent: boolean;
}

/** Render a field value inline, matching FieldValue component patterns */
export const FieldValueDisplay: React.FC<FieldValueDisplayProps> = ({
  value,
  type,
  fieldName,
  isSelected,
  isDifferent,
}) => {
  const displayStr =
    type === 'array' ? formatArrayDisplay(value) : String(value || '');
  const empty = isValueEmpty(value) || displayStr.trim() === '';

  if (empty) {
    return (
      <span
        className={cn(
          'italic text-sm',
          isSelected ? 'text-muted-foreground/70' : 'text-muted-foreground'
        )}
      >
        (empty)
      </span>
    );
  }

  // Experience field can have newlines (job title + company)
  if (type === 'text' && fieldName === 'experience') {
    return (
      <span
        className={cn(
          'text-sm whitespace-pre-line',
          isDifferent && 'font-medium',
          isSelected && 'text-primary font-semibold'
        )}
      >
        {displayStr}
      </span>
    );
  }

  return (
    <span
      className={cn(
        'text-sm',
        isDifferent && 'font-medium',
        isSelected && 'text-primary font-semibold'
      )}
    >
      {displayStr}
    </span>
  );
};
