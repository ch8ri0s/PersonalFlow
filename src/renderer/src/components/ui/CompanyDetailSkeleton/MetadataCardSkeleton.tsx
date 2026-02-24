// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Skeleton } from '../../../ui/shadcn/skeleton';
import { Card, CardContent, CardHeader } from '../../../ui';

export const MetadataCardSkeleton: React.FC = () => {
  return (
    <Card>
      <CardHeader>
        <Skeleton className="h-6 w-32" />
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-5 w-40" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-5 w-40" />
        </div>
      </CardContent>
    </Card>
  );
};
