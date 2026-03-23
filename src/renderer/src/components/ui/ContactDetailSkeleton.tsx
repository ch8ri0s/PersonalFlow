// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactDetailSkeleton Component
 * Loading skeleton for Contact detail page
 */

import React from 'react';
import { Skeleton } from '../../ui/shadcn/skeleton';
import { Card, CardContent, CardHeader } from '../../ui';

export const ContactDetailSkeleton: React.FC = () => {
  return (
    <div className="flex flex-col h-full" data-testid="contact-detail-skeleton">
      {/* Header Skeleton */}
      <div className="border-b p-6">
        <div className="flex items-center justify-between mb-4">
          {/* Back button */}
          <Skeleton className="h-9 w-32" />

          {/* Action buttons */}
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-24" />
            <Skeleton className="h-9 w-24" />
            <Skeleton className="h-9 w-24" />
            <Skeleton className="h-9 w-28" />
          </div>
        </div>

        {/* Entity Card Skeleton */}
        <div className="flex items-start gap-4">
          <Skeleton variant="circular" className="h-16 w-16" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-5 w-48" />
            <div className="flex gap-2 mt-2">
              <Skeleton className="h-6 w-20" />
              <Skeleton className="h-6 w-20" />
            </div>
          </div>
        </div>
      </div>

      {/* Tabs and Content Skeleton */}
      <div className="flex-1 overflow-auto p-6">
        {/* Tabs */}
        <div className="flex gap-2 mb-6 border-b">
          <Skeleton className="h-10 w-32" />
          <Skeleton className="h-10 w-32" />
          <Skeleton className="h-10 w-32" />
        </div>

        {/* Content Cards */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <Skeleton className="h-6 w-48" />
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-5 w-full" />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-5 w-full" />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-5 w-3/4" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <Skeleton className="h-6 w-40" />
            </CardHeader>
            <CardContent className="space-y-3">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};
