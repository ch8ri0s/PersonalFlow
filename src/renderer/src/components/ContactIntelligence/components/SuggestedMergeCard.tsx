// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Check } from 'lucide-react';
import { Card, CardContent } from '../../../ui';

interface SuggestedMergeCardProps {
  field: string;
  value: string | undefined;
  label: string;
  hint: string;
  isCustom: boolean;
  testId: string;
}

const SuggestedMergeCard: React.FC<SuggestedMergeCardProps> = ({
  field: _field,
  value,
  label,
  hint,
  isCustom,
  testId,
}) => {
  const cardClassName = !isCustom
    ? 'ring-2 ring-[var(--color-success-600)] bg-[var(--color-success-50)]'
    : 'bg-[var(--surface-subtle)] dark:bg-[var(--surface-subtle-dark)]';

  return (
    <Card className={cardClassName} data-testid={testId}>
      <CardContent className="p-3" data-testid={`${testId}-content`}>
        <div
          className="text-xs text-[var(--color-gray-500)] mb-1 flex items-center gap-1"
          data-testid={`${testId}-label`}
        >
          <Check className="h-3 w-3" />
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
          data-testid={`${testId}-hint`}
        >
          {hint}
        </div>
      </CardContent>
    </Card>
  );
};

export default SuggestedMergeCard;
