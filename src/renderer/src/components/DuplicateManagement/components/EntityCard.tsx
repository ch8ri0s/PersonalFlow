// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { Entity } from '../../../../../types/kg/entity.types';

interface EntityCardProps {
  entity: Entity;
  label: string;
  sublabel?: string;
  selectedCount: number;
  totalFields: number;
  onSelectAll: () => void;
  testIdPrefix: string;
  accent?: 'blue' | 'amber';
}

const accentClasses = {
  blue: {
    ring: 'ring-info-600',
    border: 'border-l-4 border-l-info-600 dark:border-l-info-400',
    heading: 'text-info-700 dark:text-info-400',
    count: 'text-info-700 dark:text-info-400',
    action: 'text-info-700 dark:text-info-400 hover:underline',
  },
  amber: {
    ring: 'ring-warning-600',
    border: 'border-l-4 border-l-warning-600 dark:border-l-warning-400',
    heading: 'text-warning-600 dark:text-warning-400',
    count: 'text-warning-600 dark:text-warning-400',
    action: 'text-warning-600 dark:text-warning-400 hover:underline',
  },
};

/**
 * Card component displaying entity information and selection count
 * Shows entity details and provides "Select All" functionality
 */
export const EntityCard: React.FC<EntityCardProps> = ({
  entity,
  label,
  sublabel,
  selectedCount,
  totalFields,
  onSelectAll,
  testIdPrefix,
  accent,
}) => {
  const isAllSelected = selectedCount === totalFields && totalFields > 0;
  const headingId = `${testIdPrefix}-heading`;
  const truncatedId = entity.id.slice(0, 8);
  const colors = accent ? accentClasses[accent] : null;

  return (
    <article
      className={`rounded-lg border bg-card p-4 ${colors?.border ?? ''} ${isAllSelected ? `ring-2 ${colors?.ring ?? 'ring-primary'}` : ''}`}
      aria-labelledby={headingId}
      aria-describedby={`${testIdPrefix}-selection-status`}
      data-testid={`${testIdPrefix}-card`}
    >
      <div className="flex items-center justify-between mb-2">
        <h2
          id={headingId}
          className={`text-lg font-semibold ${colors?.heading ?? ''}`}
          data-testid={`${testIdPrefix}-label`}
        >
          {label}
        </h2>
        <span
          className="text-xs text-muted-foreground"
          aria-label={`Entity ID: ${truncatedId}`}
          data-testid={`${testIdPrefix}-id`}
        >
          ID: {truncatedId}...
        </span>
      </div>
      {sublabel && (
        <div
          className="text-sm text-muted-foreground mb-3"
          data-testid={`${testIdPrefix}-name`}
        >
          {entity.name || 'Unnamed'}
        </div>
      )}
      <div className="flex items-center justify-between">
        <span
          id={`${testIdPrefix}-selection-status`}
          className={`text-xs font-medium ${colors?.count ?? 'text-primary'}`}
          aria-live="polite"
          data-testid={`${testIdPrefix}-selection-count`}
        >
          {selectedCount} field{selectedCount !== 1 ? 's' : ''} selected
        </span>
        <button
          type="button"
          onClick={onSelectAll}
          className={`text-xs ${colors?.action ?? 'text-primary hover:underline'} focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 rounded px-1`}
          aria-label={`Select all ${totalFields} fields from ${label}`}
          data-testid={`${testIdPrefix}-select-all`}
        >
          Select All
        </button>
      </div>
    </article>
  );
};
