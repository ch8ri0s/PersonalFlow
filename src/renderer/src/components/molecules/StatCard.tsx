// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Card } from '../ui';
import { cn } from '../../utils/cn';

interface StatCardProps {
  icon: React.ReactNode;
  value: React.ReactNode | string | number;
  label: string;
  /** Secondary line under the label, e.g. the value's share of a total. */
  hint?: string;
  onClick?: () => void;
  className?: string;
  'data-testid'?: string;
}

/**
 * StatCard
 * Compact metric tile using design tokens and Card surface.
 * - Tailwind 4-compatible via CSS variables and semantic tokens
 * - Clickable when onClick is provided
 */
export const StatCard: React.FC<StatCardProps> = ({
  icon,
  value,
  label,
  hint,
  onClick,
  className,
  ...rest
}) => {
  const isClickable = typeof onClick === 'function';

  const content = (
    <div className={cn('p-4 sm:p-5 flex items-center', className)}>
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-action-accent text-action-primary">
        {icon}
      </div>
      <div className="ml-4 min-w-0">
        <div className="text-[20px] leading-none font-semibold text-foreground truncate">
          {value}
        </div>
        <div className="mt-1 text-xs text-muted-foreground truncate">
          {label}
        </div>
        {hint && (
          <div className="mt-0.5 text-xs text-muted-foreground/80 truncate">
            {hint}
          </div>
        )}
      </div>
    </div>
  );

  if (isClickable) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full text-left rounded-[var(--radius-md)] focus:outline-none focus-visible:ring-2 focus-visible:ring-action-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        {...rest}
      >
        <Card className="cursor-pointer">{content}</Card>
      </button>
    );
  }

  return (
    <Card {...rest} className={cn('rounded-[var(--radius-md)]', className)}>
      {content}
    </Card>
  );
};

export default StatCard;
