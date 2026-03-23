// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { CheckCircle } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../../../ui';

interface EnrichmentResultsProps {
  enriched: number;
  processed: number;
  failed: number;
  total: number;
}

export const EnrichmentResults: React.FC<EnrichmentResultsProps> = ({
  enriched,
  processed,
  failed,
  total,
}) => {
  const successRate = Math.round((enriched / total) * 100);

  return (
    <Card data-testid="bulk-enrichment-dialog-results">
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <CheckCircle className="h-4 w-4 text-success-600" />
          Enrichment Complete
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="flex justify-between">
              <span className="text-sm text-muted-foreground">
                ✓ Companies Enhanced:
              </span>
              <span className="font-medium">{enriched}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-sm text-muted-foreground">
                ✓ Total Processed:
              </span>
              <span className="font-medium">{processed}</span>
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex justify-between">
              <span className="text-sm text-muted-foreground">⚠ Failed:</span>
              <span className="font-medium">{failed}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-sm text-muted-foreground">
                Success Rate:
              </span>
              <span className="font-medium text-success-600">
                {successRate}%
              </span>
            </div>
          </div>
        </div>

        {failed > 0 && (
          <div className="mt-4 p-3 bg-warning-50 dark:bg-warning-800/30 rounded-lg">
            <div className="text-sm font-medium text-warning-600 dark:text-warning-400 mb-1">
              {failed} companies need manual review
            </div>
            <div className="text-xs text-warning-600 dark:text-warning-400">
              These companies may have incomplete data or require verification
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
