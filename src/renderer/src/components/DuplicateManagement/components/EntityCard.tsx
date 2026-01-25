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
}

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
}) => {
  const isAllSelected = selectedCount === totalFields && totalFields > 0;
  const headingId = `${testIdPrefix}-heading`;
  const truncatedId = entity.id.slice(0, 8);

  return (
    <article
      className={`rounded-lg border bg-card p-4 ${isAllSelected ? 'ring-2 ring-primary' : ''}`}
      aria-labelledby={headingId}
      aria-describedby={`${testIdPrefix}-selection-status`}
      data-testid={`${testIdPrefix}-card`}
    >
      <div className="flex items-center justify-between mb-2">
        <h2
          id={headingId}
          className="text-lg font-semibold"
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
          className="text-xs font-medium text-primary"
          aria-live="polite"
          data-testid={`${testIdPrefix}-selection-count`}
        >
          {selectedCount} field{selectedCount !== 1 ? 's' : ''} selected
        </span>
        <button
          type="button"
          onClick={onSelectAll}
          className="text-xs text-primary hover:underline focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 rounded px-1"
          aria-label={`Select all ${totalFields} fields from ${label}`}
          data-testid={`${testIdPrefix}-select-all`}
        >
          Select All
        </button>
      </div>
    </article>
  );
};
