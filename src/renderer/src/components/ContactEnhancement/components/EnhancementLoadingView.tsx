// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Loader2 } from 'lucide-react';
import { Card, CardContent } from '../../../ui';

interface EnhancementLoadingViewProps {
  dataTestId?: string;
}

export const EnhancementLoadingView: React.FC<EnhancementLoadingViewProps> = ({
  dataTestId,
}) => {
  const testId = dataTestId
    ? `${dataTestId}-loading`
    : 'inline-enhancement-loading';

  return (
    <Card data-testid={testId} className="mb-6">
      <CardContent className="p-6">
        <div className="flex items-center justify-center space-x-3">
          <Loader2 className="w-5 h-5 animate-spin text-action-primary" />
          <span className="text-muted-foreground">
            Searching Google and LinkedIn for profile data...
          </span>
        </div>
      </CardContent>
    </Card>
  );
};
