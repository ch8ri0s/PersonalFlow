// SPDX-License-Identifier: EUPL-1.2
/**
 * CompanyDetailSkeleton Component
 * Loading skeleton for Company detail page
 */

import React from 'react';
import { Skeleton } from '../../ui/shadcn/skeleton';
import { HeaderSkeleton } from './CompanyDetailSkeleton/HeaderSkeleton';
import { InformationCardSkeleton } from './CompanyDetailSkeleton/InformationCardSkeleton';
import { MetadataCardSkeleton } from './CompanyDetailSkeleton/MetadataCardSkeleton';

export const CompanyDetailSkeleton: React.FC = () => {
  return (
    <div className="flex flex-col h-full" data-testid="company-detail-skeleton">
      <HeaderSkeleton />

      <div className="flex-1 overflow-auto p-6">
        <div className="flex gap-2 mb-6 border-b">
          <Skeleton className="h-10 w-32" />
          <Skeleton className="h-10 w-32" />
          <Skeleton className="h-10 w-32" />
        </div>

        <div className="space-y-6">
          <InformationCardSkeleton />
          <MetadataCardSkeleton />
        </div>
      </div>
    </div>
  );
};
