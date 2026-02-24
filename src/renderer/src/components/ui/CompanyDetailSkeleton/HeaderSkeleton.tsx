// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Skeleton } from '../../../ui/shadcn/skeleton';

export const HeaderSkeleton: React.FC = () => {
  return (
    <div className="border-b p-6">
      <div className="flex items-center justify-between mb-4">
        <Skeleton className="h-9 w-40" />
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-9 w-28" />
        </div>
      </div>

      <div className="flex items-start gap-4">
        <Skeleton variant="circular" className="h-16 w-16" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-8 w-80" />
          <Skeleton className="h-5 w-56" />
          <div className="flex gap-2 mt-2">
            <Skeleton className="h-6 w-24" />
            <Skeleton className="h-6 w-24" />
          </div>
        </div>
      </div>
    </div>
  );
};
