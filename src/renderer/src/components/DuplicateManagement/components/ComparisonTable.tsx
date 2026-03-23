// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { FieldComparisonRow, FieldComparison } from './FieldComparisonRow';
import type { FieldSelections } from '../../../../../contracts/dedup/merge-operations.contract';

interface ComparisonTableProps {
  fieldComparisons: FieldComparison[];
  fieldSelections: FieldSelections;
  leftEntityId: string;
  rightEntityId: string;
  onFieldSelect: (fieldName: string, entityId: string) => void;
}

/**
 * Table displaying field-by-field comparison between two entities
 * Implements accessible table pattern with row selection
 */
export const ComparisonTable: React.FC<ComparisonTableProps> = ({
  fieldComparisons,
  fieldSelections,
  leftEntityId,
  rightEntityId,
  onFieldSelect,
}) => {
  const tableId = 'duplicates-comparison-table';
  const captionId = `${tableId}-caption`;

  return (
    <div
      className="rounded-lg border bg-card"
      data-testid="duplicates-comparison-table-container"
    >
      <div
        className="overflow-hidden"
        role="region"
        aria-labelledby={captionId}
      >
        <p id={captionId} className="sr-only">
          Field-by-field comparison table. Select values from Entity A or Entity
          B for each field.
        </p>

        {/* Table Header */}
        <div
          className="grid grid-cols-[200px_1fr_1fr] gap-0 border-b bg-muted/50"
          role="row"
          aria-label="Table header"
          data-testid="duplicates-comparison-table-header"
        >
          <div
            className="p-4 font-medium text-sm"
            role="columnheader"
            data-testid="duplicates-comparison-field-column-header"
          >
            Field
          </div>
          <div
            className="border-l p-4 font-medium text-sm text-info-700 dark:text-info-400"
            role="columnheader"
            data-testid="duplicates-comparison-entity-a-column-header"
          >
            Entity A
          </div>
          <div
            className="border-l p-4 font-medium text-sm text-warning-600 dark:text-warning-400"
            role="columnheader"
            data-testid="duplicates-comparison-entity-b-column-header"
          >
            Entity B
          </div>
        </div>

        {/* Table Body */}
        <div
          className="divide-y"
          role="rowgroup"
          data-testid="duplicates-comparison-table-body"
        >
          {fieldComparisons.map((comparison) => (
            <FieldComparisonRow
              key={comparison.fieldName}
              comparison={comparison}
              leftEntityId={leftEntityId}
              rightEntityId={rightEntityId}
              selectedEntityId={
                fieldSelections[comparison.fieldName] || leftEntityId
              }
              onSelect={onFieldSelect}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

// Re-export FieldComparison type for use in parent component
export type { FieldComparison };
