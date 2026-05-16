// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { SimpleTooltip } from '../../ui';
import { formatDate } from '../utils/mergeModalHelpers';

interface SourceProvenanceBadgeProps {
  source: string;
  setAt: number;
  t: (key: string, params?: Record<string, string>) => string;
}

export const SourceProvenanceBadge: React.FC<SourceProvenanceBadgeProps> = ({
  source,
  setAt,
  t,
}) => {
  const label = source.replaceAll('_', ' ');
  const formattedDate = formatDate(new Date(setAt).toISOString());
  return (
    <SimpleTooltip
      content={t('provenance.badge.tooltip', { date: formattedDate })}
    >
      <button
        type="button"
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs
                   text-[var(--color-gray-600)] bg-[var(--color-gray-100)]
                   dark:bg-[var(--color-gray-800)] dark:text-[var(--color-gray-400)]
                   cursor-default focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-500)]"
        aria-label={t('provenance.badge.ariaLabel', {
          source: label,
          date: formattedDate,
        })}
        data-testid="provenance-source-badge"
      >
        {label}
      </button>
    </SimpleTooltip>
  );
};
