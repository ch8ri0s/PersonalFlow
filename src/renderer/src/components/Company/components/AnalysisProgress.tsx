// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Loader2 } from 'lucide-react';
import {
  getProgressMessage,
  shouldShowTimeMessage,
} from '../utils/progressHelpers';

interface AnalysisProgressProps {
  analysisProgress: number;
}

export const AnalysisProgress: React.FC<AnalysisProgressProps> = ({
  analysisProgress,
}) => {
  return (
    <div
      data-testid="company-intelligence-panel-header-progress"
      className="mb-4 p-3 bg-muted/30 rounded-lg border"
    >
      <div className="flex items-center justify-between text-sm mb-2">
        <div className="flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-action-primary" />
          <span className="text-foreground font-medium">
            Processing Company Intelligence
          </span>
        </div>
        <span className="text-foreground font-mono">{analysisProgress}%</span>
      </div>

      <div className="w-full bg-muted rounded-full h-2.5 mb-2">
        <div
          className="bg-action-primary h-2.5 rounded-full transition-all duration-500 ease-out"
          style={{ width: `${analysisProgress}%` }}
        />
      </div>

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{getProgressMessage(analysisProgress)}</span>
        {shouldShowTimeMessage(analysisProgress) && (
          <span>This may take a few minutes for large datasets</span>
        )}
      </div>
    </div>
  );
};
