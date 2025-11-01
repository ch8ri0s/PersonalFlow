/**
 * CompanyDetailSkeleton Component
 * Loading skeleton for Company detail page
 */

import React from 'react';
import { Skeleton } from '../../ui/shadcn/skeleton';
import { Card, CardContent, CardHeader } from '../../ui';

export const CompanyDetailSkeleton: React.FC = () => {
  return (
    <div className="flex flex-col h-full" data-testid="company-detail-skeleton">
      {/* Header Skeleton */}
      <div className="border-b p-6">
        <div className="flex items-center justify-between mb-4">
          {/* Back button */}
          <Skeleton className="h-9 w-40" />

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
            <Skeleton className="h-8 w-80" />
            <Skeleton className="h-5 w-56" />
            <div className="flex gap-2 mt-2">
              <Skeleton className="h-6 w-24" />
              <Skeleton className="h-6 w-24" />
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
          {/* Company Information Card */}
          <Card>
            <CardHeader>
              <Skeleton className="h-6 w-56" />
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-3/4" />
              </div>
              <div className="grid grid-cols-2 gap-4 mt-4">
                <div className="space-y-2">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-5 w-full" />
                </div>
                <div className="space-y-2">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-5 w-full" />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Metadata Card */}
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
        </div>
      </div>
    </div>
  );
};
