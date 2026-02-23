// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Card, CardContent } from '../../../ui';
import { formatDate } from '../utils/duplicateMergeHelpers';

interface FieldSelectionCardProps {
  field: string;
  value: string | undefined;
  label: string;
  date: string;
  isSelected: boolean;
  onClick: () => void;
  testId: string;
}

const FieldSelectionCard: React.FC<FieldSelectionCardProps> = ({
  field: _field,
  value,
  label,
  date,
  isSelected,
  onClick,
  testId,
}) => {
  const cardClassName = isSelected
    ? 'cursor-pointer transition-all ring-2 ring-[var(--color-brand-500)] bg-[var(--color-brand-50)] dark:bg-[var(--color-brand-950)]'
    : 'cursor-pointer transition-all hover:bg-[var(--surface-subtle)] dark:hover:bg-[var(--surface-subtle-dark)]';

  return (
    <Card className={cardClassName} onClick={onClick} data-testid={testId}>
      <CardContent className="p-3" data-testid={`${testId}-content`}>
        <div
          className="text-xs text-[var(--color-gray-500)] mb-1"
          data-testid={`${testId}-label`}
        >
          {label}
        </div>
        <div
          className="text-sm font-medium truncate"
          data-testid={`${testId}-value`}
        >
          {value || '—'}
        </div>
        <div
          className="text-xs text-[var(--color-gray-400)] mt-1"
          data-testid={`${testId}-date`}
        >
          {formatDate(date)}
        </div>
      </CardContent>
    </Card>
  );
};

export default FieldSelectionCard;
