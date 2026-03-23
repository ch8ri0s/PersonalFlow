// SPDX-License-Identifier: EUPL-1.2
/**
 * Mapping Summary Component
 * Displays statistics about column mappings
 */

import React from 'react';

interface ColumnMapping {
  mapped_to_field: string | null;
  confidence: number;
}

interface MappingSummaryProps {
  mappings: ColumnMapping[];
  'data-testid'?: string;
}

export const MappingSummary: React.FC<MappingSummaryProps> = ({
  mappings,
  'data-testid': dataTestId,
}) => {
  const mappedCount = mappings.filter((m) => m.mapped_to_field).length;
  const highConfidenceCount = mappings.filter((m) => m.confidence >= 90).length;
  const unmappedCount = mappings.filter((m) => !m.mapped_to_field).length;

  return (
    <div
      data-testid={dataTestId || 'column-mapping-interface-summary'}
      className="bg-muted/50 border border rounded-lg p-4"
    >
      <h4 className="text-sm font-medium text-foreground mb-2">
        Mapping Summary
      </h4>
      <div className="grid grid-cols-2 gap-4 text-sm">
        <div>
          <span className="text-muted-foreground">Total CSV columns:</span>
          <span className="ml-2 font-medium text-foreground">
            {mappings.length}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground">Mapped columns:</span>
          <span className="ml-2 font-medium text-foreground">
            {mappedCount}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground">High confidence:</span>
          <span className="ml-2 font-medium text-foreground">
            {highConfidenceCount}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground">Unmapped:</span>
          <span className="ml-2 font-medium text-foreground">
            {unmappedCount}
          </span>
        </div>
      </div>
    </div>
  );
};
