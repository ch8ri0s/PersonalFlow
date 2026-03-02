// SPDX-License-Identifier: EUPL-1.2
/**
 * Skeleton Component
 * Loading placeholder with shimmer animation
 * Based on shadcn/ui skeleton component
 */

import * as React from 'react';
import { cn } from '../../lib/utils';

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  /**
   * Variant of the skeleton
   * @default "default"
   */
  variant?: 'default' | 'circular' | 'text';
}

const Skeleton = React.forwardRef<HTMLDivElement, SkeletonProps>(
  ({ className, variant = 'default', ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn(
          'animate-pulse bg-muted',
          variant === 'circular' && 'rounded-full',
          variant === 'text' && 'rounded-md h-4',
          variant === 'default' && 'rounded-md',
          className
        )}
        {...props}
      />
    );
  }
);
Skeleton.displayName = 'Skeleton';

export { Skeleton };
