// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Check } from 'lucide-react';
import { Card, CardContent } from '../../../ui';
import { formatDate } from '../utils/duplicateMergeHelpers';

interface FieldComparisonCardProps {
  value: string | undefined;
  label: string;
  date?: string;
  isSelected?: boolean;
  isClickable?: boolean;
  isSuggested?: boolean;
  testIdPrefix: string;
  onClick?: () => void;
  tIntelligence: (key: string, params?: Record<string, unknown>) => string;
}

const getCardClassName = (
  isClickable: boolean,
  isSelected: boolean
): string => {
  if (!isClickable) {
    return isSelected
      ? 'bg-[var(--surface-subtle)] dark:bg-[var(--surface-subtle-dark)]'
      : 'ring-2 ring-[var(--color-success-600)] bg-[var(--color-success-50)]';
  }

  return isSelected
    ? 'cursor-pointer transition-all ring-2 ring-[var(--color-brand-500)] bg-[var(--color-brand-50)] dark:bg-[var(--color-brand-950)]'
    : 'cursor-pointer transition-all hover:bg-[var(--surface-subtle)] dark:hover:bg-[var(--surface-subtle-dark)]';
};

const renderLabel = (
  isSuggested: boolean,
  label: string,
  testIdPrefix: string
) => {
  if (isSuggested) {
    return (
      <div
        className="text-xs text-[var(--color-gray-500)] mb-1 flex items-center gap-1"
        data-testid={`${testIdPrefix}-label`}
      >
        <Check className="h-3 w-3" />
        {label}
      </div>
    );
  }

  return (
    <div
      className="text-xs text-[var(--color-gray-500)] mb-1"
      data-testid={`${testIdPrefix}-label`}
    >
      {label}
    </div>
  );
};

const renderDateHint = (
  date: string | undefined,
  isSuggested: boolean,
  testIdPrefix: string,
  tIntelligence: (key: string, params?: Record<string, unknown>) => string
) => {
  if (date) {
    return (
      <div
        className="text-xs text-[var(--color-gray-400)] mt-1"
        data-testid={`${testIdPrefix}-date`}
      >
        {isSuggested
          ? tIntelligence('aiSuggestion')
          : tIntelligence('createdDate', { date: formatDate(date) })}
      </div>
    );
  }

  if (isSuggested) {
    return (
      <div
        className="text-xs text-[var(--color-gray-400)] mt-1"
        data-testid={`${testIdPrefix}-hint`}
      >
        {tIntelligence('aiSuggestion')}
      </div>
    );
  }

  return null;
};

export const FieldComparisonCard: React.FC<FieldComparisonCardProps> = ({
  value,
  label,
  date,
  isSelected = false,
  isClickable = true,
  isSuggested = false,
  testIdPrefix,
  onClick,
  tIntelligence,
}) => {
  const cardClass = getCardClassName(isClickable, isSelected);

  return (
    <Card
      className={cardClass}
      onClick={isClickable ? onClick : undefined}
      data-testid={`${testIdPrefix}-card`}
    >
      <CardContent className="p-3" data-testid={`${testIdPrefix}-content`}>
        {renderLabel(isSuggested, label, testIdPrefix)}
        <div
          className="text-sm font-medium truncate"
          data-testid={`${testIdPrefix}-value`}
        >
          {value || '—'}
        </div>
        {renderDateHint(date, isSuggested, testIdPrefix, tIntelligence)}
      </CardContent>
    </Card>
  );
};
