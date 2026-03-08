// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { AlertCircle } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../../../ui';

interface EnrichmentErrorsProps {
  errors: string[];
}

export const EnrichmentErrors: React.FC<EnrichmentErrorsProps> = ({
  errors,
}) => {
  const displayErrors = errors.slice(0, 5);
  const remainingCount = errors.length - 5;

  return (
    <Card data-testid="bulk-enrichment-dialog-errors">
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-error-600" />
          Issues ({errors.length})
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="max-h-32 overflow-y-auto space-y-1">
          {displayErrors.map((error) => (
            <div
              key={error}
              className="text-sm text-error-600 dark:text-error-300 bg-error-50 dark:bg-error-600/20 p-2 rounded"
            >
              {error}
            </div>
          ))}
          {remainingCount > 0 && (
            <div className="text-xs text-muted-foreground italic">
              ... and {remainingCount} more issues
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
};
