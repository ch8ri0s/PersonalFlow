// SPDX-License-Identifier: EUPL-1.2
/**
 * ConnectionDegrees Component
 *
 * Story 3.6: Explore 2nd and 3rd Degree Connections (AC #1)
 *
 * Displays connection degree counts (1st, 2nd, 3rd) as clickable badges/tabs
 * that allow users to expand and view connections at each degree.
 */

import React from 'react';
import { Users, User, UserCircle2, ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Skeleton } from '../../ui/shadcn/skeleton';
import type { ConnectionDegreeStats } from '../../hooks/domain/useConnectionDegrees';

export interface ConnectionDegreesProps {
  /** Connection degree statistics */
  stats: ConnectionDegreeStats | null;
  /** Whether stats are loading */
  isLoading?: boolean;
  /** Currently expanded degree (null if none) */
  expandedDegree?: 2 | 3 | null;
  /** Callback when a degree badge is clicked */
  onDegreeClick?: (degree: 2 | 3) => void;
  /** Optional className for styling */
  className?: string;
}

/**
 * Individual degree badge component
 */
interface DegreeBadgeProps {
  count: number;
  label: string;
  icon: React.ReactNode;
  isClickable?: boolean;
  isExpanded?: boolean;
  onClick?: () => void;
  className?: string;
}

const DegreeBadge = ({
  count,
  label,
  icon,
  isClickable = false,
  isExpanded = false,
  onClick,
  className,
}: DegreeBadgeProps) => (
  <div
    className={cn(
      'flex items-center gap-2 px-3 py-2 rounded-lg border transition-colors',
      isClickable && 'cursor-pointer hover:bg-accent',
      isExpanded && 'bg-accent border-primary',
      !isClickable && 'opacity-75',
      className
    )}
    role={isClickable ? 'button' : undefined}
    tabIndex={isClickable ? 0 : undefined}
    onClick={isClickable ? onClick : undefined}
    onKeyDown={
      isClickable
        ? (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onClick?.();
            }
          }
        : undefined
    }
    aria-label={`${count} ${label}`}
    aria-expanded={isClickable ? isExpanded : undefined}
  >
    <span className="text-muted-foreground">{icon}</span>
    <div className="flex flex-col">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-lg font-semibold">{count}</span>
    </div>
    {isClickable && (
      <span className="ml-2 text-muted-foreground">
        {isExpanded ? (
          <ChevronUp className="h-4 w-4" />
        ) : (
          <ChevronDown className="h-4 w-4" />
        )}
      </span>
    )}
  </div>
);

/**
 * Loading skeleton for degree badges
 */
const DegreeBadgeSkeleton = () => (
  <div className="flex items-center gap-2 px-3 py-2 rounded-lg border">
    <Skeleton className="h-5 w-5 rounded-full" />
    <div className="flex flex-col gap-1">
      <Skeleton className="h-3 w-16" />
      <Skeleton className="h-6 w-8" />
    </div>
  </div>
);

/**
 * ConnectionDegrees component displays connection counts by degree
 * and allows users to expand/collapse each degree level.
 *
 * @example
 * ```tsx
 * <ConnectionDegrees
 *   stats={{ degree1: 5, degree2: 12, degree3: 30 }}
 *   expandedDegree={2}
 *   onDegreeClick={(degree) => handleExpand(degree)}
 * />
 * ```
 */
export const ConnectionDegrees = ({
  stats,
  isLoading = false,
  expandedDegree,
  onDegreeClick,
  className,
}: ConnectionDegreesProps) => {
  if (isLoading) {
    return (
      <div className={cn('flex flex-wrap gap-4', className)}>
        <DegreeBadgeSkeleton />
        <DegreeBadgeSkeleton />
        <DegreeBadgeSkeleton />
      </div>
    );
  }

  if (!stats) {
    return null;
  }

  return (
    <div
      className={cn('flex flex-wrap gap-4', className)}
      role="group"
      aria-label="Connection degrees"
    >
      {/* 1st Degree - Direct connections (not expandable, just informational) */}
      <DegreeBadge
        count={stats.degree1}
        label="Direct"
        icon={<User className="h-5 w-5" />}
        isClickable={false}
      />

      {/* 2nd Degree - Via one intermediary */}
      <DegreeBadge
        count={stats.degree2}
        label="2nd Degree"
        icon={<Users className="h-5 w-5" />}
        isClickable={stats.degree2 > 0}
        isExpanded={expandedDegree === 2}
        onClick={() => onDegreeClick?.(2)}
      />

      {/* 3rd Degree - Via two intermediaries */}
      <DegreeBadge
        count={stats.degree3}
        label="3rd Degree"
        icon={<UserCircle2 className="h-5 w-5" />}
        isClickable={stats.degree3 > 0}
        isExpanded={expandedDegree === 3}
        onClick={() => onDegreeClick?.(3)}
      />
    </div>
  );
};

export default ConnectionDegrees;
