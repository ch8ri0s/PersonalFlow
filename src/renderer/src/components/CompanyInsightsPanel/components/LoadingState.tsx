// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Brain } from 'lucide-react';
import { Card, CardContent } from '../../../ui';

export const LoadingState: React.FC = () => {
  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-6">
          <div className="flex items-center justify-center">
            <Brain className="h-6 w-6 animate-pulse text-muted-foreground mr-2" />
            <span className="text-muted-foreground">
              Analyzing company insights...
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
