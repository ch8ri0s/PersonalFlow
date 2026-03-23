// SPDX-License-Identifier: EUPL-1.2
/**
 * FieldDiffDisplay - Side-by-side old vs new value display
 * Story 9-2, AC3
 */

import React from 'react';
import { useTranslation } from '../../hooks';
import type { FieldDiff } from '../../types/macContacts';

interface FieldDiffDisplayProps {
  diff: FieldDiff;
}

function formatValue(value: string | string[] | null): string {
  if (value === null || value === '') return '—';
  if (Array.isArray(value)) return value.join(', ') || '—';
  return value;
}

export const FieldDiffDisplay: React.FC<FieldDiffDisplayProps> = ({ diff }) => {
  const { t } = useTranslation();

  return (
    <div
      className="flex items-center gap-2 text-sm py-1"
      data-testid="field-diff"
    >
      <span className="text-muted-foreground min-w-24 font-medium">
        {t(
          `settings.integrations.macContacts.changes.fields.${diff.fieldName}`,
          { defaultValue: diff.fieldName }
        )}
      </span>
      <span className="line-through text-destructive/70">
        {formatValue(diff.oldValue)}
      </span>
      <span className="text-muted-foreground" aria-hidden="true">
        →
      </span>
      <span className="text-emerald-600 dark:text-emerald-400 font-medium">
        {formatValue(diff.newValue)}
      </span>
    </div>
  );
};
