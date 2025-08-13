import React from 'react';
import { Card } from '../ui';
import { cn } from '../../utils/cn';

interface StatCardProps {
  icon: React.ReactNode;
  value: React.ReactNode | string | number;
  label: string;
  onClick?: () => void;
  className?: string;
  "data-testid"?: string;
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
  onClick,
  className,
  ...rest
}) => {
  const isClickable = typeof onClick === 'function';

  const content = (
    <div className={cn('p-4 sm:p-5 flex items-center', className)}>
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-brand-100)] text-[var(--color-brand-700)]">
        {icon}
      </div>
      <div className="ml-4 min-w-0">
        <div className="text-[20px] leading-none font-semibold text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] truncate">
          {value}
        </div>
        <div className="mt-1 text-xs text-[var(--color-gray-500)] truncate">
          {label}
        </div>
      </div>
    </div>
  );

  if (isClickable) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full text-left rounded-[var(--radius-md)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-600)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface-default)]"
        {...rest}
      >
        <Card className="cursor-pointer">
          {content}
        </Card>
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

