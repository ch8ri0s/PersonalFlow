// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Info } from 'lucide-react';

interface ImportSummaryBoxProps {
  validRowCount: number;
  duplicateCount: number;
}

export const ImportSummaryBox: React.FC<ImportSummaryBoxProps> = ({
  validRowCount,
  duplicateCount,
}) => {
  return (
    <div
      data-testid="import-options-panel-summary"
      className="bg-muted/50 border border rounded-lg p-4"
    >
      <h4 className="text-sm font-medium text-foreground mb-2 flex items-center">
        <Info className="w-4 h-4 mr-2" />
        Import Summary
      </h4>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <span className="text-muted-foreground">Valid Rows:</span>
          <span className="ml-2 font-medium text-foreground">
            {validRowCount}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground">Potential Duplicates:</span>
          <span className="ml-2 font-medium text-foreground">
            {duplicateCount}
          </span>
        </div>
      </div>
    </div>
  );
};
