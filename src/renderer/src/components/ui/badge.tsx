import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '../../lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        default:
          'bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 hover:bg-blue-50 dark:hover:bg-blue-900/20',
        primary:
          'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 hover:bg-blue-200/60 dark:hover:bg-blue-800/40',
        secondary:
          'bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200 hover:bg-blue-50 dark:hover:bg-blue-900/20',
        success:
          'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300',
        warning:
          'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300',
        error: 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300',
        destructive:
          'bg-red-100 dark:bg-red-900 text-red-800 dark:text-red-200',
        info: 'bg-sky-100 dark:bg-sky-900/30 text-sky-700 dark:text-sky-300',
        outline:
          'bg-transparent text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/20',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
