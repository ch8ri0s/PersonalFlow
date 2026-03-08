// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Progress,
  Badge,
} from '../../../ui';

interface BulkEnrichmentProgress {
  total: number;
  processed: number;
  enriched: number;
  failed: number;
  currentCompany?: string;
  status: 'preparing' | 'processing' | 'completed' | 'failed';
  errors: string[];
}

interface EnrichmentProgressProps {
  progress: BulkEnrichmentProgress;
  statusText: string;
  progressPercentage: number;
}

export const EnrichmentProgress: React.FC<EnrichmentProgressProps> = ({
  progress,
  statusText,
  progressPercentage,
}) => {
  return (
    <Card data-testid="bulk-enrichment-dialog-progress">
      <CardHeader>
        <CardTitle className="text-base flex items-center justify-between">
          <span>Progress</span>
          <Badge variant="outline">
            {progress.processed} of {progress.total}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <div className="flex justify-between text-sm">
            <span>{statusText}</span>
            <span>{progressPercentage}%</span>
          </div>
          <Progress
            data-testid="bulk-enrichment-dialog-progress-bar"
            value={progressPercentage}
            className="h-2"
          />
        </div>

        {progress.status === 'processing' && progress.currentCompany && (
          <div className="text-sm">
            <span className="text-muted-foreground">
              Currently processing:{' '}
            </span>
            <span className="font-medium">{progress.currentCompany}</span>
          </div>
        )}

        <div className="grid grid-cols-3 gap-4 pt-2">
          <div
            data-testid="bulk-enrichment-dialog-stats-enriched"
            className="text-center"
          >
            <div className="text-2xl font-bold text-success-600">
              {progress.enriched}
            </div>
            <div className="text-xs text-muted-foreground">Enhanced</div>
          </div>
          <div
            data-testid="bulk-enrichment-dialog-stats-processed"
            className="text-center"
          >
            <div className="text-2xl font-bold text-foreground">
              {progress.processed}
            </div>
            <div className="text-xs text-muted-foreground">Processed</div>
          </div>
          <div
            data-testid="bulk-enrichment-dialog-stats-failed"
            className="text-center"
          >
            <div className="text-2xl font-bold text-error-600">
              {progress.failed}
            </div>
            <div className="text-xs text-muted-foreground">Failed</div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
