// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { FieldDiffActions } from './FieldDiffActions';

interface FieldDiffRowProps {
  field: string;
  originalValue: any;
  enhancedValue: any;
  accepted: boolean;
  rejected: boolean;
  onAccept?: (field: string, value: any) => void;
  onReject?: (field: string) => void;
  dataTestId?: string;
}

const createTestIdGetter = (baseId: string | undefined) => {
  return (suffix: string): string => {
    return baseId ? `${baseId}-${suffix}` : `change-highlighter-${suffix}`;
  };
};

const getRowClassName = (accepted: boolean, rejected: boolean): string => {
  let className = 'field-diff-row';
  if (accepted) className += ' accepted';
  if (rejected) className += ' rejected';
  return className;
};

export const FieldDiffRow: React.FC<FieldDiffRowProps> = ({
  field,
  originalValue,
  enhancedValue,
  accepted,
  rejected,
  onAccept,
  onReject,
  dataTestId,
}) => {
  const fieldLabel = field.replace(/_/g, ' ');
  const getTestId = createTestIdGetter(dataTestId);

  return (
    <div
      data-testid={getTestId(`field-${field}`)}
      className={getRowClassName(accepted, rejected)}
    >
      <div
        data-testid={getTestId(`field-${field}-label`)}
        className="field-label font-medium text-sm text-muted-foreground"
      >
        {fieldLabel}
      </div>

      <div
        data-testid={getTestId(`field-${field}-values`)}
        className="field-values flex gap-2 items-center"
      >
        <span
          data-testid={getTestId(`field-${field}-original`)}
          className="text-xs text-muted-foreground line-through"
        >
          {originalValue ?? <em>empty</em>}
        </span>

        <span
          data-testid={getTestId(`field-${field}-arrow`)}
          className="arrow text-muted-foreground"
        >
          →
        </span>

        <span
          data-testid={getTestId(`field-${field}-enhanced`)}
          className="suggested-value text-sm font-semibold bg-warning-50 dark:bg-warning-800/30 px-2 py-1 rounded"
        >
          {enhancedValue ?? <em>empty</em>}
        </span>

        <FieldDiffActions
          field={field}
          enhancedValue={enhancedValue}
          accepted={accepted}
          rejected={rejected}
          onAccept={onAccept}
          onReject={onReject}
          getTestId={getTestId}
        />
      </div>
    </div>
  );
};
