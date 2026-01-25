/**
 * Progress Stats Component
 * Grid of statistics cards showing import progress
 */

import React from 'react';
import { TrendingUp, CheckCircle, XCircle, Clock } from 'lucide-react';

interface ImportProgress {
  processed_rows: number;
  successful_rows: number;
  failed_rows: number;
}

interface ProgressStatsProps {
  progress: ImportProgress;
  estimatedTimeRemaining: string;
  'data-testid'?: string;
}

export const ProgressStats: React.FC<ProgressStatsProps> = ({
  progress,
  estimatedTimeRemaining,
  'data-testid': dataTestId,
}) => {
  return (
    <div
      data-testid={dataTestId || 'import-execution-progress-stats'}
      className="grid grid-cols-2 md:grid-cols-4 gap-4"
    >
      <div
        data-testid="import-execution-progress-processed"
        className="bg-card border border rounded-lg p-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground">Processed</p>
            <p className="text-xl font-bold text-foreground">
              {progress.processed_rows}
            </p>
          </div>
          <TrendingUp className="w-6 h-6 text-primary" />
        </div>
      </div>

      <div
        data-testid="import-execution-progress-successful"
        className="bg-card border border rounded-lg p-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground">Successful</p>
            <p className="text-xl font-bold text-green-600 dark:text-green-400">
              {progress.successful_rows}
            </p>
          </div>
          <CheckCircle className="w-6 h-6 text-green-600 dark:text-green-500" />
        </div>
      </div>

      <div
        data-testid="import-execution-progress-failed"
        className="bg-card border border rounded-lg p-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground">Failed</p>
            <p className="text-xl font-bold text-red-600 dark:text-red-400">
              {progress.failed_rows}
            </p>
          </div>
          <XCircle className="w-6 h-6 text-red-600 dark:text-red-500" />
        </div>
      </div>

      <div
        data-testid="import-execution-progress-time-left"
        className="bg-card border border rounded-lg p-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground">Time Left</p>
            <p className="text-xl font-bold text-foreground">
              {estimatedTimeRemaining}
            </p>
          </div>
          <Clock className="w-6 h-6 text-muted-foreground" />
        </div>
      </div>
    </div>
  );
};
